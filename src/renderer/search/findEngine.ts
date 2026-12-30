// SecuredNotePad - Encrypted Notepad++-style text editor for Windows
// Copyright 2026 Jose Rodriguez
//
// Developer: Jose Rodriguez <jrpcone@gmail.com>
// GitHub:    https://github.com/jorodriguezpr
// Site:      https://microrepair.net
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
//
// SPDX-License-Identifier: Apache-2.0

// Find / Replace engine with Normal, Extended (\n \r \t \0 \xHH …) and Regular expression modes.

export type SearchMode = 'normal' | 'extended' | 'regex';

export interface FindOptions {
  query: string;
  mode: SearchMode;
  matchCase: boolean;
  wholeWord: boolean;
  dotMatchesNewline: boolean;
}

export interface TextRange {
  from: number;
  to: number;
}

export interface TextMatch extends TextRange {
  text: string;
  groups: Array<string | undefined>;
  named: Record<string, string | undefined>;
}

const MAX_MATCHES = 100_000;

// Expand Extended-mode escapes: \n \r \t \0 \\ \xHH \uHHHH \oOOO \dDDD \bBBBBBBBB
export function expandExtended(value: string): string {
  let result = '';
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index]!;
    if (character !== '\\' || index === value.length - 1) {
      result += character;
      continue;
    }
    const next = value[index + 1]!;
    const take = (length: number, pattern: RegExp, radix: number): boolean => {
      const digits = value.slice(index + 2, index + 2 + length);
      if (digits.length === length && pattern.test(digits)) {
        result += String.fromCodePoint(Number.parseInt(digits, radix));
        index += 1 + length;
        return true;
      }
      return false;
    };
    if (next === 'n') { result += '\n'; index += 1; continue; }
    if (next === 'r') { result += '\r'; index += 1; continue; }
    if (next === 't') { result += '\t'; index += 1; continue; }
    if (next === '0') { result += '\0'; index += 1; continue; }
    if (next === '\\') { result += '\\'; index += 1; continue; }
    if (next === 'x' && take(2, /^[0-9a-fA-F]{2}$/, 16)) continue;
    if (next === 'u' && take(4, /^[0-9a-fA-F]{4}$/, 16)) continue;
    if (next === 'o' && take(3, /^[0-7]{3}$/, 8)) continue;
    if (next === 'd' && take(3, /^[0-9]{3}$/, 10)) continue;
    if (next === 'b' && take(8, /^[01]{8}$/, 2)) continue;
    result += character;
  }
  return result;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

// Build the regular expression for a search. Throws an Error with a readable message for a bad pattern.
export function buildRegExp(options: FindOptions): RegExp {
  if (options.query === '') {
    throw new Error('Enter the text to find.');
  }
  if (options.mode === 'regex') {
    let flags = 'gm';
    if (!options.matchCase) flags += 'i';
    if (options.dotMatchesNewline) flags += 's';
    try {
      return new RegExp(options.query, flags);
    } catch (error) {
      throw new Error(`Invalid regular expression: ${error instanceof Error ? error.message.replace(/^Invalid regular expression: /, '') : options.query}`);
    }
  }
  const literal = options.mode === 'extended' ? expandExtended(options.query) : options.query;
  let source = escapeRegExp(literal);
  if (options.wholeWord) {
    source = `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`;
  }
  return new RegExp(source, options.matchCase ? 'gu' : 'giu');
}

function toMatch(found: RegExpExecArray): TextMatch {
  return {
    from: found.index,
    to: found.index + found[0].length,
    text: found[0],
    groups: found.slice(1),
    named: found.groups ? { ...found.groups } : {},
  };
}

// Every match inside the range (the whole text when no range is given).
// Zero-length matches (for example ^ or $ in regex mode) are included, so they can be replaced.
export function findAll(text: string, pattern: RegExp, range?: TextRange): TextMatch[] {
  const regex = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  const from = range?.from ?? 0;
  const to = range?.to ?? text.length;
  const matches: TextMatch[] = [];
  regex.lastIndex = from;
  while (matches.length < MAX_MATCHES) {
    const found = regex.exec(text);
    if (!found) break;
    const start = found.index;
    const end = start + found[0].length;
    if (start > to || end > to) break;
    matches.push(toMatch(found));
    if (found[0] === '') {
      regex.lastIndex = start + 1;
      if (regex.lastIndex > text.length) break;
    }
  }
  return matches;
}

export interface FindNextResult {
  match: TextMatch;
  wrapped: boolean;
}

// Next match after (or, searching backward, before) the position; wraps around when asked.
export function findNext(
  text: string,
  pattern: RegExp,
  position: number,
  options: { backward: boolean; wrap: boolean; range?: TextRange | undefined },
): FindNextResult | null {
  const matches = findAll(text, pattern, options.range).filter((match) => match.to > match.from);
  if (matches.length === 0) {
    return null;
  }
  if (options.backward) {
    const before = matches.filter((match) => match.from < position);
    const last = before[before.length - 1];
    if (last) return { match: last, wrapped: false };
    return options.wrap ? { match: matches[matches.length - 1]!, wrapped: true } : null;
  }
  const after = matches.find((match) => match.from >= position);
  if (after) return { match: after, wrapped: false };
  return options.wrap ? { match: matches[0]!, wrapped: true } : null;
}

// Replacement text. Regex mode understands $0-$9, \0-\9, ${name}, $&, $$ and \n \r \t \\.
export function expandReplacement(template: string, match: TextMatch, mode: SearchMode): string {
  if (mode === 'normal') return template;
  if (mode === 'extended') return expandExtended(template);
  let result = '';
  for (let index = 0; index < template.length; index += 1) {
    const character = template[index]!;
    const next = template[index + 1];
    if (character === '\\' && next !== undefined) {
      if (/[0-9]/.test(next)) {
        result += next === '0' ? match.text : match.groups[Number(next) - 1] ?? '';
      } else if (next === 'n') result += '\n';
      else if (next === 'r') result += '\r';
      else if (next === 't') result += '\t';
      else result += next;
      index += 1;
      continue;
    }
    if (character === '$' && next !== undefined) {
      if (next === '$') { result += '$'; index += 1; continue; }
      if (next === '&') { result += match.text; index += 1; continue; }
      if (/[0-9]/.test(next)) {
        result += next === '0' ? match.text : match.groups[Number(next) - 1] ?? '';
        index += 1;
        continue;
      }
      if (next === '{') {
        const close = template.indexOf('}', index + 2);
        if (close > index + 2) {
          const name = template.slice(index + 2, close);
          result += /^\d+$/.test(name)
            ? (name === '0' ? match.text : match.groups[Number(name) - 1] ?? '')
            : match.named[name] ?? '';
          index = close;
          continue;
        }
      }
    }
    result += character;
  }
  return result;
}

export interface ReplaceAllResult {
  text: string;
  count: number;
  changes: Array<{ from: number; to: number; insert: string }>;
}

export function replaceAll(text: string, pattern: RegExp, template: string, mode: SearchMode, range?: TextRange): ReplaceAllResult {
  const matches = findAll(text, pattern, range).filter((match) => match.to > match.from || mode === 'regex');
  const changes = matches.map((match) => ({ from: match.from, to: match.to, insert: expandReplacement(template, match, mode) }));
  let result = '';
  let last = 0;
  for (const change of changes) {
    result += text.slice(last, change.from) + change.insert;
    last = change.to;
  }
  result += text.slice(last);
  return { text: result, count: changes.length, changes };
}
