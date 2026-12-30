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

import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OperationGate } from '../src/main/security/OperationGate';
import { PinLockService } from '../src/main/security/PinLockService';
import { AtomicFileWriter } from '../src/main/vault/AtomicFileWriter';
import { CryptoService } from '../src/main/vault/CryptoService';
import { KeyManager } from '../src/main/vault/KeyManager';
import { formatRecoveryCode, parseRecoveryCode } from '../src/main/vault/RecoveryCode';
import { SecuritySettingsService } from '../src/main/vault/SecuritySettingsService';
import { SessionService } from '../src/main/vault/SessionService';
import { VaultFile } from '../src/main/vault/VaultFile';
import { VaultKeyService, WrongPasswordError, recoverInterruptedKeyChange } from '../src/main/vault/VaultKeyService';
import { VaultService } from '../src/main/vault/VaultService';
import { DEFAULT_SECURITY_SETTINGS } from '../src/shared/constants';

const password = 'first master password';
const newPassword = 'second master password';
const testKdf = { memKiB: 8_192, iterations: 1, lanes: 1 };

describe('recovery key text', () => {
  it('round-trips 25 bytes as 8 groups of 5 and forgives look-alike letters', () => {
    const secret = Buffer.from(Array.from({ length: 25 }, (_, index) => (index * 37 + 11) % 256));
    const code = formatRecoveryCode(secret);
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{5}-){7}[0-9A-HJKMNP-TV-Z]{5}$/);
    expect(parseRecoveryCode(code)).toEqual(secret);
    expect(parseRecoveryCode(code.toLowerCase().replace(/-/g, ' '))).toEqual(secret);
    const zeros = formatRecoveryCode(Buffer.alloc(25));
    expect(parseRecoveryCode(zeros.replace(/0/g, 'O'))).toEqual(Buffer.alloc(25));
    const ones = formatRecoveryCode(Buffer.alloc(25, 0x08));
    expect(parseRecoveryCode(ones.replace(/1/g, 'l'))).toEqual(Buffer.alloc(25, 0x08));
    expect(() => parseRecoveryCode('ABCDE-12345')).toThrow(/8 groups of 5/);
    expect(() => parseRecoveryCode(`${code.slice(0, -1)}U`)).toThrow(/not used/);
  });
});

describe('password change, recovery key and PIN', () => {
  let root: string;
  let directory: string;
  let crypto: CryptoService;
  let keyManager: KeyManager;
  let vault: VaultService;
  let keys: VaultKeyService;
  let pins: PinLockService;
  let settings: SecuritySettingsService;
  let sessions: SessionService;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'securednotepad-keys-'));
    directory = join(root, 'vault');
    crypto = new CryptoService(testKdf);
    keyManager = new KeyManager(crypto);
    const writer = new AtomicFileWriter();
    vault = new VaultService(directory, keyManager, writer);
    keys = new VaultKeyService(vault, keyManager, crypto, writer);
    pins = new PinLockService(directory, keyManager, crypto, writer);
    settings = new SecuritySettingsService(directory, keyManager, writer);
    sessions = new SessionService(directory, keyManager, writer);
    await vault.initialize(password);
  });

  afterEach(async () => {
    vault.lock();
    await rm(root, { recursive: true, force: true });
  });

  async function fillVault(): Promise<string> {
    const note = await vault.createNote({ title: 'Bank', body: 'account 12345' });
    await vault.saveNote({ noteId: note.noteId, title: 'Bank', body: 'account 12345 v2' });
    await settings.save({ ...DEFAULT_SECURITY_SETTINGS, idleTimeoutSeconds: 300 });
    await sessions.save({ openNoteIds: [note.noteId], activeNoteId: note.noteId, cursors: {}, cleanShutdown: true });
    return note.noteId;
  }

  it('changes the password, re-encrypts every file with a new vault key and keeps all data', async () => {
    const noteId = await fillVault();
    const oldNoteFile = await VaultFile.read(join(directory, `${noteId}.snp`));
    const oldKeys = new KeyManager(crypto);
    await oldKeys.unlock(password, oldNoteFile);

    await expect(keys.changePassword('wrong password', newPassword)).rejects.toBeInstanceOf(WrongPasswordError);
    await expect(keys.changePassword(password, 'short')).rejects.toThrow(/12 and 1024/);
    await keys.changePassword(password, newPassword);

    // Still unlocked and working without a restart.
    expect((await vault.openNote(noteId)).body).toBe('account 12345 v2');
    vault.lock();
    await expect(vault.unlock(password)).rejects.toThrow(/invalid master password/i);
    await vault.unlock(newPassword);
    expect((await vault.openNote(noteId)).body).toBe('account 12345 v2');
    expect((await settings.load()).idleTimeoutSeconds).toBe(300);
    expect((await sessions.load())?.activeNoteId).toBe(noteId);

    // A new vault key: the old key cannot read the new files, and old backups are gone.
    const newNoteFile = await VaultFile.read(join(directory, `${noteId}.snp`));
    expect(() => oldKeys.open(newNoteFile, `note:${noteId}`)).toThrow(/authentication failed/i);
    oldKeys.lock();
    const entries = await readdir(directory);
    expect(entries.filter((entry) => entry.endsWith('.bak'))).toEqual([]);
    expect(existsSync(`${directory}.key-change`)).toBe(false);
    expect(existsSync(`${directory}.previous`)).toBe(false);
  });

  it('resets a forgotten password with the recovery key, which keeps working afterwards', async () => {
    const noteId = await fillVault();
    const { recoveryKey } = await keys.createRecoveryKey(password);
    expect(recoveryKey).toBeTruthy();
    expect(keys.recoveryAvailable).toBe(true);
    const recoveryFile = await readFile(join(directory, 'recovery.snp'), 'utf8');
    expect(recoveryFile).not.toContain('account 12345');

    vault.lock();
    await expect(keys.resetWithRecoveryKey(recoveryKey!, 'short')).rejects.toThrow(/12 and 1024/);
    await expect(keys.resetWithRecoveryKey(formatRecoveryCode(Buffer.alloc(25, 7)), newPassword)).rejects.toThrow(/does not open/);
    expect(vault.unlocked).toBe(false);

    await keys.resetWithRecoveryKey(recoveryKey!, newPassword);
    expect(vault.unlocked).toBe(true);
    expect((await vault.openNote(noteId)).body).toBe('account 12345 v2');
    vault.lock();
    await expect(vault.unlock(password)).rejects.toThrow(/invalid master password/i);
    await vault.unlock(newPassword);

    // The same recovery key survives a normal password change too.
    await keys.changePassword(newPassword, 'third master password');
    vault.lock();
    await keys.resetWithRecoveryKey(recoveryKey!.toLowerCase(), 'fourth master password');
    expect((await vault.openNote(noteId)).body).toBe('account 12345 v2');
  });

  it('replacing or removing the recovery key makes the old one stop working', async () => {
    await fillVault();
    const first = (await keys.createRecoveryKey(password)).recoveryKey!;
    await expect(keys.createRecoveryKey('wrong password')).rejects.toBeInstanceOf(WrongPasswordError);
    const second = (await keys.createRecoveryKey(password)).recoveryKey!;
    expect(second).not.toBe(first);

    vault.lock();
    await expect(keys.resetWithRecoveryKey(first, newPassword)).rejects.toThrow(/does not open/);
    await keys.resetWithRecoveryKey(second, newPassword);

    await keys.removeRecoveryKey(newPassword);
    expect(keys.recoveryAvailable).toBe(false);
    expect(vault.recovery).toBeUndefined();
    vault.lock();
    await expect(keys.resetWithRecoveryKey(second, password)).rejects.toThrow(/no recovery key/);
    await vault.unlock(newPassword);
  });

  it('opens the vault with the PIN after a lock, only while tries are left', async () => {
    const noteId = await fillVault();
    await expect(pins.setPin('12')).rejects.toThrow(/between 4 and 64/);
    await pins.setPin('ab12');
    expect(pins.enabled).toBe(true);
    expect(await readFile(join(directory, 'pin.snp'), 'utf8')).not.toContain('ab12');

    await pins.prepareLock(true);
    vault.lock();
    expect(pins.available).toBe(true);
    await expect(pins.open('wrong')).rejects.toThrow(/4 tries left/);
    const dek = await pins.open('ab12');
    await vault.unlockWithKey(dek);
    dek.fill(0);
    expect((await vault.openNote(noteId)).body).toBe('account 12345 v2');
    expect(pins.available).toBe(false);

    // Five wrong PINs: only the master password works.
    await pins.prepareLock(true);
    vault.lock();
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await expect(pins.open(`bad${attempt}`)).rejects.toThrow(/left/);
    }
    await expect(pins.open('bad5')).rejects.toThrow(/master password/);
    expect(pins.available).toBe(false);
    await expect(pins.open('ab12')).rejects.toThrow(/cannot be used now/);

    // A lock that requires the master password leaves nothing for the PIN to open.
    await vault.unlock(password);
    await pins.load();
    await pins.prepareLock(false);
    vault.lock();
    expect(pins.available).toBe(false);
  });

  it('keeps the PIN through a password change, and a fresh app start needs the password', async () => {
    await fillVault();
    await pins.setPin('pin-1234');
    await keys.changePassword(password, newPassword);
    await pins.load();
    await pins.prepareLock(true);
    vault.lock();
    const dek = await pins.open('pin-1234');
    await vault.unlockWithKey(dek);
    dek.fill(0);

    const restarted = new PinLockService(directory, new KeyManager(crypto), crypto, new AtomicFileWriter());
    expect(restarted.available).toBe(false);
  });

  it('refuses a key change when the vault holds a file it does not know', async () => {
    await fillVault();
    await writeFile(join(directory, 'future-feature.snp'), '{}');
    await expect(keys.changePassword(password, newPassword)).rejects.toThrow(/does not know \(future-feature\.snp\)/);
    vault.lock();
    await vault.unlock(password);
  });

  it('recovers from a key change interrupted between the two folder swaps', async () => {
    const noteId = await fillVault();
    vault.lock();
    // Crash after "vault" was moved aside and before the new folder took its place: the old one comes back.
    await mkdir(`${directory}.key-change`);
    await writeFile(join(`${directory}.key-change`, 'key-change.complete'), 'x');
    await rename(directory, `${directory}.previous`);
    await recoverInterruptedKeyChange(directory);
    expect(existsSync(`${directory}.previous`)).toBe(false);
    expect(existsSync(`${directory}.key-change`)).toBe(false);
    await vault.unlock(password);
    expect((await vault.openNote(noteId)).body).toBe('account 12345 v2');
    vault.lock();

    // Only a complete new folder left: it is used.
    await cp(directory, `${directory}.key-change`, { recursive: true });
    await writeFile(join(`${directory}.key-change`, 'key-change.complete'), 'x');
    await rm(directory, { recursive: true });
    await recoverInterruptedKeyChange(directory);
    expect(existsSync(join(directory, 'key-change.complete'))).toBe(false);
    await vault.unlock(password);

    // An unfinished new folder next to a whole vault is thrown away.
    vault.lock();
    await mkdir(`${directory}.key-change`);
    await writeFile(join(`${directory}.key-change`, 'partial.snp'), 'x');
    await recoverInterruptedKeyChange(directory);
    expect(existsSync(`${directory}.key-change`)).toBe(false);
    await vault.unlock(password);
  });
});

describe('OperationGate', () => {
  it('runs a key change alone: it waits for running work and holds back new work', async () => {
    const gate = new OperationGate();
    const order: string[] = [];
    let finishShared!: () => void;
    const shared = gate.run(() => new Promise<void>((resolve) => { finishShared = () => { order.push('save done'); resolve(); }; }));
    const exclusive = gate.runExclusive(async () => {
      order.push('key change start');
      await new Promise((resolve) => setTimeout(resolve, 20));
      order.push('key change end');
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    finishShared();
    await shared;
    await new Promise((resolve) => setTimeout(resolve, 5));
    const later = gate.run(async () => { order.push('later save'); });
    await Promise.all([exclusive, later]);
    expect(order).toEqual(['save done', 'key change start', 'key change end', 'later save']);
  });
});

describe('lock shortcut', () => {
  it('reads Ctrl+L from a hardware key press and from a key sent by software without a code', async () => {
    const { acceleratorFromKey, shortcutFor } = await import('../src/shared/shortcuts');
    const base = { ctrlKey: true, altKey: false, shiftKey: false, metaKey: false };
    expect(acceleratorFromKey({ ...base, key: 'l', code: 'KeyL' })).toBe('Ctrl+L');
    expect(acceleratorFromKey({ ...base, key: 'l', code: '' })).toBe('Ctrl+L');
    expect(shortcutFor('Ctrl+L')).toEqual({ accelerator: 'Ctrl+L', action: 'lock', anywhere: true });
  });
});
