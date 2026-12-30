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

import iconv from 'iconv-lite';
import { ANSI_CODE_PAGE, isEncodingId } from '../../shared/encodings';
import type { EncodingId } from '../../shared/encodings';

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const UTF16LE_BOM = Buffer.from([0xff, 0xfe]);
const UTF16BE_BOM = Buffer.from([0xfe, 0xff]);

export interface DecodedText {
  text: string;
  encoding: EncodingId;
}

function codecName(encoding: EncodingId): string {
  switch (encoding) {
    case 'ANSI': return ANSI_CODE_PAGE;
    case 'UTF-8':
    case 'UTF-8-BOM': return 'utf8';
    case 'UTF-16BE-BOM': return 'utf16be';
    case 'UTF-16LE-BOM': return 'utf16le';
    default: return encoding;
  }
}

function bomFor(encoding: EncodingId): Buffer | null {
  if (encoding === 'UTF-8-BOM') return UTF8_BOM;
  if (encoding === 'UTF-16BE-BOM') return UTF16BE_BOM;
  if (encoding === 'UTF-16LE-BOM') return UTF16LE_BOM;
  return null;
}

function startsWith(buffer: Buffer, prefix: Buffer): boolean {
  return buffer.length >= prefix.length && buffer.subarray(0, prefix.length).equals(prefix);
}

function isValidUtf8(buffer: Buffer): boolean {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
}

// UTF-16 without a byte order mark: most ASCII text has a zero in every other byte.
function guessUtf16WithoutBom(buffer: Buffer): EncodingId | null {
  if (buffer.length < 4 || buffer.length % 2 !== 0) {
    return null;
  }
  const sample = Math.min(buffer.length, 4096);
  let evenZeros = 0;
  let oddZeros = 0;
  for (let index = 0; index < sample; index += 1) {
    if (buffer[index] === 0) {
      if (index % 2 === 0) evenZeros += 1; else oddZeros += 1;
    }
  }
  const pairs = sample / 2;
  if (oddZeros > pairs * 0.4 && evenZeros < pairs * 0.05) return 'UTF-16LE-BOM';
  if (evenZeros > pairs * 0.4 && oddZeros < pairs * 0.05) return 'UTF-16BE-BOM';
  return null;
}

export function detectEncoding(buffer: Buffer): EncodingId {
  if (startsWith(buffer, UTF8_BOM)) return 'UTF-8-BOM';
  if (startsWith(buffer, UTF16LE_BOM)) return 'UTF-16LE-BOM';
  if (startsWith(buffer, UTF16BE_BOM)) return 'UTF-16BE-BOM';
  const utf16 = guessUtf16WithoutBom(buffer);
  if (utf16) return utf16;
  return isValidUtf8(buffer) ? 'UTF-8' : 'ANSI';
}

// Text with NUL bytes in an 8-bit encoding is almost always a binary file.
export function looksBinary(buffer: Buffer, encoding: EncodingId): boolean {
  if (encoding === 'UTF-16BE-BOM' || encoding === 'UTF-16LE-BOM') {
    return false;
  }
  const sample = buffer.subarray(0, Math.min(buffer.length, 65_536));
  return sample.includes(0);
}

export function decodeBuffer(buffer: Buffer, requested: EncodingId | 'auto' = 'auto'): DecodedText {
  const encoding = requested === 'auto' ? detectEncoding(buffer) : requested;
  if (!isEncodingId(encoding)) {
    throw new Error('Unsupported text encoding.');
  }
  const bom = bomFor(encoding);
  const body = bom && startsWith(buffer, bom) ? buffer.subarray(bom.length) : buffer;
  return { text: iconv.decode(body, codecName(encoding), { stripBOM: false }), encoding };
}

export function encodeText(text: string, encoding: EncodingId): Buffer {
  const body = iconv.encode(text, codecName(encoding), { addBOM: false });
  const bom = bomFor(encoding);
  return bom ? Buffer.concat([bom, body]) : body;
}

// Characters that the encoding cannot hold; on export they become "?".
export function unrepresentableCount(text: string, encoding: EncodingId): number {
  if (encoding === 'UTF-8' || encoding === 'UTF-8-BOM' || encoding === 'UTF-16BE-BOM' || encoding === 'UTF-16LE-BOM') {
    return 0;
  }
  const name = codecName(encoding);
  if (iconv.decode(iconv.encode(text, name), name) === text) {
    return 0;
  }
  const verdict = new Map<string, boolean>();
  let count = 0;
  for (const character of text) {
    let fits = verdict.get(character);
    if (fits === undefined) {
      fits = iconv.decode(iconv.encode(character, name), name) === character;
      verdict.set(character, fits);
    }
    if (!fits) count += 1;
  }
  return count;
}

// "Convert to": keep the text, store it in another encoding. Characters that do not fit become "?".
export function convertText(text: string, encoding: EncodingId): { text: string; unrepresentable: number } {
  const unrepresentable = unrepresentableCount(text, encoding);
  if (unrepresentable === 0) {
    return { text, unrepresentable };
  }
  return { text: decodeBuffer(encodeText(text, encoding), encoding).text, unrepresentable };
}

// "Encode in": keep the bytes, read them as another encoding.
export function reinterpretText(text: string, from: EncodingId, to: EncodingId): string {
  return decodeBuffer(encodeText(text, from), to).text;
}
