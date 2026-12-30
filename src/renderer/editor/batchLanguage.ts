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

// Syntax colors for Windows batch files (.bat, .cmd): the editor's language package has none.

import { LanguageSupport, StreamLanguage } from '@codemirror/language';
import type { StreamParser } from '@codemirror/language';
import { tags } from '@lezer/highlight';

const KEYWORDS = new Set([
  'assoc', 'break', 'call', 'cd', 'chdir', 'choice', 'cls', 'color', 'copy', 'date', 'defined', 'del', 'dir', 'do',
  'echo', 'else', 'endlocal', 'equ', 'erase', 'errorlevel', 'exist', 'exit', 'find', 'findstr', 'for', 'geq', 'goto',
  'gtr', 'if', 'in', 'leq', 'lss', 'md', 'mkdir', 'mklink', 'move', 'neq', 'not', 'nul', 'path', 'pause', 'popd',
  'prompt', 'pushd', 'rd', 'ren', 'rename', 'rmdir', 'set', 'setlocal', 'shift', 'start', 'time', 'timeout', 'title',
  'type', 'ver', 'where', 'xcopy', 'robocopy', 'enabledelayedexpansion', 'enableextensions', 'disabledelayedexpansion',
]);

interface BatchState {
  // True until the first word of the command on this line has been read.
  commandStart: boolean;
}

export const batchParser: StreamParser<BatchState> = {
  name: 'batch',
  startState: () => ({ commandStart: true }),
  token(stream, state) {
    if (stream.sol()) {
      state.commandStart = true;
    }
    if (stream.eatSpace()) {
      return null;
    }
    if (state.commandStart) {
      // Comments: REM … and :: …
      if (stream.match(/^@?rem(?=\s|$)/i) || stream.match('::')) {
        stream.skipToEnd();
        return 'comment';
      }
      // Labels: :name at the start of a line.
      if (stream.match(/^:[^\s:]+/)) {
        stream.skipToEnd();
        return 'labelName';
      }
      if (stream.eat('@')) {
        return 'meta';
      }
    }
    // Variables: %~dp0, %1, %%i, %NAME%, %NAME:x=y%, !NAME!
    if (stream.match(/^%~[a-z]*[0-9]/i) || stream.match(/^%%~?[a-z]/i) || stream.match(/^%[0-9*]/)
      || stream.match(/^%[^%\s]+%/) || stream.match(/^![^!\s]+!/)) {
      state.commandStart = false;
      return 'special';
    }
    if (stream.eat('"')) {
      while (!stream.eol()) {
        if (stream.match(/^%[^%"\s]+%/) || stream.match(/^![^!"\s]+!/)) {
          continue;
        }
        if (stream.next() === '"') {
          break;
        }
      }
      state.commandStart = false;
      return 'string';
    }
    if (stream.match(/^(==|>>|2>&1|[<>|&()])/)) {
      // After a pipe, & or ( a new command starts.
      state.commandStart = /[|&(]$/.test(stream.current()) && stream.current() !== '2>&1';
      return 'operator';
    }
    if (stream.match(/^\d+(?![\w.])/)) {
      state.commandStart = false;
      return 'number';
    }
    const word = stream.match(/^[\w.-]+/) as RegExpMatchArray | null;
    if (word) {
      const wasStart = state.commandStart;
      state.commandStart = false;
      const lower = word[0].toLowerCase();
      if (KEYWORDS.has(lower)) {
        // "for ... do (" and "if ... (" keep commands inside brackets coloured too.
        if (lower === 'do' || lower === 'else') {
          state.commandStart = true;
        }
        return 'keyword';
      }
      return wasStart ? 'variableName' : null;
    }
    stream.next();
    return null;
  },
  languageData: {
    commentTokens: { line: 'REM' },
  },
  tokenTable: {
    special: tags.special(tags.variableName),
  },
};

export const batchLanguage = StreamLanguage.define(batchParser);

export function batch(): LanguageSupport {
  return new LanguageSupport(batchLanguage);
}
