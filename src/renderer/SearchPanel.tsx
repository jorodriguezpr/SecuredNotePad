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
import type { SearchInput, SearchResult } from '../shared/types';

interface SearchPanelProps {
  search(input: SearchInput): Promise<SearchResult[]>;
  onOpenResult(result: SearchResult): void;
  onClose?: (() => void) | undefined;
}

export default function SearchPanel({ search, onOpenResult, onClose }: SearchPanelProps) {
  const [query, setQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setSearching(true);
    setError('');
    try {
      setResults(await search({ query, caseSensitive, useRegex }));
    } catch (reason) {
      setResults([]);
      setError(reason instanceof Error ? reason.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  }

  return (
    <section className="search-panel" aria-labelledby="vault-search-heading">
      <div className="panel-heading">
        <h2 id="vault-search-heading">Find in Vault</h2>
        {onClose && <button className="panel-close" aria-label="Close search panel" onClick={onClose}>×</button>}
      </div>
      <form onSubmit={submit}>
        <div className="search-row">
          <input
            id="vault-search-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search encrypted vault…"
            maxLength={500}
            required
          />
          <button type="submit" disabled={searching || !query}>{searching ? '…' : 'Search'}</button>
        </div>
        <div className="search-options">
          <label><input type="checkbox" checked={caseSensitive} onChange={(event) => setCaseSensitive(event.target.checked)} /> Match case</label>
          <label><input type="checkbox" checked={useRegex} onChange={(event) => setUseRegex(event.target.checked)} /> Regex</label>
        </div>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {!searching && results.length === 0 && query && <p className="muted">No matches.</p>}
      <ul className="search-results">
        {results.map((result, index) => (
          <li key={`${result.noteId}-${result.line}-${result.column}-${index}`}>
            <button type="button" onClick={() => onOpenResult(result)}>
              <strong>{result.title}</strong>
              <span>{result.line}:{result.column + 1}</span>
              <code>{result.preview || '(empty line)'}</code>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
