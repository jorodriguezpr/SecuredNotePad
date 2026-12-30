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

import { encodingLabel, lineEndingLabel } from '../../shared/encodings';
import type { EditorTabState } from './editorTypes';

export interface StatusBarProps {
  tab: EditorTabState | null;
  message: string;
}

export default function StatusBar({ tab, message }: StatusBarProps) {
  const saveState = tab?.saving ? 'Saving…' : tab?.dirty ? 'Dirty' : 'Saved (encrypted)';

  return (
    <footer className="status-bar" aria-label="Editor status">
      <span className="status-bar-message" role="status" aria-live="polite">
        {message}
      </span>
      {tab ? (
        <div className="status-bar-details">
          <span>Ln {tab.cursor.line}, Col {tab.cursor.column + 1}</span>
          <span>Sel {tab.selectionLength}</span>
          <span title="Encoding used when saving a plain-file copy">{encodingLabel(tab.encoding)}</span>
          <span>{lineEndingLabel(tab.lineEnding)}</span>
          <span>{tab.language || 'Plain Text'}</span>
          <span className="status-bar-save-state" role="status" aria-live="polite">
            {saveState}
          </span>
        </div>
      ) : (
        <span className="status-bar-empty">No note open</span>
      )}
    </footer>
  );
}
