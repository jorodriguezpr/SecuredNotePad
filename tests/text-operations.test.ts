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
import * as ops from '../src/renderer/editor/textOperations';

describe('text operations', () => {
  it('converts case like a classic editor', () => {
    expect(ops.toUpperCase('mIxed ñ')).toBe('MIXED Ñ');
    expect(ops.toLowerCase('MIXED Ñ')).toBe('mixed ñ');
    expect(ops.toProperCase('hello WORLD of joSé')).toBe('Hello World Of José');
    expect(ops.toProperCase('hello WORLD', true)).toBe('Hello WORLD');
    expect(ops.toSentenceCase('THIS IS ONE. and two! three?')).toBe('This is one. And two! Three?');
    expect(ops.toSentenceCase('keep THIS. next', true)).toBe('Keep THIS. Next');
    expect(ops.invertCase('aBc Ñ')).toBe('AbC ñ');
    const sequence = [0.1, 0.9, 0.1];
    expect(ops.randomCase('abc', () => sequence.shift() ?? 0)).toBe('aBc');
  });

  it('removes duplicate, consecutive duplicate, empty and blank lines', () => {
    expect(ops.removeDuplicateLines(['a', 'b', 'a', 'c', 'b'])).toEqual(['a', 'b', 'c']);
    expect(ops.removeConsecutiveDuplicateLines(['a', 'a', 'b', 'a', 'a'])).toEqual(['a', 'b', 'a']);
    expect(ops.removeEmptyLines(['a', '', '  ', 'b'])).toEqual(['a', '  ', 'b']);
    expect(ops.removeBlankLines(['a', '', '  ', '\t', 'b'])).toEqual(['a', 'b']);
  });

  it('joins, reverses and randomizes lines', () => {
    expect(ops.joinLines(['one', '  two', '', 'three'])).toEqual(['one two three']);
    expect(ops.reverseLines(['1', '2', '3'])).toEqual(['3', '2', '1']);
    const shuffled = ops.randomizeLines(['1', '2', '3', '4'], () => 0);
    expect([...shuffled].sort()).toEqual(['1', '2', '3', '4']);
  });

  it('sorts lines lexicographically, ignoring case, as numbers and by length', () => {
    const lines = ['banana', 'Apple', 'cherry', 'apple'];
    expect(ops.sortLines(lines, 'lex', false)).toEqual(['Apple', 'apple', 'banana', 'cherry']);
    expect(ops.sortLines(lines, 'ci', false)).toEqual(['Apple', 'apple', 'banana', 'cherry']);
    expect(ops.sortLines(lines, 'lex', true)).toEqual(['cherry', 'banana', 'apple', 'Apple']);
    expect(ops.sortLines(['10', '9', 'x', '-2', '100'], 'int', false)).toEqual(['-2', '9', '10', '100', 'x']);
    expect(ops.sortLines(['10', '9', '100'], 'int', true)).toEqual(['100', '10', '9']);
    expect(ops.sortLines(['1.5', '1.25', '-0.5', '2e1'], 'dec', false)).toEqual(['-0.5', '1.25', '1.5', '2e1']);
    expect(ops.sortLines(['ccc', 'a', 'bb'], 'length', false)).toEqual(['a', 'bb', 'ccc']);
  });

  it('trims spaces, joins with EOL to space and converts tabs and spaces', () => {
    expect(ops.trimTrailing(['a  ', 'b\t'])).toEqual(['a', 'b']);
    expect(ops.trimLeading(['  a', '\tb'])).toEqual(['a', 'b']);
    expect(ops.trimBoth([' a ', '\tb\t'])).toEqual(['a', 'b']);
    expect(ops.eolToSpace(['a', 'b'])).toEqual(['a b']);
    expect(ops.trimBothAndEolToSpace([' a ', '', ' b'])).toEqual(['a b']);
    expect(ops.tabsToSpaces(['\tx', 'ab\tc'])).toEqual(['    x', 'ab  c']);
    expect(ops.spacesToTabs(['        x'], true)).toEqual(['\t\tx']);
    expect(ops.spacesToTabs(['    x   y'], true)).toEqual(['\tx   y']);
  });

  it('encodes and decodes selected text', () => {
    expect(ops.base64Encode('Hola ñ')).toBe('SG9sYSDDsQ==');
    expect(ops.base64Decode('SG9sYSDDsQ==')).toBe('Hola ñ');
    expect(() => ops.base64Decode('***')).toThrow(/Base64/);
    expect(ops.urlEncode('a b&c=ñ')).toBe('a%20b%26c%3D%C3%B1');
    expect(ops.urlDecode('a+b%26c')).toBe('a b&c');
    expect(ops.htmlEncode('<a href="x">&\'</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
    expect(ops.htmlDecode('&lt;b&gt; &amp; &#233; &#x263A; &copy; &unknown;')).toBe('<b> & é ☺ © &unknown;');
    expect(ops.hexEncode('Añ')).toBe('41 C3 B1');
    expect(ops.hexDecode('41 c3 b1')).toBe('Añ');
    expect(() => ops.hexDecode('4')).toThrow(/hex/);
  });
});
