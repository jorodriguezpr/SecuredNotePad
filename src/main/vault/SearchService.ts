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

import type { SearchInput, SearchResult } from '../../shared/types';
import type { VaultService } from './VaultService';

const MAX_RESULTS = 200;

export class SearchService {
  public constructor(private readonly vault: VaultService) {}

  public async search(input: SearchInput): Promise<SearchResult[]> {
    if (!input.query) {
      return [];
    }
    const source = input.useRegex ? input.query : this.escapeRegExp(input.query);
    const flags = input.caseSensitive ? 'gu' : 'giu';
    const matcher = new RegExp(source, flags);
    const results: SearchResult[] = [];

    for (const note of await this.vault.getSearchableNotes()) {
      const lines = note.body.split(/\r\n|\n|\r/);
      for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
        const line = lines[lineIndex] ?? '';
        matcher.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = matcher.exec(line)) !== null) {
          results.push({
            noteId: note.noteId,
            title: note.title,
            line: lineIndex + 1,
            column: match.index,
            preview: line.slice(0, 500),
            matchLength: match[0].length,
          });
          if (results.length >= MAX_RESULTS) {
            return results;
          }
          if (match[0].length === 0) {
            matcher.lastIndex += 1;
          }
        }
      }
    }
    return results;
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
