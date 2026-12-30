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

import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { languageForFileName } from '../src/shared/languages';
import { AtomicFileWriter } from '../src/main/vault/AtomicFileWriter';
import { CryptoService } from '../src/main/vault/CryptoService';
import { KeyManager } from '../src/main/vault/KeyManager';
import { SearchService } from '../src/main/vault/SearchService';
import { SessionService } from '../src/main/vault/SessionService';
import { VaultFile } from '../src/main/vault/VaultFile';
import { VaultService } from '../src/main/vault/VaultService';

const password = 'session test password';
const testKdf = { memKiB: 8_192, iterations: 1, lanes: 1 };

describe('encrypted editor sessions and search', () => {
  let directory: string;
  let keyManager: KeyManager;
  let writer: AtomicFileWriter;
  let vault: VaultService;
  let sessions: SessionService;
  let search: SearchService;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'securednotepad-session-'));
    keyManager = new KeyManager(new CryptoService(testKdf));
    writer = new AtomicFileWriter();
    vault = new VaultService(directory, keyManager, writer);
    sessions = new SessionService(directory, keyManager, writer);
    search = new SearchService(vault);
    await vault.initialize(password);
  });

  afterEach(async () => {
    vault.lock();
    await rm(directory, { recursive: true, force: true });
  });

  it('persists encrypted tab/cursor state and restores it after lock and unlock', async () => {
    const first = await vault.createNote({ title: 'First tab', body: 'alpha', language: 'TypeScript' });
    const second = await vault.createNote({ title: 'Second tab', body: 'beta', language: 'Markdown' });
    const unknownId = crypto.randomUUID();
    await sessions.save(vault.sanitizeSession({
      openNoteIds: [first.noteId, second.noteId, unknownId],
      activeNoteId: second.noteId,
      cursors: {
        [first.noteId]: { line: 1, column: 2 },
        [second.noteId]: { line: 3, column: 4 },
        [unknownId]: { line: 9, column: 9 },
      },
      cleanShutdown: false,
    }));

    const encryptedSession = await readFile(join(directory, 'session.snp'), 'utf8');
    expect(encryptedSession).not.toContain('openNoteIds');
    expect(encryptedSession).not.toContain('cleanShutdown');
    expect(encryptedSession).not.toContain(first.noteId);

    vault.lock();
    await vault.unlock(password);
    const restored = vault.sanitizeSession((await sessions.load())!);
    expect(restored.openNoteIds).toEqual([first.noteId, second.noteId]);
    expect(restored.activeNoteId).toBe(second.noteId);
    expect(restored.cursors).toEqual({
      [first.noteId]: { line: 1, column: 2 },
      [second.noteId]: { line: 3, column: 4 },
    });
    expect(restored.cleanShutdown).toBe(false);

    await sessions.save({ ...restored, cleanShutdown: true });
    expect((await sessions.load())?.cleanShutdown).toBe(true);
  });

  it('keeps recent-note history encrypted and preserves language, EOL and cursor on save', async () => {
    const note = await vault.createNote({ title: 'Recent secret title', body: 'one', language: 'PHP' });
    await vault.saveNote({
      noteId: note.noteId,
      title: note.title,
      body: 'one\r\ntwo',
      language: 'Python',
      lineEnding: 'CRLF',
      cursor: { line: 2, column: 1 },
    });
    await vault.openNote(note.noteId);

    expect(vault.listRecentNotes()[0]?.noteId).toBe(note.noteId);
    const reopened = await vault.openNote(note.noteId);
    expect(reopened.language).toBe('Python');
    expect(reopened.lineEnding).toBe('CRLF');
    expect(reopened.cursor).toEqual({ line: 2, column: 1 });
    expect(await readFile(join(directory, 'vault.snp'), 'utf8')).not.toContain('Recent secret title');
  });

  it('searches decrypted notes in memory without creating an index or additional files', async () => {
    await vault.createNote({ title: 'Alpha', body: 'Secret one\nnothing here\nSECRET three', language: 'Plain Text' });
    await vault.createNote({ title: 'Beta', body: 'token-123 and token-456', language: 'Plain Text' });
    const filesBefore = await readdir(directory);

    const plainResults = await search.search({ query: 'secret', caseSensitive: false, useRegex: false });
    expect(plainResults).toHaveLength(2);
    expect(plainResults.map((result) => result.line)).toEqual([1, 3]);

    const regexResults = await search.search({ query: 'token-\\d+', caseSensitive: true, useRegex: true });
    expect(regexResults.map((result) => result.matchLength)).toEqual([9, 9]);
    expect(await readdir(directory)).toEqual(filesBefore);
    expect(filesBefore.some((name) => name.toLowerCase().includes('index'))).toBe(false);
  });

  it('reads a legacy vault index without recent-note metadata', async () => {
    const note = await vault.createNote({ title: 'Legacy compatible', body: 'content' });
    const vaultPath = join(directory, 'vault.snp');
    const file = await VaultFile.read(vaultPath);
    const payload = keyManager.open<Record<string, unknown>>(file, 'vault:index');
    delete payload.recentNoteIds;
    await writer.writeAtomic(vaultPath, VaultFile.serialize(keyManager.seal(payload, 'vault:index')));

    vault.lock();
    await vault.unlock(password);
    expect(vault.listRecentNotes()).toEqual([]);
    expect((await vault.openNote(note.noteId)).body).toBe('content');
  });

  it('maps imported file extensions to editor languages', () => {
    expect(languageForFileName('example.ts')).toBe('TypeScript');
    expect(languageForFileName('script.PS1')).toBe('PowerShell');
    expect(languageForFileName('unknown.custom')).toBe('Plain Text');
  });
});
