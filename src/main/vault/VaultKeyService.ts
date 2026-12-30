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
import { mkdir, open, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PIN_FILE_NAME, RECOVERY_FILE_NAME, VAULT_FILE_NAME } from '../../shared/constants';
import { recoveryFileSchema } from '../../shared/vault-schema';
import type { RecoveryFile, RecoveryInfo } from '../../shared/vault-schema';
import type { AtomicFileWriter } from './AtomicFileWriter';
import type { CryptoService } from './CryptoService';
import { KeyManager } from './KeyManager';
import { RECOVERY_SECRET_BYTES, formatRecoveryCode, parseRecoveryCode } from './RecoveryCode';
import { VaultFile } from './VaultFile';
import type { VaultService } from './VaultService';

// Files encrypted with the vault key besides the index and the notes, with the context each was sealed under.
// A new encrypted file type must be added here, or a password change refuses to run (see unknownFiles).
const SIDE_FILES: ReadonlyArray<{ name: string; context: string }> = [
  { name: 'session.snp', context: 'session:index' },
  { name: 'security-settings.snp', context: 'security:settings' },
  { name: 'export-audit.snp', context: 'export:audit' },
  { name: PIN_FILE_NAME, context: 'security:pin' },
];
const NOTE_FILE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.snp$/i;
// Backups and half-written temporary files of the old key are not carried over: they are deleted with it.
const DISPOSABLE_FILE = /(\.\d+\.bak|\.tmp)$/i;
const COMPLETE_MARKER = 'key-change.complete';
const RENAME_ATTEMPTS = 20;

export class WrongPasswordError extends Error {
  public constructor() {
    super('The master password is not correct.');
  }
}

export type RecoveryChange = 'keep' | 'remove' | 'replace';

export interface KeyChangeResult {
  recoveryKey?: string;
  recoveryCreatedAt?: string;
}

function stagingPath(vaultDirectory: string): string {
  return `${vaultDirectory}.key-change`;
}

function previousPath(vaultDirectory: string): string {
  return `${vaultDirectory}.previous`;
}

async function renameWithRetry(from: string, to: string): Promise<void> {
  // Windows refuses to rename a folder while another program (often a virus scanner) has a file in it open.
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= RENAME_ATTEMPTS || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

async function writeNew(filePath: string, contents: string): Promise<void> {
  const handle = await open(filePath, 'wx', 0o600);
  try {
    await writeFile(handle, contents);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

// Run at startup, before the vault is opened: finish or undo a key change that was interrupted
// (power loss, crash). The old vault is kept whenever it is still whole, because the change was never
// reported as done; the old password then still works and the change can simply be made again.
export async function recoverInterruptedKeyChange(vaultDirectory: string): Promise<void> {
  const staging = stagingPath(vaultDirectory);
  const previous = previousPath(vaultDirectory);
  const vaultExists = existsSync(join(vaultDirectory, VAULT_FILE_NAME));

  if (!vaultExists && existsSync(join(previous, VAULT_FILE_NAME))) {
    await rm(vaultDirectory, { recursive: true, force: true });
    await renameWithRetry(previous, vaultDirectory);
  } else if (!vaultExists && existsSync(join(staging, COMPLETE_MARKER))) {
    await rm(vaultDirectory, { recursive: true, force: true });
    await rm(join(staging, COMPLETE_MARKER), { force: true });
    await renameWithRetry(staging, vaultDirectory);
  }
  await rm(staging, { recursive: true, force: true });
  await rm(previous, { recursive: true, force: true });
}

export class VaultKeyService {
  public constructor(
    private readonly vault: VaultService,
    private readonly keyManager: KeyManager,
    private readonly crypto: CryptoService,
    private readonly writer: AtomicFileWriter,
  ) {}

  public get recoveryAvailable(): boolean {
    return existsSync(this.recoveryPath);
  }

  // Check a master password against the vault file without changing what is unlocked.
  public async verifyPassword(password: string): Promise<void> {
    const context = await this.crypto.unlockKeyContext(password, await this.vault.readVaultHeader())
      .catch(() => { throw new WrongPasswordError(); });
    this.crypto.zeroize(context);
  }

  public async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    this.vault.assertNewPassword(newPassword);
    await this.verifyPassword(currentPassword);
    await this.reencrypt(newPassword, 'keep');
  }

  // A first recovery key only needs the vault key sealed to it. Replacing one re-encrypts the whole vault
  // with a new vault key, so the old recovery key (and any copy of the old recovery file) stops working.
  public async createRecoveryKey(password: string): Promise<KeyChangeResult> {
    await this.verifyPassword(password);
    if (this.vault.recovery) {
      return this.reencrypt(password, 'replace');
    }
    const secret = await this.crypto.randomBytes(RECOVERY_SECRET_BYTES);
    try {
      const pair = await this.crypto.recoveryKeyPair(secret);
      pair.privateKey.fill(0);
      const createdAt = new Date().toISOString();
      await this.writer.writeAtomic(this.recoveryPath, this.serializeRecovery({
        format: 'snp1-recovery',
        sealedDek: (await this.keyManager.sealDekTo(pair.publicKey)).toString('base64'),
        createdAt,
      }), 0);
      try {
        await this.vault.setRecovery({ publicKey: pair.publicKey.toString('base64'), createdAt });
      } catch (error) {
        await rm(this.recoveryPath, { force: true }).catch(() => undefined);
        throw error;
      }
      return { recoveryKey: formatRecoveryCode(secret), recoveryCreatedAt: createdAt };
    } finally {
      secret.fill(0);
    }
  }

  public async removeRecoveryKey(password: string): Promise<void> {
    await this.verifyPassword(password);
    if (!this.vault.recovery) {
      throw new Error('This vault has no recovery key.');
    }
    await this.reencrypt(password, 'remove');
  }

  // Locked vault, forgotten password: open the vault key with the recovery key, prove it against the index,
  // then re-encrypt everything under the new password. The same recovery key keeps working afterwards.
  public async resetWithRecoveryKey(recoveryKey: string, newPassword: string): Promise<void> {
    this.vault.assertNewPassword(newPassword);
    const secret = parseRecoveryCode(recoveryKey);
    if (!this.recoveryAvailable) {
      secret.fill(0);
      throw new Error('This vault has no recovery key.');
    }
    const pair = await this.crypto.recoveryKeyPair(secret).finally(() => secret.fill(0));
    let dek: Buffer | undefined;
    try {
      const file = recoveryFileSchema.parse(JSON.parse(await readFile(this.recoveryPath, 'utf8')));
      dek = await this.crypto.openSealedDek(Buffer.from(file.sealedDek, 'base64'), pair)
        .catch(() => { throw new Error('That recovery key does not open this vault.'); });
      await this.vault.unlockWithKey(dek);
      if (this.vault.recovery?.publicKey !== pair.publicKey.toString('base64')) {
        throw new Error('That recovery key does not open this vault.');
      }
      await this.reencrypt(newPassword, 'keep');
    } catch (error) {
      this.vault.lock();
      throw error;
    } finally {
      pair.privateKey.fill(0);
      dek?.fill(0);
    }
  }

  // Write the whole vault again under a new vault key into a separate folder, then swap the folders.
  // Each file is decrypted with the current key, so a damaged note stops the change before anything moves.
  private async reencrypt(password: string, recoveryChange: RecoveryChange): Promise<KeyChangeResult> {
    // Saves wait while the vault is copied and swapped, so none is written into the old folder.
    return this.vault.exclusive(() => this.reencryptNow(password, recoveryChange));
  }

  private async reencryptNow(password: string, recoveryChange: RecoveryChange): Promise<KeyChangeResult> {
    const directory = this.vault.directory;
    const staging = stagingPath(directory);
    const previous = previousPath(directory);
    const index = this.vault.indexSnapshot();
    const newKeys = new KeyManager(this.crypto);
    const result: KeyChangeResult = {};
    let secret: Buffer | undefined;

    await this.assertNoUnknownFiles();
    await rm(staging, { recursive: true, force: true });
    await rm(previous, { recursive: true, force: true });
    await mkdir(staging, { recursive: true });

    try {
      newKeys.adopt(await this.crypto.createKeyContext(password));

      let recovery: RecoveryInfo | undefined = recoveryChange === 'keep' ? index.recovery : undefined;
      if (recoveryChange === 'replace') {
        secret = await this.crypto.randomBytes(RECOVERY_SECRET_BYTES);
        const pair = await this.crypto.recoveryKeyPair(secret);
        pair.privateKey.fill(0);
        recovery = { publicKey: pair.publicKey.toString('base64'), createdAt: new Date().toISOString() };
        result.recoveryKey = formatRecoveryCode(secret);
        result.recoveryCreatedAt = recovery.createdAt;
      }
      if (recovery) {
        const sealed = await newKeys.sealDekTo(Buffer.from(recovery.publicKey, 'base64'));
        await writeNew(join(staging, RECOVERY_FILE_NAME), this.serializeRecovery({
          format: 'snp1-recovery',
          sealedDek: sealed.toString('base64'),
          createdAt: recovery.createdAt,
        }));
      }

      for (const entry of await readdir(directory)) {
        const noteMatch = NOTE_FILE.exec(entry);
        if (!noteMatch) {
          continue;
        }
        const noteId = noteMatch[1]!.toLowerCase();
        const indexed = index.notes.some((note) => note.noteId === noteId);
        let payload: unknown;
        try {
          payload = this.keyManager.open<unknown>(await VaultFile.read(join(directory, entry)), `note:${noteId}`);
        } catch (error) {
          if (indexed) {
            throw new Error(`A note could not be read, so the key was not changed (${(error as Error).message})`);
          }
          continue; // an unlisted file that is already unreadable has nothing to keep
        }
        await writeNew(join(staging, entry), VaultFile.serialize(newKeys.seal(payload, `note:${noteId}`)));
      }
      for (const side of SIDE_FILES) {
        const source = join(directory, side.name);
        if (existsSync(source)) {
          const payload = this.keyManager.open<unknown>(await VaultFile.read(source), side.context);
          await writeNew(join(staging, side.name), VaultFile.serialize(newKeys.seal(payload, side.context)));
        }
      }
      const { recovery: _old, ...rest } = index;
      const newIndex = recovery ? { ...rest, recovery } : rest;
      await writeNew(join(staging, VAULT_FILE_NAME), VaultFile.serialize(newKeys.seal(newIndex, 'vault:index')));
      await writeNew(join(staging, COMPLETE_MARKER), new Date().toISOString());

      await renameWithRetry(directory, previous);
      try {
        await rm(join(staging, COMPLETE_MARKER), { force: true });
        await renameWithRetry(staging, directory);
      } catch (error) {
        await renameWithRetry(previous, directory).catch(() => undefined);
        throw error;
      }
    } catch (error) {
      newKeys.lock();
      secret?.fill(0);
      await rm(staging, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }

    secret?.fill(0);
    this.keyManager.takeFrom(newKeys);
    await this.vault.reloadIndex();
    // The old folder held the old vault key's files; delete it now (a leftover is removed at next start).
    await rm(previous, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch(() => undefined);
    return result;
  }

  // Refuse to change the key when the vault folder holds an encrypted file this version does not know:
  // carrying it over is impossible and leaving it behind would lose it.
  private async assertNoUnknownFiles(): Promise<void> {
    const known = new Set([VAULT_FILE_NAME, RECOVERY_FILE_NAME, ...SIDE_FILES.map((file) => file.name)]);
    for (const entry of await readdir(this.vault.directory)) {
      if (known.has(entry) || NOTE_FILE.test(entry) || DISPOSABLE_FILE.test(entry)) {
        continue;
      }
      throw new Error(`The vault folder contains a file this version does not know (${entry}), so the key was not changed.`);
    }
  }

  private serializeRecovery(file: RecoveryFile): string {
    return `${JSON.stringify(recoveryFileSchema.parse(file), null, 2)}\n`;
  }

  private get recoveryPath(): string {
    return join(this.vault.directory, RECOVERY_FILE_NAME);
  }
}
