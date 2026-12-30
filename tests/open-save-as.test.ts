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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ dialog: {}, app: {} }));

const { AtomicFileWriter } = await import('../src/main/vault/AtomicFileWriter');
const { CryptoService } = await import('../src/main/vault/CryptoService');
const { ExportAuditService } = await import('../src/main/vault/ExportAuditService');
const { ExportService, isInside } = await import('../src/main/vault/ExportService');
const { ImportService } = await import('../src/main/vault/ImportService');
const { KeyManager } = await import('../src/main/vault/KeyManager');
const { SecuritySettingsService } = await import('../src/main/vault/SecuritySettingsService');
const { VaultService } = await import('../src/main/vault/VaultService');
const { VaultFile } = await import('../src/main/vault/VaultFile');
const { DEFAULT_SECURITY_SETTINGS } = await import('../src/shared/constants');

const password = 'open and save-as password';
const testKdf = { memKiB: 8_192, iterations: 1, lanes: 1 };

describe('Open files and Save As (unencrypted copy)', () => {
  let directory: string;
  let vaultDirectory: string;
  let outside: string;
  let vault: InstanceType<typeof VaultService>;
  let settings: InstanceType<typeof SecuritySettingsService>;
  let audit: InstanceType<typeof ExportAuditService>;
  let importer: InstanceType<typeof ImportService>;
  let keyManager: InstanceType<typeof KeyManager>;
  let writer: InstanceType<typeof AtomicFileWriter>;
  let confirmAnswers: boolean[];
  let chosenFile: string | null;

  function exporter() {
    return new ExportService(vaultDirectory, vault, settings, audit, () => outside, {
      confirm: async () => confirmAnswers.shift() ?? false,
      chooseFile: async () => chosenFile,
    });
  }

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'securednotepad-open-save-'));
    vaultDirectory = join(directory, 'vault');
    outside = join(directory, 'documents');
    keyManager = new KeyManager(new CryptoService(testKdf));
    writer = new AtomicFileWriter();
    vault = new VaultService(vaultDirectory, keyManager, writer);
    settings = new SecuritySettingsService(vaultDirectory, keyManager, writer);
    audit = new ExportAuditService(vaultDirectory, keyManager, writer);
    importer = new ImportService(vault);
    await vault.initialize(password);
    confirmAnswers = [];
    chosenFile = null;
  });

  afterEach(async () => {
    vault.lock();
    await rm(directory, { recursive: true, force: true });
  });

  it('opens files of other types and encodings into encrypted notes', async () => {
    const ansi = join(directory, 'menu.ps1');
    await writeFile(ansi, Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0d, 0x0a, 0x24, 0x78]));
    const note = await importer.importFile(ansi);
    expect(note).toMatchObject({ title: 'menu.ps1', language: 'PowerShell', encoding: 'ANSI', lineEnding: 'CRLF', body: 'café\r\n$x' });

    const utf16 = join(directory, 'data.json');
    await writeFile(utf16, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('{"a":"ñ"}\n', 'utf16le')]));
    expect(await importer.importFile(utf16)).toMatchObject({ language: 'JSON', encoding: 'UTF-16LE-BOM', lineEnding: 'LF', body: '{"a":"ñ"}\n' });

    const binary = join(directory, 'image.png');
    await writeFile(binary, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]));
    await expect(importer.importFile(binary)).rejects.toThrow(/binary/);

    for (const name of await readdir(vaultDirectory)) {
      expect(await readFile(join(vaultDirectory, name), 'utf8')).not.toContain('café');
    }
  });

  it('defaults new vaults to Normal, keeps old settings without the field Strict, and Strict blocks Save As', async () => {
    expect((await settings.load()).exportPolicy).toBe('normal');
    // A settings file written before the export policy existed.
    const { exportPolicy: _omitted, ...oldSettings } = DEFAULT_SECURITY_SETTINGS;
    await writer.writeAtomic(
      join(vaultDirectory, 'security-settings.snp'),
      VaultFile.serialize(keyManager.seal({ ...oldSettings, idleTimeoutSeconds: 300 }, 'security:settings')),
    );
    expect(await settings.load()).toMatchObject({ idleTimeoutSeconds: 300, exportPolicy: 'strict' });

    const note = await vault.createNote({ title: 'Secret', body: 'top secret' });
    chosenFile = join(outside, 'secret.txt');
    confirmAnswers = [true];
    await expect(exporter().exportPlaintext(null, { noteId: note.noteId, encoding: 'UTF-8', lineEnding: 'LF' }))
      .rejects.toThrow(/turned off/);
    expect(await audit.list()).toEqual([]);
  });

  it('writes the chosen encoding and line ending only after confirmation, and logs it encrypted', async () => {
    await settings.save({ ...DEFAULT_SECURITY_SETTINGS, exportPolicy: 'normal' });
    const note = await vault.createNote({ title: 'Report: Q4?', body: 'línea 1\nlínea 2', language: 'Markdown' });
    const { mkdir } = await import('node:fs/promises');
    await mkdir(outside, { recursive: true });

    confirmAnswers = [false];
    chosenFile = join(outside, 'report.md');
    expect(await exporter().exportPlaintext(null, { noteId: note.noteId, encoding: 'UTF-8', lineEnding: 'CRLF' })).toBeNull();
    await expect(readFile(chosenFile)).rejects.toThrow();

    confirmAnswers = [true];
    const result = await exporter().exportPlaintext(null, { noteId: note.noteId, encoding: 'UTF-16LE-BOM', lineEnding: 'CRLF' });
    expect(result).toMatchObject({ fileName: 'report.md', unrepresentable: 0 });
    const written = await readFile(chosenFile);
    expect([...written.subarray(0, 2)]).toEqual([0xff, 0xfe]);
    expect(written.subarray(2).toString('utf16le')).toBe('línea 1\r\nlínea 2');

    const entries = await audit.list();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ noteId: note.noteId, fileType: 'md', encoding: 'UTF-16LE-BOM', bytes: written.length });
    const auditFile = await readFile(join(vaultDirectory, 'export-audit.snp'), 'utf8');
    expect(auditFile).not.toContain('report');
    expect(auditFile).not.toContain(note.noteId);
  });

  it('warns before losing characters and refuses to write into the vault folder', async () => {
    await settings.save({ ...DEFAULT_SECURITY_SETTINGS, exportPolicy: 'normal' });
    const note = await vault.createNote({ title: 'Kanji', body: 'a日b' });
    const { mkdir } = await import('node:fs/promises');
    await mkdir(outside, { recursive: true });

    chosenFile = join(outside, 'kanji.txt');
    confirmAnswers = [true, false];
    expect(await exporter().exportPlaintext(null, { noteId: note.noteId, encoding: 'ANSI', lineEnding: 'LF' })).toBeNull();

    confirmAnswers = [true, true];
    expect(await exporter().exportPlaintext(null, { noteId: note.noteId, encoding: 'ANSI', lineEnding: 'LF' }))
      .toMatchObject({ unrepresentable: 1 });
    expect((await readFile(chosenFile)).toString('latin1')).toBe('a?b');

    chosenFile = join(vaultDirectory, 'leak.txt');
    confirmAnswers = [true];
    await expect(exporter().exportPlaintext(null, { noteId: note.noteId, encoding: 'UTF-8', lineEnding: 'LF' }))
      .rejects.toThrow(/inside the vault/);
    expect(isInside(vaultDirectory, join(vaultDirectory, 'sub', 'x.txt'))).toBe(true);
    expect(isInside(vaultDirectory, join(directory, 'vault-other', 'x.txt'))).toBe(false);
  });
  it('saves an opened file back to the same file, unencrypted, warning only the first time', async () => {
    const { mkdir } = await import('node:fs/promises');
    await mkdir(outside, { recursive: true });
    const original = join(outside, 'deploy.ps1');
    await writeFile(original, Buffer.from('Write-Host "caf\xe9"\r\n', 'latin1'));
    const note = await importer.importFile(original);
    expect(note).toMatchObject({ plainFileName: 'deploy.ps1', encoding: 'ANSI', lineEnding: 'CRLF' });
    // The path is kept only inside the encrypted note.
    for (const name of await readdir(vaultDirectory)) {
      expect(await readFile(join(vaultDirectory, name), 'utf8')).not.toContain('deploy.ps1');
    }

    // Edits are saved to the vault (encrypted) and keep the link.
    await vault.saveNote({ noteId: note.noteId, title: note.title, body: 'Write-Host "caf\u00e9 2"\r\n' });
    expect((await vault.openNote(note.noteId)).plainFileName).toBe('deploy.ps1');

    const input = { noteId: note.noteId, encoding: 'ANSI' as const, lineEnding: 'CRLF' as const };
    confirmAnswers = [false];
    expect(await exporter().savePlainFile(null, input)).toBeNull();
    expect((await readFile(original)).toString('latin1')).toBe('Write-Host "caf\xe9"\r\n');

    confirmAnswers = [true];
    expect(await exporter().savePlainFile(null, input)).toMatchObject({ fileName: 'deploy.ps1', unrepresentable: 0 });
    expect((await readFile(original)).toString('latin1')).toBe('Write-Host "caf\xe9 2"\r\n');

    // No second warning for this file: with no answers queued, a prompt would cancel the save.
    await vault.saveNote({ noteId: note.noteId, title: note.title, body: 'Write-Host 3\r\n' });
    confirmAnswers = [];
    expect(await exporter().savePlainFile(null, input)).toMatchObject({ fileName: 'deploy.ps1' });
    expect((await readFile(original)).toString('latin1')).toBe('Write-Host 3\r\n');
    expect(await audit.list()).toHaveLength(2);
  });

  it('links a note to the file chosen in Save As, so Save writes there without asking again', async () => {
    const { mkdir } = await import('node:fs/promises');
    await mkdir(outside, { recursive: true });
    const note = await vault.createNote({ title: 'page.html', body: '<p>1</p>', language: 'HTML' });
    expect(note.plainFileName).toBeNull();
    await expect(exporter().savePlainFile(null, { noteId: note.noteId, encoding: 'UTF-8', lineEnding: 'LF' }))
      .rejects.toThrow(/not linked/);

    chosenFile = join(outside, 'page.html');
    confirmAnswers = [true];
    expect(await exporter().exportPlaintext(null, { noteId: note.noteId, encoding: 'UTF-8', lineEnding: 'LF' }))
      .toMatchObject({ fileName: 'page.html' });
    expect((await vault.openNote(note.noteId)).plainFileName).toBe('page.html');

    await vault.saveNote({ noteId: note.noteId, title: 'page.html', body: '<p>2</p>' });
    confirmAnswers = [];
    expect(await exporter().savePlainFile(null, { noteId: note.noteId, encoding: 'UTF-8', lineEnding: 'LF' }))
      .toMatchObject({ fileName: 'page.html' });
    expect(await readFile(chosenFile, 'utf8')).toBe('<p>2</p>');
  });

  it('Strict blocks saving opened files back unencrypted', async () => {
    await settings.save({ ...DEFAULT_SECURITY_SETTINGS, exportPolicy: 'strict' });
    const original = join(directory, 'notes.md');
    await writeFile(original, '# one\n');
    const note = await importer.importFile(original);
    confirmAnswers = [true];
    await expect(exporter().savePlainFile(null, { noteId: note.noteId, encoding: 'UTF-8', lineEnding: 'LF' }))
      .rejects.toThrow(/Strict/);
    expect(await readFile(original, 'utf8')).toBe('# one\n');
  });
  it('keeps the last 10 opened files in Recent Files, newest first, each path once, encrypted', async () => {
    const { mkdir } = await import('node:fs/promises');
    await mkdir(outside, { recursive: true });
    const paths: string[] = [];
    for (let index = 1; index <= 12; index += 1) {
      const path = join(outside, `file${index}.txt`);
      await writeFile(path, `text ${index}\n`);
      paths.push(path);
      await importer.importFile(path);
    }
    expect(vault.listRecentFiles().map((entry) => entry.path)).toEqual(paths.slice(2).reverse());

    // Opening file5 again moves it to the top without a second entry.
    await importer.importFile(paths[4]!);
    const recent = vault.listRecentFiles().map((entry) => entry.path);
    expect(recent[0]).toBe(paths[4]);
    expect(recent).toHaveLength(10);
    expect(new Set(recent).size).toBe(10);

    // Save As adds its file too.
    const note = await vault.createNote({ title: 'saved.md', body: '# x' });
    chosenFile = join(outside, 'saved.md');
    confirmAnswers = [true];
    await exporter().exportPlaintext(null, { noteId: note.noteId, encoding: 'UTF-8', lineEnding: 'LF' });
    expect(vault.listRecentFiles()[0]).toEqual({ path: chosenFile, noteId: note.noteId });

    for (const name of await readdir(vaultDirectory)) {
      expect(await readFile(join(vaultDirectory, name), 'utf8')).not.toContain('file12');
    }
    vault.lock();
    await vault.unlock(password);
    expect(vault.listRecentFiles()[0]!.path).toBe(chosenFile);

    await vault.clearRecentFiles();
    expect(vault.listRecentFiles()).toEqual([]);
  });

  it('reopens a recent file into its own note, asking when the file and the encrypted copy differ', async () => {
    const { mkdir } = await import('node:fs/promises');
    await mkdir(outside, { recursive: true });
    const answers: number[] = [];
    const recentImporter = new ImportService(vault, async () => answers.shift() ?? 0);
    const path = join(outside, 'notes.md');
    await writeFile(path, '# one\n');
    const note = await recentImporter.importFile(path);
    const count = vault.listNotes().length;

    // Open in a tab: only brought forward.
    expect(await recentImporter.openRecentFile(null, 0, [note.noteId])).toEqual({ notes: [], errors: [], activateNoteId: note.noteId });

    // Not open, unchanged: same note, no question, no new note.
    const same = await recentImporter.openRecentFile(null, 0, []);
    expect(same.notes.map((item) => item.noteId)).toEqual([note.noteId]);
    expect(vault.listNotes()).toHaveLength(count);

    // Changed on disk: Cancel, then keep the encrypted copy, then take the file.
    await writeFile(path, '# two\n');
    answers.push(0);
    expect((await recentImporter.openRecentFile(null, 0, [])).notes).toEqual([]);
    answers.push(1);
    expect((await recentImporter.openRecentFile(null, 0, [])).notes[0]!.body).toBe('# one\n');
    answers.push(2);
    expect((await recentImporter.openRecentFile(null, 0, [])).notes[0]!).toMatchObject({ noteId: note.noteId, body: '# two\n', plainFileName: 'notes.md' });
    expect(vault.listNotes()).toHaveLength(count);

    // File deleted: the encrypted copy still opens.
    await rm(path);
    const gone = await recentImporter.openRecentFile(null, 0, []);
    expect(gone.notes[0]!.noteId).toBe(note.noteId);
    expect(gone.errors[0]).toMatch(/could not be read/);

    expect((await recentImporter.openRecentFile(null, 5, [])).errors[0]).toMatch(/no longer exists/);
  });
});
