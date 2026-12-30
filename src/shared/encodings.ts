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

// Text encodings offered in the Encoding menu, grouped like a classic desktop editor.
// Each id is also the name passed to the text codec in the main process.

export const UNICODE_ENCODINGS = [
  { id: 'ANSI', label: 'ANSI' },
  { id: 'UTF-8', label: 'UTF-8' },
  { id: 'UTF-8-BOM', label: 'UTF-8-BOM' },
  { id: 'UTF-16BE-BOM', label: 'UTF-16 BE BOM' },
  { id: 'UTF-16LE-BOM', label: 'UTF-16 LE BOM' },
] as const;

export const CHARACTER_SET_GROUPS = [
  { group: 'Arabic', items: [
    { id: 'iso-8859-6', label: 'ISO 8859-6' },
    { id: 'windows-1256', label: 'Windows-1256' },
  ] },
  { group: 'Baltic', items: [
    { id: 'iso-8859-4', label: 'ISO 8859-4' },
    { id: 'iso-8859-13', label: 'ISO 8859-13' },
    { id: 'cp775', label: 'OEM 775' },
    { id: 'windows-1257', label: 'Windows-1257' },
  ] },
  { group: 'Celtic', items: [
    { id: 'iso-8859-14', label: 'ISO 8859-14' },
  ] },
  { group: 'Cyrillic', items: [
    { id: 'iso-8859-5', label: 'ISO 8859-5' },
    { id: 'koi8-r', label: 'KOI8-R' },
    { id: 'koi8-u', label: 'KOI8-U' },
    { id: 'maccyrillic', label: 'Macintosh' },
    { id: 'cp855', label: 'OEM 855' },
    { id: 'cp866', label: 'OEM 866' },
    { id: 'windows-1251', label: 'Windows-1251' },
  ] },
  { group: 'Central European', items: [
    { id: 'cp852', label: 'OEM 852' },
    { id: 'windows-1250', label: 'Windows-1250' },
  ] },
  { group: 'Chinese', items: [
    { id: 'big5', label: 'Big5 (Traditional)' },
    { id: 'gbk', label: 'GB2312 / GBK (Simplified)' },
    { id: 'gb18030', label: 'GB18030 (Simplified)' },
  ] },
  { group: 'Eastern European', items: [
    { id: 'iso-8859-2', label: 'ISO 8859-2' },
  ] },
  { group: 'Greek', items: [
    { id: 'iso-8859-7', label: 'ISO 8859-7' },
    { id: 'cp737', label: 'OEM 737' },
    { id: 'cp869', label: 'OEM 869' },
    { id: 'windows-1253', label: 'Windows-1253' },
  ] },
  { group: 'Hebrew', items: [
    { id: 'iso-8859-8', label: 'ISO 8859-8' },
    { id: 'cp862', label: 'OEM 862' },
    { id: 'windows-1255', label: 'Windows-1255' },
  ] },
  { group: 'Japanese', items: [
    { id: 'shift_jis', label: 'Shift-JIS' },
    { id: 'euc-jp', label: 'EUC-JP' },
  ] },
  { group: 'Korean', items: [
    { id: 'cp949', label: 'Windows 949' },
    { id: 'euc-kr', label: 'EUC-KR' },
  ] },
  { group: 'North European', items: [
    { id: 'cp861', label: 'OEM 861 : Icelandic' },
    { id: 'cp865', label: 'OEM 865 : Nordic' },
    { id: 'iso-8859-10', label: 'ISO 8859-10' },
  ] },
  { group: 'Thai', items: [
    { id: 'tis-620', label: 'TIS-620' },
    { id: 'windows-874', label: 'Windows-874' },
  ] },
  { group: 'Turkish', items: [
    { id: 'iso-8859-3', label: 'ISO 8859-3' },
    { id: 'iso-8859-9', label: 'ISO 8859-9' },
    { id: 'cp857', label: 'OEM 857' },
    { id: 'windows-1254', label: 'Windows-1254' },
  ] },
  { group: 'Western European', items: [
    { id: 'iso-8859-1', label: 'ISO 8859-1' },
    { id: 'iso-8859-15', label: 'ISO 8859-15' },
    { id: 'cp850', label: 'OEM 850' },
    { id: 'cp858', label: 'OEM 858' },
    { id: 'cp437', label: 'OEM-US' },
    { id: 'windows-1252', label: 'Windows-1252' },
  ] },
  { group: 'Vietnamese', items: [
    { id: 'windows-1258', label: 'Windows-1258' },
  ] },
] as const;

type UnicodeEncodingId = typeof UNICODE_ENCODINGS[number]['id'];
type CharacterSetId = typeof CHARACTER_SET_GROUPS[number]['items'][number]['id'];
export type EncodingId = UnicodeEncodingId | CharacterSetId;

export const ENCODING_IDS = [
  ...UNICODE_ENCODINGS.map((encoding) => encoding.id),
  ...CHARACTER_SET_GROUPS.flatMap((group) => group.items.map((item) => item.id)),
] as [EncodingId, ...EncodingId[]];

// "Convert to" targets, like a classic editor's Encoding menu.
export const CONVERT_TARGETS: readonly EncodingId[] = ['ANSI', 'UTF-8', 'UTF-8-BOM', 'UTF-16BE-BOM', 'UTF-16LE-BOM'];

// ANSI is the Windows "Western European" code page on English-language systems.
export const ANSI_CODE_PAGE = 'windows-1252';

export function isEncodingId(value: unknown): value is EncodingId {
  return typeof value === 'string' && (ENCODING_IDS as readonly string[]).includes(value);
}

export function encodingLabel(id: string): string {
  const unicode = UNICODE_ENCODINGS.find((encoding) => encoding.id === id);
  if (unicode) {
    return unicode.label;
  }
  for (const group of CHARACTER_SET_GROUPS) {
    const item = group.items.find((candidate) => candidate.id === id);
    if (item) {
      return item.label;
    }
  }
  return id;
}

export const LINE_ENDINGS = ['CRLF', 'LF', 'CR'] as const;
export type LineEnding = typeof LINE_ENDINGS[number];

export function lineEndingLabel(lineEnding: LineEnding): string {
  if (lineEnding === 'CRLF') return 'Windows (CR LF)';
  if (lineEnding === 'CR') return 'Macintosh (CR)';
  return 'Unix (LF)';
}

export function lineSeparatorFor(lineEnding: LineEnding): string {
  if (lineEnding === 'CRLF') return '\r\n';
  if (lineEnding === 'CR') return '\r';
  return '\n';
}

export function normalizeLineEndings(text: string, lineEnding: LineEnding): string {
  return text.replace(/\r\n|\n|\r/g, lineSeparatorFor(lineEnding));
}

export function detectLineEnding(text: string): LineEnding {
  let crlf = 0;
  let lf = 0;
  let cr = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === 13) {
      if (text.charCodeAt(index + 1) === 10) {
        crlf += 1;
        index += 1;
      } else {
        cr += 1;
      }
    } else if (code === 10) {
      lf += 1;
    }
  }
  if (crlf === 0 && lf === 0 && cr === 0) return 'LF';
  if (crlf >= lf && crlf >= cr) return 'CRLF';
  return lf >= cr ? 'LF' : 'CR';
}
