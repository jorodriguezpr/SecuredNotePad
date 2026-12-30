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
import { ENCODING_IDS, detectLineEnding, normalizeLineEndings } from '../src/shared/encodings';
import { convertText, decodeBuffer, detectEncoding, encodeText, looksBinary, reinterpretText, unrepresentableCount } from '../src/main/text/TextCodec';

describe('TextCodec', () => {
  it('detects byte order marks, UTF-8, UTF-16 without BOM and ANSI', () => {
    expect(detectEncoding(Buffer.from([0xef, 0xbb, 0xbf, 0x41]))).toBe('UTF-8-BOM');
    expect(detectEncoding(Buffer.from([0xff, 0xfe, 0x41, 0x00]))).toBe('UTF-16LE-BOM');
    expect(detectEncoding(Buffer.from([0xfe, 0xff, 0x00, 0x41]))).toBe('UTF-16BE-BOM');
    expect(detectEncoding(Buffer.from('café ñandú', 'utf8'))).toBe('UTF-8');
    expect(detectEncoding(Buffer.from('plain ascii', 'utf8'))).toBe('UTF-8');
    expect(detectEncoding(Buffer.from([0x63, 0x61, 0x66, 0xe9]))).toBe('ANSI');
    expect(detectEncoding(Buffer.from('hello world', 'utf16le'))).toBe('UTF-16LE-BOM');
  });

  it('round-trips every encoding in the menu for text it can hold', () => {
    for (const encoding of ENCODING_IDS) {
      const bytes = encodeText('Hello 123', encoding);
      expect(decodeBuffer(bytes, encoding).text, encoding).toBe('Hello 123');
    }
  });

  it('writes and strips byte order marks', () => {
    expect([...encodeText('A', 'UTF-8-BOM')]).toEqual([0xef, 0xbb, 0xbf, 0x41]);
    expect([...encodeText('A', 'UTF-16LE-BOM')]).toEqual([0xff, 0xfe, 0x41, 0x00]);
    expect([...encodeText('A', 'UTF-16BE-BOM')]).toEqual([0xfe, 0xff, 0x00, 0x41]);
    expect([...encodeText('A', 'UTF-8')]).toEqual([0x41]);
    expect(decodeBuffer(Buffer.from([0xef, 0xbb, 0xbf, 0x41]))).toEqual({ text: 'A', encoding: 'UTF-8-BOM' });
  });

  it('decodes legacy code pages', () => {
    expect(decodeBuffer(Buffer.from([0x63, 0x61, 0x66, 0xe9]), 'ANSI').text).toBe('café');
    expect(decodeBuffer(Buffer.from([0x82, 0xa0]), 'shift_jis').text).toBe('あ');
    expect(decodeBuffer(Buffer.from([0xc1, 0xc2]), 'windows-1251').text).toBe('БВ');
  });

  it('counts characters an encoding cannot hold and converts them to "?"', () => {
    expect(unrepresentableCount('café', 'ANSI')).toBe(0);
    expect(unrepresentableCount('café 日本', 'ANSI')).toBe(2);
    expect(unrepresentableCount('日本', 'UTF-8')).toBe(0);
    expect(convertText('a日b', 'ANSI')).toEqual({ text: 'a?b', unrepresentable: 1 });
    expect(convertText('abc', 'ANSI')).toEqual({ text: 'abc', unrepresentable: 0 });
  });

  it('reinterprets the same bytes in another encoding (Encode in)', () => {
    const mojibake = reinterpretText('café', 'UTF-8', 'ANSI');
    expect(mojibake).toBe('cafÃ©');
    expect(reinterpretText(mojibake, 'ANSI', 'UTF-8')).toBe('café');
  });

  it('flags binary files but not UTF-16 text', () => {
    expect(looksBinary(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00]), 'ANSI')).toBe(true);
    expect(looksBinary(Buffer.from('text', 'utf16le'), 'UTF-16LE-BOM')).toBe(false);
  });

  it('detects and converts line endings', () => {
    expect(detectLineEnding('a\r\nb\r\nc')).toBe('CRLF');
    expect(detectLineEnding('a\nb')).toBe('LF');
    expect(detectLineEnding('a\rb\rc')).toBe('CR');
    expect(detectLineEnding('single line')).toBe('LF');
    expect(normalizeLineEndings('a\r\nb\nc\rd', 'CR')).toBe('a\rb\rc\rd');
    expect(normalizeLineEndings('a\nb', 'CRLF')).toBe('a\r\nb');
  });
});
