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

import { useEffect, useRef } from 'react';
import { basicSetup } from 'codemirror';
import { LanguageDescription } from '@codemirror/language';
import type { LanguageSupport } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { indentWithTab } from '@codemirror/commands';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { lineSeparatorFor } from '../../shared/encodings';
import type { LineEnding } from '../../shared/encodings';
import { EDITOR_MODE_NAMES } from '../../shared/languages';
import type { SupportedLanguage } from '../../shared/languages';
import { marksField } from './marks';
import { markdown } from '@codemirror/lang-markdown';
import { batch } from './batchLanguage';
import { codeColors } from './codeColors';

// Languages with their own highlighter here (not in the editor's language package).
const LOCAL_LANGUAGES: Record<string, () => LanguageSupport> = {
  Batch: batch,
  // Code inside ``` fences gets the colours of its own language (```js, ```php, ```powershell …).
  Markdown: () => markdown({ codeLanguages: languages }),
};

export interface CodeEditorProps {
  noteId: string;
  value: string;
  language: string;
  lineEnding: LineEnding;
  cursor: { line: number; column: number };
  wrap: boolean;
  onChange(noteId: string, value: string): void;
  onCursorChange(
    noteId: string,
    cursor: { line: number; column: number },
    selectionLength: number,
  ): void;
  onReady(noteId: string, view: EditorView): void;
  onDestroy(noteId: string): void;
}

const languageCompartment = new Compartment();
const lineWrappingCompartment = new Compartment();
const lineSeparatorCompartment = new Compartment();

const lightEditorTheme = EditorView.theme({
  '&': { backgroundColor: '#ffffff', color: '#1e1e1e' },
  '.cm-content': { caretColor: '#1e1e1e' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#1e1e1e' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: '#b4d5fe',
  },
  '.cm-panels': { backgroundColor: '#f7f8fa', color: '#1e1e1e' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid #c9ced6' },
  '.cm-searchMatch': { backgroundColor: '#ffe89e', outline: '1px solid #d9b23c' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: '#ffd35e' },
  '.cm-activeLine': { backgroundColor: '#f5f9ff66' },
  '.cm-gutters': {
    backgroundColor: '#ffffff',
    color: '#96a0ad',
    border: 'none',
    borderRight: '1px solid #e2e5ea',
  },
  '.cm-activeLineGutter': { backgroundColor: '#eef4fc', color: '#455062' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 8px 0 12px' },
  '.cm-foldPlaceholder': {
    backgroundColor: '#dbe7f6',
    border: 'none',
    color: '#173a64',
  },
  '.cm-tooltip': { backgroundColor: '#ffffff', border: '1px solid #c9ced6' },
  '.cm-snp-mark': { backgroundColor: '#ff9e9e88', outline: '1px solid #e06666' },
}, { dark: false });

function lineSeparator(lineEnding: LineEnding): string {
  return lineSeparatorFor(lineEnding);
}

export default function CodeEditor({
  noteId,
  value,
  language,
  lineEnding,
  cursor,
  wrap,
  onChange,
  onCursorChange,
  onReady,
  onDestroy,
}: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const applyingExternalValueRef = useRef(false);
  const languageRequestRef = useRef(0);
  const callbacksRef = useRef({ onChange, onCursorChange, onReady, onDestroy });
  callbacksRef.current = { onChange, onCursorChange, onReady, onDestroy };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const view = new EditorView({
      parent: container,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          keymap.of([indentWithTab]),
          marksField,
          lightEditorTheme,
          codeColors(),
          languageCompartment.of([]),
          lineWrappingCompartment.of(wrap ? EditorView.lineWrapping : []),
          lineSeparatorCompartment.of(EditorState.lineSeparator.of(lineSeparator(lineEnding))),
          EditorView.updateListener.of((update) => {
            if (update.selectionSet) {
              const mainSelection = update.state.selection.main;
              const line = update.state.doc.lineAt(mainSelection.head);
              const selectionLength = update.state.selection.ranges.reduce(
                (total, range) => total + range.to - range.from,
                0,
              );
              callbacksRef.current.onCursorChange(
                noteId,
                { line: line.number, column: mainSelection.head - line.from },
                selectionLength,
              );
            }

            if (update.docChanged && !applyingExternalValueRef.current) {
              callbacksRef.current.onChange(noteId, update.state.doc.toString());
            }
          }),
        ],
      }),
    });

    const initialLine = view.state.doc.line(Math.max(1, Math.min(cursor.line, view.state.doc.lines)));
    const initialPosition = initialLine.from + Math.min(cursor.column, initialLine.length);
    view.dispatch({ selection: { anchor: initialPosition } });
    viewRef.current = view;
    callbacksRef.current.onReady(noteId, view);

    return () => {
      if (viewRef.current === view) {
        viewRef.current = null;
      }
      view.destroy();
      callbacksRef.current.onDestroy(noteId);
    };
  }, [noteId]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }

    const currentValue = view.state.doc.toString();
    if (currentValue === value) {
      return;
    }

    applyingExternalValueRef.current = true;
    try {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
      });
    } finally {
      applyingExternalValueRef.current = false;
    }
  }, [noteId, value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }

    let cancelled = false;
    const request = ++languageRequestRef.current;
    const local = LOCAL_LANGUAGES[language];
    if (local) {
      view.dispatch({ effects: languageCompartment.reconfigure(local()) });
      return () => {
        cancelled = true;
      };
    }
    const modeName = EDITOR_MODE_NAMES[language as SupportedLanguage] ?? language;
    const description = LanguageDescription.matchLanguageName(languages, modeName, false);

    if (!description) {
      view.dispatch({ effects: languageCompartment.reconfigure([]) });
      return () => {
        cancelled = true;
      };
    }

    void description.load()
      .then((support: LanguageSupport) => {
        if (cancelled || request !== languageRequestRef.current || viewRef.current !== view) {
          return;
        }
        view.dispatch({ effects: languageCompartment.reconfigure(support) });
      })
      .catch(() => {
        if (cancelled || request !== languageRequestRef.current || viewRef.current !== view) {
          return;
        }
        view.dispatch({ effects: languageCompartment.reconfigure([]) });
      });

    return () => {
      cancelled = true;
    };
  }, [language, noteId]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    view.dispatch({
      effects: lineWrappingCompartment.reconfigure(wrap ? EditorView.lineWrapping : []),
    });
  }, [noteId, wrap]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    view.dispatch({
      effects: lineSeparatorCompartment.reconfigure(
        EditorState.lineSeparator.of(lineSeparator(lineEnding)),
      ),
    });
  }, [lineEnding, noteId]);

  return <div ref={containerRef} className="code-editor" data-note-id={noteId} />;
}
