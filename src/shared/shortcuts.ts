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

// Editor shortcuts handled in the editor window, before the code editor's own key bindings.
// The menu shows them as labels only, so a key press never runs an action twice.
// "anywhere": also works while typing in a dialog box (search and navigation only).

export interface EditorShortcut {
  accelerator: string;
  action: string;
  anywhere?: boolean;
}

export const EDITOR_SHORTCUTS: readonly EditorShortcut[] = [
  { accelerator: 'Ctrl+L', action: 'lock', anywhere: true },
  { accelerator: 'Ctrl+Alt+S', action: 'save-as' },
  { accelerator: 'Ctrl+F', action: 'find', anywhere: true },
  { accelerator: 'Ctrl+H', action: 'replace', anywhere: true },
  { accelerator: 'Ctrl+M', action: 'mark', anywhere: true },
  { accelerator: 'F3', action: 'find-next', anywhere: true },
  { accelerator: 'Shift+F3', action: 'find-previous', anywhere: true },
  { accelerator: 'Ctrl+F3', action: 'select-find-next' },
  { accelerator: 'Ctrl+Shift+F3', action: 'select-find-previous' },
  { accelerator: 'Ctrl+G', action: 'goto', anywhere: true },
  { accelerator: 'Ctrl+B', action: 'goto-brace' },
  { accelerator: 'Ctrl+D', action: 'line-duplicate' },
  { accelerator: 'Ctrl+J', action: 'line-join' },
  { accelerator: 'Ctrl+Shift+L', action: 'line-delete' },
  { accelerator: 'Ctrl+Shift+Up', action: 'line-move-up' },
  { accelerator: 'Ctrl+Shift+Down', action: 'line-move-down' },
  { accelerator: 'Ctrl+Alt+Enter', action: 'line-insert-above' },
  { accelerator: 'Ctrl+Alt+Shift+Enter', action: 'line-insert-below' },
  { accelerator: 'Ctrl+Shift+U', action: 'case-upper' },
  { accelerator: 'Ctrl+U', action: 'case-lower' },
  { accelerator: 'Alt+U', action: 'case-proper' },
  { accelerator: 'Alt+Shift+U', action: 'case-proper-blend' },
  { accelerator: 'Ctrl+Alt+U', action: 'case-sentence' },
  { accelerator: 'Ctrl+Alt+Shift+U', action: 'case-sentence-blend' },
  { accelerator: 'Ctrl+Alt+I', action: 'case-invert' },
  { accelerator: 'Ctrl+Q', action: 'comment-toggle' },
  { accelerator: 'Ctrl+Shift+Q', action: 'comment-block' },
  { accelerator: 'Ctrl+Alt+D', action: 'insert-date-short' },
  { accelerator: 'Ctrl+Alt+Shift+D', action: 'insert-date-long' },
];

const KEY_NAMES: Record<string, string> = {
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  Escape: 'Esc',
  Tab: 'Tab',
};

// Turn a keydown into the accelerator text used above, for example "Ctrl+Shift+Up".
export function acceleratorFromKey(event: { key: string; code: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }): string | null {
  let key: string | undefined;
  if (/^Key[A-Z]$/.test(event.code)) key = event.code.slice(3);
  else if (/^Digit[0-9]$/.test(event.code)) key = event.code.slice(5);
  // Keys sent by software (on-screen keyboards, remote-desktop and macro tools) can arrive without a code.
  else if (event.code === '' && /^[a-z0-9]$/i.test(event.key)) key = event.key.toUpperCase();
  else if (/^F([1-9]|1[0-2])$/.test(event.key)) key = event.key;
  else key = KEY_NAMES[event.key] ?? KEY_NAMES[event.code];
  if (!key) {
    return null;
  }
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  parts.push(key);
  return parts.join('+');
}

export function shortcutFor(accelerator: string): EditorShortcut | undefined {
  return EDITOR_SHORTCUTS.find((shortcut) => shortcut.accelerator === accelerator);
}

export function acceleratorForAction(action: string): string | undefined {
  return EDITOR_SHORTCUTS.find((shortcut) => shortcut.action === action)?.accelerator;
}
