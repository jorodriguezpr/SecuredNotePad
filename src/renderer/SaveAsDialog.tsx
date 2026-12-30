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

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { CHARACTER_SET_GROUPS, LINE_ENDINGS, UNICODE_ENCODINGS, lineEndingLabel } from '../shared/encodings';
import type { EncodingId, LineEnding } from '../shared/encodings';

const api = window.securedNotePad;

interface SaveAsDialogProps {
  title: string;
  encoding: EncodingId;
  lineEnding: LineEnding;
  onSave(options: { encoding: EncodingId; lineEnding: LineEnding }): void;
  onOpenSettings(): void;
  onClose(): void;
}

// Step one of Save As: pick encoding and line ending, and accept that the copy is not encrypted.
// The main process then asks again with a native warning before showing the file dialog.
export default function SaveAsDialog({ title, encoding, lineEnding, onSave, onOpenSettings, onClose }: SaveAsDialogProps) {
  const [policy, setPolicy] = useState<'strict' | 'normal' | null>(null);
  const [selectedEncoding, setSelectedEncoding] = useState<EncodingId>(encoding);
  const [selectedLineEnding, setSelectedLineEnding] = useState<LineEnding>(lineEnding);
  const [understood, setUnderstood] = useState(false);

  useEffect(() => {
    api.getSecuritySettings()
      .then((settings) => setPolicy(settings.exportPolicy))
      .catch(() => setPolicy('strict'));
  }, []);

  function submit(event: FormEvent): void {
    event.preventDefault();
    onSave({ encoding: selectedEncoding, lineEnding: selectedLineEnding });
  }

  return (
    <div className="settings-backdrop" onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}>
      <section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="save-as-title">
        <h2 id="save-as-title">Save As (unencrypted file)</h2>
        {policy === null && <p>Loading encrypted settings…</p>}
        {policy === 'strict' && (
          <>
            <p>Saving an ordinary, unencrypted file is turned off. The export policy is <strong>Strict</strong>.</p>
            <p className="muted">Your notes stay encrypted in the vault. To allow unencrypted files, change the export policy to Normal in Security Settings.</p>
            <div className="settings-actions">
              <button type="button" className="secondary" onClick={onClose}>Close</button>
              <button type="button" onClick={onOpenSettings}>Open Security Settings</button>
            </div>
          </>
        )}
        {policy === 'normal' && (
          <form onSubmit={submit}>
            <p className="warning">
              This writes "{title}" to a normal file that is <strong>not encrypted</strong>. Anyone who can read that folder can read the note.
              The note in the vault stays encrypted, and from now on Save writes this note back to that file.
            </p>
            <label htmlFor="save-as-encoding">Encoding</label>
            <select id="save-as-encoding" value={selectedEncoding} onChange={(event) => setSelectedEncoding(event.target.value as EncodingId)}>
              <optgroup label="Unicode and ANSI">
                {UNICODE_ENCODINGS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </optgroup>
              {CHARACTER_SET_GROUPS.map((group) => (
                <optgroup key={group.group} label={group.group}>
                  {group.items.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </optgroup>
              ))}
            </select>
            <label htmlFor="save-as-eol">Line ending</label>
            <select id="save-as-eol" value={selectedLineEnding} onChange={(event) => setSelectedLineEnding(event.target.value as LineEnding)}>
              {LINE_ENDINGS.map((item) => <option key={item} value={item}>{lineEndingLabel(item)}</option>)}
            </select>
            <label className="settings-checkbox">
              <input type="checkbox" checked={understood} onChange={(event) => setUnderstood(event.target.checked)} />
              I understand the new file will not be encrypted
            </label>
            <p className="muted">Each unencrypted save is recorded in the encrypted export log (date, file type, encoding and size; no file name and no text).</p>
            <div className="settings-actions">
              <button type="button" className="secondary" onClick={onClose}>Cancel</button>
              <button type="submit" disabled={!understood}>Choose file…</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
