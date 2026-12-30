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

export interface FindResultItem {
  noteId: string;
  title: string;
  line: number;
  column: number;
  from: number;
  to: number;
  preview: string;
}

export interface FindResults {
  query: string;
  scope: string;
  items: FindResultItem[];
  truncated: boolean;
}

interface FindResultsPanelProps {
  results: FindResults;
  onOpen(item: FindResultItem): void;
  onClose(): void;
}

// Bottom panel listing "Find All" hits, grouped by note.
export default function FindResultsPanel({ results, onOpen, onClose }: FindResultsPanelProps) {
  const groups = new Map<string, FindResultItem[]>();
  for (const item of results.items) {
    const group = groups.get(item.noteId) ?? [];
    group.push(item);
    groups.set(item.noteId, group);
  }
  return (
    <section className="find-results" aria-label="Search results">
      <div className="panel-heading">
        <h2>
          Search "{results.query}" ({results.items.length} hits in {groups.size} {groups.size === 1 ? 'note' : 'notes'} — {results.scope})
          {results.truncated ? ' — first results only' : ''}
        </h2>
        <button type="button" className="panel-close" aria-label="Close search results" onClick={onClose}>×</button>
      </div>
      <div className="find-results-list">
        {[...groups.entries()].map(([noteId, items]) => (
          <div key={noteId} className="find-results-group">
            <div className="find-results-note">{items[0]?.title} ({items.length} hits)</div>
            <ul>
              {items.map((item) => (
                <li key={`${item.from}-${item.to}`}>
                  <button type="button" onClick={() => onOpen(item)}>
                    <span className="find-results-line">Line {item.line}:</span> <code>{item.preview}</code>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
