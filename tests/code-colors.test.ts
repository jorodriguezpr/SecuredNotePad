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
import { ensureSyntaxTree, StringStream } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { javascript } from '@codemirror/lang-javascript';
import { batchParser } from '../src/renderer/editor/batchLanguage';
import { bracketDecorations } from '../src/renderer/editor/codeColors';
import { languageForFileName } from '../src/shared/languages';

function batchTokens(source: string): Array<[string, string | null]> {
  const state = batchParser.startState!(4);
  const tokens: Array<[string, string | null]> = [];
  for (const line of source.split('\n')) {
    const stream = new StringStream(line, 4, 2);
    while (!stream.eol()) {
      const style = batchParser.token(stream, state);
      if (stream.current().trim()) {
        tokens.push([stream.current(), style]);
      }
      stream.start = stream.pos;
    }
  }
  return tokens;
}

function bracketClasses(state: EditorState): Array<[number, string]> {
  const found: Array<[number, string]> = [];
  bracketDecorations(state, [{ from: 0, to: state.doc.length }]).between(0, state.doc.length, (from, _to, value) => {
    found.push([from, String(value.spec.class)]);
  });
  return found;
}

describe('batch file colours', () => {
  it('finds comments, labels, variables, keywords and strings', () => {
    const tokens = batchTokens('@echo off\nREM a comment\n:: another\n:start\nset NAME="C:\\%USERNAME%"\nfor %%i in (*.txt) do echo %%i\ngoto :eof');
    expect(tokens).toContainEqual(['@', 'meta']);
    expect(tokens).toContainEqual(['echo', 'keyword']);
    expect(tokens).toContainEqual(['REM a comment', 'comment']);
    expect(tokens).toContainEqual([':: another', 'comment']);
    expect(tokens).toContainEqual([':start', 'labelName']);
    expect(tokens).toContainEqual(['set', 'keyword']);
    expect(tokens).toContainEqual(['"C:\\%USERNAME%"', 'string']);
    expect(tokens).toContainEqual(['%%i', 'special']);
    expect(tokens).toContainEqual(['for', 'keyword']);
    expect(tokens).toContainEqual(['(', 'operator']);
    expect(tokens).toContainEqual(['goto', 'keyword']);
  });
});

describe('brackets coloured by depth', () => {
  it('colours each nesting level and skips brackets inside strings and comments', () => {
    const doc = "f(a[1], '(x)') { g() } // (no)";
    const state = EditorState.create({ doc, extensions: [javascript()] });
    ensureSyntaxTree(state, state.doc.length, 5_000);
    const classes = bracketClasses(state);
    const at = (char: string, nth = 0) => {
      let index = -1;
      for (let count = 0; count <= nth; count += 1) index = doc.indexOf(char, index + 1);
      return index;
    };
    expect(classes).toEqual([
      [at('('), 'cm-snp-bracket-0'],
      [at('['), 'cm-snp-bracket-1'],
      [at(']'), 'cm-snp-bracket-1'],
      [at(')', 1), 'cm-snp-bracket-0'],
      [at('{'), 'cm-snp-bracket-0'],
      [at('(', 2), 'cm-snp-bracket-1'],
      [at(')', 2), 'cm-snp-bracket-1'],
      [at('}'), 'cm-snp-bracket-0'],
    ]);
  });

  it('leaves Plain Text brackets alone', () => {
    expect(bracketClasses(EditorState.create({ doc: '(a [b] {c})' }))).toEqual([]);
  });
});

describe('language from the file name', () => {
  it('maps the requested file types', () => {
    expect(languageForFileName('notes.md')).toBe('Markdown');
    expect(languageForFileName('index.html')).toBe('HTML');
    expect(languageForFileName('app.js')).toBe('JavaScript');
    expect(languageForFileName('data.json')).toBe('JSON');
    expect(languageForFileName('pom.xml')).toBe('XML');
    expect(languageForFileName('main.py')).toBe('Python');
    expect(languageForFileName('index.php')).toBe('PHP');
    expect(languageForFileName('Main.java')).toBe('Java');
    expect(languageForFileName('deploy.ps1')).toBe('PowerShell');
    expect(languageForFileName('build.bat')).toBe('Batch');
    expect(languageForFileName('run.cmd')).toBe('Batch');
    expect(languageForFileName('install.sh')).toBe('Shell');
    expect(languageForFileName('shopping list')).toBe('Plain Text');
  });
});
