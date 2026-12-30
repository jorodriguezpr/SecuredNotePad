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

import { BrowserWindow, Menu, app, dialog, shell } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';
import { RENDERER_EVENTS } from '../shared/constants';
import { CHARACTER_SET_GROUPS, CONVERT_TARGETS, ENCODING_IDS, LINE_ENDINGS, UNICODE_ENCODINGS, encodingLabel, lineEndingLabel } from '../shared/encodings';
import { acceleratorForAction } from '../shared/shortcuts';
import type { MenuState } from '../shared/types';

const windowMenus = new WeakMap<BrowserWindow, Menu>();
const windowMenuStates = new WeakMap<BrowserWindow, MenuState>();
const INITIAL_MENU_STATE: MenuState = { hasDocument: false, encoding: null, lineEnding: null, wrap: true, documentList: false };

// File → Recent Files: full paths, newest first. Empty while the vault is locked, so no path shows then.
let recentFilesProvider: () => string[] = () => [];

export function setRecentFilesProvider(provider: () => string[]): void {
  recentFilesProvider = provider;
}

// Rebuild the menus after Recent Files changed, or the vault was locked or unlocked.
export function refreshRecentFilesMenu(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && windowMenus.has(window)) {
      installApplicationMenu(window);
    }
  }
}

function recentFileLabel(index: number, path: string): string {
  // "&1" … "&9", then "1&0" (Alt shortcut letters, like Notepad++); "&" in a path must be doubled.
  const number = index < 9 ? `&${index + 1}` : '1&0';
  return `${number}  ${path.replace(/&/g, '&&')}`;
}

// Developer details shown in Help → About; the links are fixed and open in the default browser.
const DEVELOPER = {
  name: 'Jose Rodriguez',
  email: 'jrpcone@gmail.com',
  github: 'https://github.com/jorodriguezpr',
  site: 'https://microrepair.net',
} as const;

async function showAbout(window: BrowserWindow): Promise<void> {
  const { response } = await dialog.showMessageBox(window, {
    type: 'info',
    title: 'About SecuredNotePad',
    message: `SecuredNotePad ${app.getVersion()}`,
    detail: 'Encrypted Notepad++-style text editor for Windows: encrypted notes, autosave, session recovery, '
      + 'automatic idle locking with PIN, recovery key and password change.\n\n'
      + `Developer: ${DEVELOPER.name}\n`
      + `Email: ${DEVELOPER.email}\n`
      + `GitHub: ${DEVELOPER.github}\n`
      + `Site: ${DEVELOPER.site}\n\n`
      + `Copyright 2026 ${DEVELOPER.name}\n`
      + 'Licensed under the Apache License, Version 2.0. Third-party components are listed in THIRD_PARTY_NOTICES.md.',
    buttons: ['OK', 'Visit website', 'Visit GitHub'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  if (response === 1) await shell.openExternal(DEVELOPER.site);
  if (response === 2) await shell.openExternal(DEVELOPER.github);
}

// Menu items that need an open note.
const DOCUMENT_ACTIONS = /^(save|save-as|close-tab|edit-|case-|line-|sort-|comment-|trim-|blank-|eol|text-|insert-|indent-|find|replace|mark|clear-marks|select-find|goto|enc:|conv:)/;

export function menuFor(window: BrowserWindow): Menu | undefined {
  return windowMenus.get(window);
}

// Tests only (they always run with their own data folder): read a menu item's label, since Electron
// cannot read a window menu back. Read-only; never present in normal use.
if (process.env.SECUREDNOTEPAD_USER_DATA_DIR) {
  (globalThis as { __snpMenuLabel?: (id: string) => string | null }).__snpMenuLabel = (id) => {
    const window = BrowserWindow.getAllWindows()[0];
    return (window && windowMenus.get(window)?.getMenuItemById(id)?.label) ?? null;
  };
}

export function installApplicationMenu(window: BrowserWindow): void {
  function send(name: string): () => void {
    return () => {
      if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
        window.webContents.send(RENDERER_EVENTS.menuAction, name);
      }
    };
  }

  // An editor command; its shortcut is handled in the editor window, so the menu only shows it.
  function command(name: string, label: string, extra: Partial<MenuItemConstructorOptions> = {}): MenuItemConstructorOptions {
    const accelerator = acceleratorForAction(name);
    return {
      id: name,
      label,
      click: send(name),
      ...(accelerator ? { accelerator, registerAccelerator: false } : {}),
      ...extra,
    };
  }

  const separator: MenuItemConstructorOptions = { type: 'separator' };

  const recentFiles = recentFilesProvider().slice(0, 10);
  const recentSubmenu: MenuItemConstructorOptions[] = recentFiles.length === 0
    ? [{ id: 'recent-empty', label: '(No recent files)', enabled: false }]
    : [
        ...recentFiles.map((path, index): MenuItemConstructorOptions => ({ id: `recent:${index}`, label: recentFileLabel(index, path), click: send(`recent:${index}`) })),
        separator,
        { id: 'recent-clear', label: 'Clear Recent Files List', click: send('recent-clear') },
      ];

  const encodingMenu: MenuItemConstructorOptions[] = [
    ...UNICODE_ENCODINGS.map((encoding) => command(`enc:${encoding.id}`, encoding.label, { type: 'checkbox' })),
    {
      label: 'Character sets',
      submenu: CHARACTER_SET_GROUPS.map((group) => ({
        label: group.group,
        submenu: group.items.map((item) => command(`enc:${item.id}`, item.label, { type: 'checkbox' })),
      })),
    },
    separator,
    ...CONVERT_TARGETS.map((target) => command(`conv:${target}`, `Convert to ${encodingLabel(target)}`)),
    separator,
    { label: 'About encodings', click: () => {
      void dialog.showMessageBox(window, {
        type: 'info',
        title: 'Encodings',
        message: 'Encode in / Convert to',
        detail: 'Notes are always stored encrypted. The encoding decides how the text is written when you Save As a plain file.\n\n'
          + '• Choosing an encoding (top of the menu or Character sets) reads the same bytes again in that encoding, like reopening the file with it. Use it when an opened file shows the wrong characters.\n'
          + '• "Convert to" keeps the text as it looks and changes the encoding it will be saved in.',
        buttons: ['OK'],
      });
    } },
  ];

  const template: MenuItemConstructorOptions[] = [
    {
      label: '&File',
      submenu: [
        { id: 'new', label: 'New', accelerator: 'Ctrl+N', click: send('new') },
        { id: 'open', label: 'Open…', accelerator: 'Ctrl+O', click: send('open') },
        { id: 'recent-files', label: 'Recent Files', submenu: recentSubmenu },
        separator,
        { id: 'save', label: 'Save', accelerator: 'Ctrl+S', click: send('save') },
        command('save-as', 'Save As (unencrypted file)…'),
        { id: 'save-all', label: 'Save All', accelerator: 'Ctrl+Shift+S', click: send('save-all') },
        separator,
        { id: 'close-tab', label: 'Close', accelerator: 'Ctrl+W', click: send('close-tab') },
        separator,
        { id: 'exit', label: 'Exit', accelerator: 'Alt+F4', click: () => window.close() },
      ],
    },
    {
      label: '&Edit',
      submenu: [
        { role: 'undo', label: 'Undo' },
        { role: 'redo', label: 'Redo' },
        separator,
        { role: 'cut', label: 'Cut' },
        { role: 'copy', label: 'Copy' },
        { role: 'paste', label: 'Paste' },
        { role: 'delete', label: 'Delete' },
        { role: 'selectAll', label: 'Select All' },
        separator,
        { label: 'Insert', submenu: [
          command('insert-date-short', 'Date Time (short)'),
          command('insert-date-long', 'Date Time (long)'),
        ] },
        { label: 'Indent', submenu: [
          command('indent-increase', 'Increase Line Indent', { accelerator: 'Tab', registerAccelerator: false }),
          command('indent-decrease', 'Decrease Line Indent', { accelerator: 'Shift+Tab', registerAccelerator: false }),
        ] },
        { label: 'Convert Case to', submenu: [
          command('case-upper', 'UPPERCASE'),
          command('case-lower', 'lowercase'),
          command('case-proper', 'Proper Case'),
          command('case-proper-blend', 'Proper Case (blend)'),
          command('case-sentence', 'Sentence case'),
          command('case-sentence-blend', 'Sentence case (blend)'),
          command('case-invert', 'iNVERT cASE'),
          command('case-random', 'ranDOm CasE'),
        ] },
        { label: 'Line Operations', submenu: [
          command('line-duplicate', 'Duplicate Current Line'),
          command('line-delete', 'Delete Current Line'),
          command('line-remove-duplicates', 'Remove Duplicate Lines'),
          command('line-remove-consecutive-duplicates', 'Remove Consecutive Duplicate Lines'),
          command('line-join', 'Join Lines'),
          command('line-move-up', 'Move Up Current Line'),
          command('line-move-down', 'Move Down Current Line'),
          command('line-remove-empty', 'Remove Empty Lines'),
          command('line-remove-blank', 'Remove Empty Lines (Containing Blank characters)'),
          command('line-insert-above', 'Insert Blank Line Above Current'),
          command('line-insert-below', 'Insert Blank Line Below Current'),
          separator,
          command('sort-lex-asc', 'Sort Lines Lexicographically Ascending'),
          command('sort-lex-desc', 'Sort Lines Lexicographically Descending'),
          command('sort-ci-asc', 'Sort Lines Lex. Ascending Ignoring Case'),
          command('sort-ci-desc', 'Sort Lines Lex. Descending Ignoring Case'),
          command('sort-int-asc', 'Sort Lines As Integers Ascending'),
          command('sort-int-desc', 'Sort Lines As Integers Descending'),
          command('sort-dec-asc', 'Sort Lines As Decimals Ascending'),
          command('sort-dec-desc', 'Sort Lines As Decimals Descending'),
          command('sort-length-asc', 'Sort Lines By Length Ascending'),
          command('sort-length-desc', 'Sort Lines By Length Descending'),
          command('line-reverse', 'Reverse Line Order'),
          command('line-random', 'Randomize Line Order'),
        ] },
        { label: 'Comment/Uncomment', submenu: [
          command('comment-toggle', 'Toggle Single Line Comment'),
          command('comment-block', 'Block Comment / Uncomment'),
        ] },
        { label: 'Blank Operations', submenu: [
          command('trim-trailing', 'Trim Trailing Space'),
          command('trim-leading', 'Trim Leading Space'),
          command('trim-both', 'Trim Leading and Trailing Space'),
          command('blank-eol-to-space', 'EOL to Space'),
          command('blank-trim-eol', 'Trim both and EOL to Space'),
          separator,
          command('blank-tab-to-space', 'TAB to Space'),
          command('blank-space-to-tab-all', 'Space to TAB (All)'),
          command('blank-space-to-tab-leading', 'Space to TAB (Leading)'),
        ] },
        { label: 'EOL Conversion', submenu: LINE_ENDINGS.map((lineEnding) => command(`eol:${lineEnding}`, lineEndingLabel(lineEnding), { type: 'checkbox' })) },
        { label: 'Convert Selected Text', submenu: [
          command('text-base64-encode', 'Base64 Encode'),
          command('text-base64-decode', 'Base64 Decode'),
          separator,
          command('text-url-encode', 'URL Encode'),
          command('text-url-decode', 'URL Decode'),
          separator,
          command('text-html-encode', 'HTML Encode (< > && " \')'),
          command('text-html-decode', 'HTML Decode'),
          separator,
          command('text-hex-encode', 'Text to Hex'),
          command('text-hex-decode', 'Hex to Text'),
        ] },
      ],
    },
    {
      label: '&Search',
      submenu: [
        command('find', 'Find…'),
        command('replace', 'Replace…'),
        command('find-next', 'Find Next'),
        command('find-previous', 'Find Previous'),
        command('select-find-next', 'Select and Find Next'),
        command('select-find-previous', 'Select and Find Previous'),
        separator,
        command('mark', 'Mark…'),
        command('clear-marks', 'Clear All Marks'),
        separator,
        command('goto', 'Go to…'),
        command('goto-brace', 'Go to Matching Brace'),
        separator,
        { id: 'find-vault', label: 'Find in Vault…', accelerator: 'Ctrl+Shift+F', click: send('find-vault') },
      ],
    },
    {
      label: '&View',
      submenu: [
        { id: 'toggle-document-list', label: 'Document List', type: 'checkbox', click: send('toggle-document-list') },
        { id: 'toggle-wrap', label: 'Word Wrap', type: 'checkbox', checked: true, click: send('toggle-wrap') },
        separator,
        { role: 'zoomIn', label: 'Zoom In' },
        { role: 'zoomOut', label: 'Zoom Out' },
        { role: 'resetZoom', label: 'Restore Default Zoom' },
        separator,
        { role: 'togglefullscreen', label: 'Full Screen' },
      ],
    },
    {
      label: 'E&ncoding',
      submenu: encodingMenu,
    },
    {
      label: 'Securit&y',
      submenu: [
        { id: 'security-settings', label: 'Security Settings…', click: send('security-settings') },
        separator,
        { id: 'change-password', label: 'Change Master Password…', click: send('change-password') },
        { id: 'pin', label: 'PIN…', click: send('pin') },
        { id: 'recovery-key', label: 'Recovery Key…', click: send('recovery-key') },
        separator,
        // Ctrl+L is handled in the editor window, so it works in the editor and in dialogs alike.
        command('lock', 'Lock Now'),
        { id: 'lock-password', label: 'Lock and Require Master Password', click: send('lock-password') },
      ],
    },
    {
      label: '&Help',
      submenu: [
        {
          id: 'about',
          label: 'About SecuredNotePad',
          click: () => { void showAbout(window); },
        },
      ],
    },
  ];
  const menu = Menu.buildFromTemplate(template);
  windowMenus.set(window, menu);
  window.setMenu(menu);
  updateMenuState(window, windowMenuStates.get(window) ?? INITIAL_MENU_STATE);
}

// Tick the active note's encoding and line ending, and grey out note commands when no note is open.
export function updateMenuState(window: BrowserWindow, state: MenuState): void {
  windowMenuStates.set(window, state);
  const menu = windowMenus.get(window);
  if (!menu) {
    return;
  }
  for (const id of ENCODING_IDS) {
    const item = menu.getMenuItemById(`enc:${id}`);
    if (item) item.checked = state.encoding === id;
  }
  for (const lineEnding of LINE_ENDINGS) {
    const item = menu.getMenuItemById(`eol:${lineEnding}`);
    if (item) item.checked = state.lineEnding === lineEnding;
  }
  const wrap = menu.getMenuItemById('toggle-wrap');
  if (wrap) wrap.checked = state.wrap;
  const documentList = menu.getMenuItemById('toggle-document-list');
  if (documentList) documentList.checked = state.documentList;

  const visit = (items: Electron.MenuItem[]): void => {
    for (const item of items) {
      if (item.id && DOCUMENT_ACTIONS.test(item.id) && item.id !== 'save-all' && item.id !== 'find-vault') {
        item.enabled = state.hasDocument;
      }
      if (item.submenu) visit(item.submenu.items);
    }
  };
  visit(menu.items);
}
