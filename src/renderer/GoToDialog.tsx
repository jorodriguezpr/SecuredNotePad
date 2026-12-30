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

import { useState } from 'react';
import type { FormEvent } from 'react';

interface GoToDialogProps {
  currentLine: number;
  lineCount: number;
  currentOffset: number;
  length: number;
  onGo(target: { kind: 'line' | 'offset'; value: number }): void;
  onClose(): void;
}

export default function GoToDialog({ currentLine, lineCount, currentOffset, length, onGo, onClose }: GoToDialogProps) {
  const [kind, setKind] = useState<'line' | 'offset'>('line');
  const [value, setValue] = useState('');
  const max = kind === 'line' ? lineCount : length;
  const current = kind === 'line' ? currentLine : currentOffset;

  function submit(event: FormEvent): void {
    event.preventDefault();
    const number = Number.parseInt(value, 10);
    if (Number.isFinite(number)) {
      onGo({ kind, value: Math.max(kind === 'line' ? 1 : 0, Math.min(number, max)) });
    }
  }

  return (
    <div className="settings-backdrop" onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}>
      <section className="settings-dialog small-dialog" role="dialog" aria-modal="true" aria-labelledby="goto-title">
        <h2 id="goto-title">Go To…</h2>
        <form onSubmit={submit}>
          <div className="radio-row">
            <label><input type="radio" name="goto-kind" checked={kind === 'line'} onChange={() => setKind('line')} /> Line</label>
            <label><input type="radio" name="goto-kind" checked={kind === 'offset'} onChange={() => setKind('offset')} /> Offset</label>
          </div>
          <p className="muted">You are here: {current}</p>
          <label htmlFor="goto-value">You want to go to:</label>
          <input id="goto-value" type="number" min={kind === 'line' ? 1 : 0} max={max} autoFocus value={value} onChange={(event) => setValue(event.target.value)} />
          <p className="muted">You can't go further than: {max}</p>
          <div className="settings-actions">
            <button type="button" className="secondary" onClick={onClose}>I'm going nowhere</button>
            <button type="submit" disabled={value === ''}>Go</button>
          </div>
        </form>
      </section>
    </div>
  );
}
