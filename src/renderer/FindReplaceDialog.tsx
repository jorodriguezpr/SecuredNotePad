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
import type { FormEvent, KeyboardEvent } from 'react';
import type { SearchMode } from './search/findEngine';

export type FindTab = 'find' | 'replace' | 'mark';

export interface FindState {
  query: string;
  replacement: string;
  mode: SearchMode;
  matchCase: boolean;
  wholeWord: boolean;
  wrap: boolean;
  backward: boolean;
  inSelection: boolean;
  dotMatchesNewline: boolean;
  purgeMarks: boolean;
}

export const DEFAULT_FIND_STATE: FindState = {
  query: '',
  replacement: '',
  mode: 'normal',
  matchCase: false,
  wholeWord: false,
  wrap: true,
  backward: false,
  inSelection: false,
  dotMatchesNewline: false,
  purgeMarks: true,
};

export type FindAction =
  | 'find-next'
  | 'count'
  | 'find-all'
  | 'find-all-open'
  | 'replace'
  | 'replace-all'
  | 'replace-all-open'
  | 'mark-all'
  | 'clear-marks';

export interface FindMessage {
  text: string;
  kind: 'info' | 'success' | 'error';
}

interface FindReplaceDialogProps {
  tab: FindTab;
  state: FindState;
  message: FindMessage | null;
  focusToken: number;
  onTabChange(tab: FindTab): void;
  onChange(state: FindState): void;
  onAction(action: FindAction): void;
  onClose(): void;
}

export default function FindReplaceDialog({ tab, state, message, focusToken, onTabChange, onChange, onAction, onClose }: FindReplaceDialogProps) {
  const queryRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    queryRef.current?.focus();
    queryRef.current?.select();
  }, [tab, focusToken]);

  function set<K extends keyof FindState>(key: K, value: FindState[K]): void {
    onChange({ ...state, [key]: value });
  }

  function submit(event: FormEvent): void {
    event.preventDefault();
    onAction(tab === 'mark' ? 'mark-all' : 'find-next');
  }

  function keyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  }

  const regex = state.mode === 'regex';
  const tabs: Array<[FindTab, string]> = [['find', 'Find'], ['replace', 'Replace'], ['mark', 'Mark']];

  return (
    <section className="find-dialog" role="dialog" aria-label="Find and Replace" onKeyDown={keyDown}>
      <div className="find-dialog-header">
        <div className="find-tabs" role="tablist">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? 'find-tab active' : 'find-tab'}
              onClick={() => onTabChange(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="panel-close" aria-label="Close find dialog" onClick={onClose}>×</button>
      </div>
      <form className="find-body" onSubmit={submit}>
        <div className="find-fields">
          <label className="find-row">
            <span>Find what :</span>
            <input
              ref={queryRef}
              id="find-what"
              aria-label="Find what"
              value={state.query}
              onChange={(event) => set('query', event.target.value)}
              spellCheck={false}
            />
          </label>
          {tab === 'replace' && (
            <label className="find-row">
              <span>Replace with :</span>
              <input
                id="replace-with"
                aria-label="Replace with"
                value={state.replacement}
                onChange={(event) => set('replacement', event.target.value)}
                spellCheck={false}
              />
            </label>
          )}
          <div className="find-options">
            <div className="find-checks">
              {tab !== 'mark' && (
                <label><input type="checkbox" checked={state.backward} onChange={(event) => set('backward', event.target.checked)} /> Backward direction</label>
              )}
              <label title={regex ? 'Not available with regular expressions' : undefined}>
                <input type="checkbox" checked={state.wholeWord && !regex} disabled={regex} onChange={(event) => set('wholeWord', event.target.checked)} /> Match whole word only
              </label>
              <label><input type="checkbox" checked={state.matchCase} onChange={(event) => set('matchCase', event.target.checked)} /> Match case</label>
              {tab !== 'mark' && (
                <label><input type="checkbox" checked={state.wrap} onChange={(event) => set('wrap', event.target.checked)} /> Wrap around</label>
              )}
              <label><input type="checkbox" checked={state.inSelection} onChange={(event) => set('inSelection', event.target.checked)} /> In selection</label>
              {tab === 'mark' && (
                <label><input type="checkbox" checked={state.purgeMarks} onChange={(event) => set('purgeMarks', event.target.checked)} /> Purge for each search</label>
              )}
            </div>
            <fieldset className="find-mode">
              <legend>Search Mode</legend>
              <label><input type="radio" name="find-mode" checked={state.mode === 'normal'} onChange={() => set('mode', 'normal')} /> Normal</label>
              <label><input type="radio" name="find-mode" checked={state.mode === 'extended'} onChange={() => set('mode', 'extended')} /> Extended (\n, \r, \t, \0, \x…)</label>
              <label><input type="radio" name="find-mode" checked={regex} onChange={() => set('mode', 'regex')} /> Regular expression</label>
              <label className="find-indent">
                <input type="checkbox" checked={state.dotMatchesNewline} disabled={!regex} onChange={(event) => set('dotMatchesNewline', event.target.checked)} /> . matches newline
              </label>
            </fieldset>
          </div>
        </div>
        <div className="find-buttons">
          {tab === 'find' && (
            <>
              <button type="submit">Find Next</button>
              <button type="button" onClick={() => onAction('count')}>Count</button>
              <button type="button" onClick={() => onAction('find-all')}>Find All in Current Document</button>
              <button type="button" onClick={() => onAction('find-all-open')}>Find All in All Opened Documents</button>
            </>
          )}
          {tab === 'replace' && (
            <>
              <button type="submit">Find Next</button>
              <button type="button" onClick={() => onAction('replace')}>Replace</button>
              <button type="button" onClick={() => onAction('replace-all')}>Replace All</button>
              <button type="button" onClick={() => onAction('replace-all-open')}>Replace All in All Opened Documents</button>
            </>
          )}
          {tab === 'mark' && (
            <>
              <button type="submit">Mark All</button>
              <button type="button" onClick={() => onAction('clear-marks')}>Clear all marks</button>
            </>
          )}
          <button type="button" className="secondary" onClick={onClose}>Close</button>
        </div>
      </form>
      <p className={`find-status ${message?.kind ?? ''}`} role="status" aria-live="polite">{message?.text ?? ''}</p>
    </section>
  );
}
