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

import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CryptoService } from '../src/main/vault/CryptoService';
import { KeyManager } from '../src/main/vault/KeyManager';
import { VaultService } from '../src/main/vault/VaultService';

const password = 'a long test password';
const testKdf = { memKiB: 8_192, iterations: 1, lanes: 1 };

describe('VaultService', () => {
  let directory: string;
  let vault: VaultService;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'securednotepad-vault-'));
    vault = new VaultService(directory, new KeyManager(new CryptoService(testKdf)));
    await vault.initialize(password);
  });

  afterEach(async () => {
    vault.lock();
    await rm(directory, { recursive: true, force: true });
  });

  it('keeps every change when saves, new notes and recent files happen at the same time', async () => {
    const first = await vault.createNote({ title: 'First', body: 'one' });
    const second = await vault.createNote({ title: 'Second', body: 'two' });
    const third = await vault.createNote({ title: 'Third', body: 'three' });

    await Promise.all([
      vault.saveNote({ noteId: first.noteId, title: 'Meeting notes', body: 'one changed' }),
      vault.saveNote({ noteId: second.noteId, title: 'Server accounts', body: 'two changed' }),
      vault.createNote({ title: 'New while saving', body: 'four' }),
      vault.saveNote({ noteId: third.noteId, title: 'Shopping list', body: 'three changed' }),
      vault.addRecentFile('C:\\Files\\deploy.ps1', third.noteId),
      vault.openNote(second.noteId),
      vault.createNote({ title: 'Another new note', body: 'five' }),
    ]);

    const expected = ['Another new note', 'Meeting notes', 'New while saving', 'Server accounts', 'Shopping list'];
    expect(vault.listNotes().map((note) => note.title).sort()).toEqual(expected);
    expect(vault.listRecentFiles().map((entry) => entry.path)).toEqual(['C:\\Files\\deploy.ps1']);

    // The index on disk holds the same changes.
    vault.lock();
    await vault.unlock(password);
    expect(vault.listNotes().map((note) => note.title).sort()).toEqual(expected);
    expect(vault.listRecentFiles()).toHaveLength(1);
    expect((await vault.openNote(third.noteId)).body).toBe('three changed');
  });

  it('runs the next change after one that failed', async () => {
    await expect(vault.saveNote({ noteId: '00000000-0000-4000-8000-000000000000', title: 'Missing', body: '' })).rejects.toThrow();
    const created = await vault.createNote({ title: 'After a failure', body: 'ok' });
    expect(vault.listNotes().map((note) => note.noteId)).toContain(created.noteId);
  });

  it('creates, saves, locks, unlocks and reopens an encrypted note', async () => {
    const created = await vault.createNote({ title: 'Private design', body: 'Initial secret' });
    await vault.saveNote({ noteId: created.noteId, title: 'Private design v2', body: 'Updated secret' });

    expect(vault.listNotes()[0]?.title).toBe('Private design v2');
    vault.lock();
    expect(vault.unlocked).toBe(false);
    expect(() => vault.listNotes()).toThrow(/locked/i);
    expect(() => vault.listNotes()).toThrow(/locked/i);

    await vault.unlock(password);
    const reopened = await vault.openNote(created.noteId);
    expect(reopened.title).toBe('Private design v2');
    expect(reopened.body).toBe('Updated secret');
    expect(reopened.noteId).toBe(created.noteId);
  });

  it('fails closed when note ciphertext is modified on disk', async () => {
    const note = await vault.createNote({ title: 'Integrity check', body: 'Authenticated content' });
    const notePath = join(directory, `${note.noteId}.snp`);
    const file = JSON.parse(await readFile(notePath, 'utf8')) as { payload: string };
    file.payload = `${file.payload[0] === 'A' ? 'B' : 'A'}${file.payload.slice(1)}`;
    await writeFile(notePath, JSON.stringify(file), 'utf8');

    await expect(vault.openNote(note.noteId)).rejects.toThrow(/authentication failed/i);
  });

  it('keeps three encrypted backups and leaks no note text or metadata to disk', async () => {
    const secrets = [
      'FIRST-TOP-SECRET-97f158b1',
      'SECOND-TOP-SECRET-029aa827',
      'THIRD-TOP-SECRET-cb2e512e',
      'FOURTH-TOP-SECRET-b9c50f20',
      'FIFTH-TOP-SECRET-3ad78612',
    ];
    const note = await vault.createNote({ title: 'Sensitive title 770a9b', body: secrets[0] });
    for (const secret of secrets.slice(1)) {
      await vault.saveNote({ noteId: note.noteId, title: note.title, body: secret });
    }

    const names = await readdir(directory);
    expect(names.filter((name) => name.endsWith('.bak')).length).toBe(6);
    expect(names).toContain(`${note.noteId}.snp.1.bak`);
    expect(names).toContain(`${note.noteId}.snp.2.bak`);
    expect(names).toContain(`${note.noteId}.snp.3.bak`);
    expect(names).not.toContain(`${note.noteId}.snp.4.bak`);

    for (const name of names) {
      const contents = await readFile(join(directory, name), 'utf8');
      for (const secret of secrets) {
        expect(contents).not.toContain(secret);
      }
      expect(contents).not.toContain('Sensitive title 770a9b');
      expect(names.some((entry) => entry.includes('Sensitive title'))).toBe(false);
    }
  });
});
