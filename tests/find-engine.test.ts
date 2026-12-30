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

import { describe, expect, it } from 'vitest';
import { buildRegExp, expandExtended, expandReplacement, findAll, findNext, replaceAll } from '../src/renderer/search/findEngine';
import type { FindOptions } from '../src/renderer/search/findEngine';

const base: FindOptions = { query: '', mode: 'normal', matchCase: false, wholeWord: false, dotMatchesNewline: false };

function pattern(options: Partial<FindOptions>): RegExp {
  return buildRegExp({ ...base, ...options });
}

describe('find engine', () => {
  it('finds plain text literally, with and without match case', () => {
    const text = 'Cost: $5 (cost) COST';
    expect(findAll(text, pattern({ query: 'cost' })).map((match) => match.from)).toEqual([0, 10, 16]);
    expect(findAll(text, pattern({ query: 'cost', matchCase: true })).map((match) => match.from)).toEqual([10]);
    expect(findAll(text, pattern({ query: '$5 (' })).length).toBe(1);
  });

  it('matches whole words only, including accented letters', () => {
    const text = 'cat category cat_x scat cat. añocat cat';
    expect(findAll(text, pattern({ query: 'cat', wholeWord: true })).map((match) => match.from)).toEqual([0, 24, 36]);
  });

  it('expands Extended-mode escapes', () => {
    expect(expandExtended('a\\nb\\tc\\r\\0\\\\')).toBe('a\nb\tc\r\0\\');
    expect(expandExtended('\\x41\\u00e9\\o101\\d065\\b01000001')).toBe('AéAAA');
    expect(findAll('one\ntwo', pattern({ query: 'one\\ntwo', mode: 'extended' })).length).toBe(1);
  });

  it('supports regular expressions, multi-line anchors and ". matches newline"', () => {
    const text = 'id=12\nid=345\nname=x';
    expect(findAll(text, pattern({ query: '^id=(\\d+)$', mode: 'regex' })).map((match) => match.groups[0])).toEqual(['12', '345']);
    expect(findAll('a\nb', pattern({ query: 'a.b', mode: 'regex' })).length).toBe(0);
    expect(findAll('a\nb', pattern({ query: 'a.b', mode: 'regex', dotMatchesNewline: true })).length).toBe(1);
    expect(() => pattern({ query: '(unclosed', mode: 'regex' })).toThrow(/Invalid regular expression/);
    expect(() => pattern({ query: '' })).toThrow(/Enter the text/);
  });

  it('finds next and previous with and without wrap around', () => {
    const text = 'x one x two x';
    const re = pattern({ query: 'x' });
    expect(findNext(text, re, 1, { backward: false, wrap: true })?.match.from).toBe(6);
    expect(findNext(text, re, 13, { backward: false, wrap: false })).toBeNull();
    expect(findNext(text, re, 13, { backward: false, wrap: true })).toMatchObject({ wrapped: true, match: { from: 0 } });
    expect(findNext(text, re, 6, { backward: true, wrap: true })?.match.from).toBe(0);
    expect(findNext(text, re, 0, { backward: true, wrap: true })).toMatchObject({ wrapped: true, match: { from: 12 } });
  });

  it('limits searches to a range (In selection)', () => {
    const text = 'a a a a';
    expect(findAll(text, pattern({ query: 'a' }), { from: 2, to: 5 }).map((match) => match.from)).toEqual([2, 4]);
  });

  it('expands regex replacement groups with $n, \\n and ${name}', () => {
    const re = pattern({ query: '(?<key>\\w+)=(\\w+)', mode: 'regex' });
    const [match] = findAll('color=red', re);
    expect(expandReplacement('$2:$1', match!, 'regex')).toBe('red:color');
    expect(expandReplacement('\\2-\\1\\n', match!, 'regex')).toBe('red-color\n');
    expect(expandReplacement('${key}|$0|$$', match!, 'regex')).toBe('color|color=red|$');
    expect(expandReplacement('$1 stays', match!, 'normal')).toBe('$1 stays');
    expect(expandReplacement('a\\tb', match!, 'extended')).toBe('a\tb');
  });

  it('replaces all matches, including zero-length regex matches at line starts', () => {
    expect(replaceAll('a-b-c', pattern({ query: '-' }), '+', 'normal')).toMatchObject({ text: 'a+b+c', count: 2 });
    expect(replaceAll('one\ntwo', pattern({ query: '^', mode: 'regex' }), '> ', 'regex').text).toBe('> one\n> two');
    expect(replaceAll('x1 x22', pattern({ query: 'x(\\d+)', mode: 'regex' }), '[$1]', 'regex').text).toBe('[1] [22]');
    expect(replaceAll('a a a', pattern({ query: 'a' }), 'b', 'normal', { from: 2, to: 5 }).text).toBe('a b b');
  });
});
