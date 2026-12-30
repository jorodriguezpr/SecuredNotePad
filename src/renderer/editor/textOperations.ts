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

// Edit-menu text operations: case conversion, line operations, blank operations and text conversions.
// Each function is pure, so the editor applies the result as one undoable change.

const WORD = /[\p{L}\p{N}_'’]+/gu;

// ---- Convert Case ----

export function toUpperCase(text: string): string {
  return text.toUpperCase();
}

export function toLowerCase(text: string): string {
  return text.toLowerCase();
}

// Proper Case: first letter of each word upper, the rest lower. "blend" keeps the rest as it was.
export function toProperCase(text: string, blend = false): string {
  return text.replace(WORD, (word) => {
    const [first = '', ...rest] = [...word];
    return first.toUpperCase() + (blend ? rest.join('') : rest.join('').toLowerCase());
  });
}

// Sentence case: first letter of each sentence upper, the rest lower. "blend" keeps the rest as it was.
export function toSentenceCase(text: string, blend = false): string {
  const base = blend ? text : text.toLowerCase();
  let startOfSentence = true;
  let result = '';
  for (const character of base) {
    if (startOfSentence && /\p{L}/u.test(character)) {
      result += character.toUpperCase();
      startOfSentence = false;
    } else {
      result += character;
      if (/[.!?]/.test(character)) startOfSentence = true;
      else if (/[\p{L}\p{N}]/u.test(character)) startOfSentence = false;
    }
  }
  return result;
}

export function invertCase(text: string): string {
  let result = '';
  for (const character of text) {
    const upper = character.toUpperCase();
    result += character === upper ? character.toLowerCase() : upper;
  }
  return result;
}

export function randomCase(text: string, random: () => number = Math.random): string {
  let result = '';
  for (const character of text) {
    result += random() < 0.5 ? character.toLowerCase() : character.toUpperCase();
  }
  return result;
}

// ---- Line operations (on an array of lines without line breaks) ----

export function removeDuplicateLines(lines: string[]): string[] {
  const seen = new Set<string>();
  return lines.filter((line) => {
    if (seen.has(line)) return false;
    seen.add(line);
    return true;
  });
}

export function removeConsecutiveDuplicateLines(lines: string[]): string[] {
  return lines.filter((line, index) => index === 0 || line !== lines[index - 1]);
}

export function removeEmptyLines(lines: string[]): string[] {
  return lines.filter((line) => line.length > 0);
}

export function removeBlankLines(lines: string[]): string[] {
  return lines.filter((line) => line.trim().length > 0);
}

export function joinLines(lines: string[]): string[] {
  if (lines.length <= 1) return lines;
  const [first = '', ...rest] = lines;
  return [rest.reduce((joined, line) => {
    const trimmed = line.trimStart();
    if (trimmed === '') return joined;
    return joined === '' || /\s$/.test(joined) ? joined + trimmed : `${joined} ${trimmed}`;
  }, first)];
}

export function reverseLines(lines: string[]): string[] {
  return [...lines].reverse();
}

export function randomizeLines(lines: string[], random: () => number = Math.random): string[] {
  const result = [...lines];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}

export type SortKind = 'lex' | 'ci' | 'int' | 'dec' | 'length';

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: false });

function numberValue(line: string, kind: 'int' | 'dec'): number {
  const trimmed = line.trim();
  const match = kind === 'int' ? /^[-+]?\d+/.exec(trimmed) : /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(trimmed);
  return match ? Number(match[0]) : Number.NaN;
}

// Sort lines. Numeric sorts put lines that do not start with a number at the end, in their original order.
export function sortLines(lines: string[], kind: SortKind, descending: boolean): string[] {
  const indexed = lines.map((line, index) => ({ line, index }));
  const direction = descending ? -1 : 1;
  indexed.sort((left, right) => {
    let order = 0;
    if (kind === 'lex') order = left.line < right.line ? -1 : left.line > right.line ? 1 : 0;
    else if (kind === 'ci') order = collator.compare(left.line, right.line);
    else if (kind === 'length') order = [...left.line].length - [...right.line].length;
    else {
      const a = numberValue(left.line, kind);
      const b = numberValue(right.line, kind);
      if (Number.isNaN(a) || Number.isNaN(b)) {
        if (Number.isNaN(a) && Number.isNaN(b)) return left.index - right.index;
        return Number.isNaN(a) ? 1 : -1;
      }
      order = a - b;
    }
    return order === 0 ? left.index - right.index : order * direction;
  });
  return indexed.map((entry) => entry.line);
}

// ---- Blank operations ----

export function trimTrailing(lines: string[]): string[] {
  return lines.map((line) => line.replace(/[ \t\u00a0]+$/, ''));
}

export function trimLeading(lines: string[]): string[] {
  return lines.map((line) => line.replace(/^[ \t\u00a0]+/, ''));
}

export function trimBoth(lines: string[]): string[] {
  return trimLeading(trimTrailing(lines));
}

export function eolToSpace(lines: string[]): string[] {
  return [lines.join(' ')];
}

export function trimBothAndEolToSpace(lines: string[]): string[] {
  return [trimBoth(lines).filter((line) => line !== '').join(' ')];
}

export function tabsToSpaces(lines: string[], tabSize = 4): string[] {
  return lines.map((line) => {
    let column = 0;
    let result = '';
    for (const character of line) {
      if (character === '\t') {
        const spaces = tabSize - (column % tabSize);
        result += ' '.repeat(spaces);
        column += spaces;
      } else {
        result += character;
        column += 1;
      }
    }
    return result;
  });
}

function spacesToTabsInSegment(segment: string, startColumn: number, tabSize: number): string {
  let result = '';
  let column = startColumn;
  let pendingSpaces = 0;
  for (const character of segment) {
    if (character === ' ') {
      pendingSpaces += 1;
      column += 1;
      if (column % tabSize === 0) {
        result += pendingSpaces > 1 ? '\t' : ' ';
        pendingSpaces = 0;
      }
    } else {
      result += ' '.repeat(pendingSpaces) + character;
      pendingSpaces = 0;
      column = character === '\t' ? column + tabSize - (column % tabSize) : column + 1;
    }
  }
  return result + ' '.repeat(pendingSpaces);
}

export function spacesToTabs(lines: string[], leadingOnly: boolean, tabSize = 4): string[] {
  return lines.map((line) => {
    if (!leadingOnly) return spacesToTabsInSegment(line, 0, tabSize);
    const leading = /^[ \t]*/.exec(line)?.[0] ?? '';
    return spacesToTabsInSegment(leading, 0, tabSize) + line.slice(leading.length);
  });
}

// ---- Convert selected text ----

function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function strictUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('The decoded bytes are not valid UTF-8 text.');
  }
}

export function base64Encode(text: string): string {
  let binary = '';
  for (const byte of utf8Bytes(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function base64Decode(text: string): string {
  const cleaned = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = cleaned + '='.repeat((4 - (cleaned.length % 4)) % 4);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new Error('The selection is not valid Base64.');
  }
  return strictUtf8(Uint8Array.from(binary, (character) => character.charCodeAt(0)));
}

export function urlEncode(text: string): string {
  return encodeURIComponent(text);
}

export function urlDecode(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch {
    throw new Error('The selection is not valid URL-encoded text.');
  }
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const HTML_NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '©', reg: '®', trade: '™',
  hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', euro: '€',
};

export function htmlEncode(text: string): string {
  return text.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]!);
}

export function htmlDecode(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (entity, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    }
    return HTML_NAMED[body] ?? entity;
  });
}

export function hexEncode(text: string): string {
  return [...utf8Bytes(text)].map((byte) => byte.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

export function hexDecode(text: string): string {
  const digits = text.replace(/0x/gi, '').replace(/[\s,]+/g, '');
  if (digits.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(digits)) {
    throw new Error('The selection is not a list of hex bytes.');
  }
  const bytes = new Uint8Array(digits.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(digits.slice(index * 2, index * 2 + 2), 16);
  }
  return strictUtf8(bytes);
}

// ---- Insert ----

export function formatDateTime(date: Date, long: boolean): string {
  return long
    ? date.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'medium' })
    : date.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
}
