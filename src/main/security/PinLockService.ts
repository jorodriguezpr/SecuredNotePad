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
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { PIN_ATTEMPTS, PIN_FILE_NAME, PIN_MAX_LENGTH, PIN_MIN_LENGTH } from '../../shared/constants';
import { pinRecordSchema } from '../../shared/vault-schema';
import type { PinRecord } from '../../shared/vault-schema';
import type { AtomicFileWriter } from '../vault/AtomicFileWriter';
import type { CryptoService } from '../vault/CryptoService';
import type { KeyManager } from '../vault/KeyManager';
import { VaultFile } from '../vault/VaultFile';

const PIN_CONTEXT = 'security:pin';

// The PIN opens the vault again after the screen locks, as long as the app stays open, like a lock-screen PIN.
// How it works:
// - pin.snp (encrypted with the vault key) holds an Argon2id salt and the public key derived from the PIN.
// - At lock time the vault key is sealed to that public key in memory and then wiped; nothing new is written.
// - The right PIN re-derives the private key and opens the sealed copy. A wrong PIN uses up one of 5 tries;
//   after the last one, or when the app closes, the sealed copy is gone and only the master password works.
// So the PIN cannot be guessed from the files on disk: without the vault key, pin.snp cannot even be read.
export class PinLockService {
  private record: PinRecord | null = null;
  private sealedDek: Buffer | null = null;
  private attemptsLeft = 0;

  public constructor(
    private readonly vaultDirectory: string,
    private readonly keyManager: KeyManager,
    private readonly crypto: CryptoService,
    private readonly writer: AtomicFileWriter,
  ) {}

  public get enabled(): boolean {
    return this.record !== null;
  }

  // The PIN can open the vault right now.
  public get available(): boolean {
    return this.sealedDek !== null && this.attemptsLeft > 0;
  }

  public get remainingAttempts(): number {
    return this.available ? this.attemptsLeft : 0;
  }

  // After the master password (or recovery key) unlocked the vault: read the PIN settings.
  public async load(): Promise<void> {
    this.discardSealed();
    this.record = null;
    if (existsSync(this.pinPath)) {
      const file = await VaultFile.read(this.pinPath);
      this.record = pinRecordSchema.parse(this.keyManager.open<unknown>(file, PIN_CONTEXT));
    }
  }

  public static validatePin(pin: string): void {
    if (typeof pin !== 'string' || pin.length < PIN_MIN_LENGTH || pin.length > PIN_MAX_LENGTH) {
      throw new Error(`The PIN must have between ${PIN_MIN_LENGTH} and ${PIN_MAX_LENGTH} characters.`);
    }
    if (pin.trim() !== pin) {
      throw new Error('The PIN cannot start or end with a space.');
    }
  }

  public async setPin(pin: string): Promise<void> {
    PinLockService.validatePin(pin);
    const kdf = await this.crypto.newKdfParameters();
    const pair = await this.crypto.pinKeyPair(pin, kdf);
    pair.privateKey.fill(0);
    const record: PinRecord = pinRecordSchema.parse({
      kind: 'pin',
      kdf,
      publicKey: pair.publicKey.toString('base64'),
      createdAt: new Date().toISOString(),
    });
    await this.writer.writeAtomic(this.pinPath, VaultFile.serialize(this.keyManager.seal(record, PIN_CONTEXT)), 0);
    this.record = record;
  }

  public async removePin(): Promise<void> {
    await rm(this.pinPath, { force: true });
    this.record = null;
    this.discardSealed();
  }

  // Called just before the vault key is wiped. With allowPin false the next unlock needs the master password.
  public async prepareLock(allowPin: boolean): Promise<void> {
    this.discardSealed();
    if (!allowPin || !this.record || !this.keyManager.unlocked) {
      return;
    }
    this.sealedDek = await this.keyManager.sealDekTo(Buffer.from(this.record.publicKey, 'base64'));
    this.attemptsLeft = PIN_ATTEMPTS;
  }

  // Returns the vault key for a right PIN. The caller unlocks with it and must wipe it afterwards.
  public async open(pin: string): Promise<Buffer> {
    if (!this.available || !this.record || !this.sealedDek) {
      throw new Error('The PIN cannot be used now. Enter the master password.');
    }
    const pair = await this.crypto.pinKeyPair(typeof pin === 'string' ? pin : '', this.record.kdf);
    try {
      const dek = await this.crypto.openSealedDek(this.sealedDek, pair);
      this.discardSealed();
      return dek;
    } catch {
      this.attemptsLeft -= 1;
      if (this.attemptsLeft <= 0) {
        this.discardSealed();
        throw new Error('The PIN is not correct. Too many wrong PINs: enter the master password.');
      }
      const tries = this.attemptsLeft === 1 ? '1 try' : `${this.attemptsLeft} tries`;
      throw new Error(`The PIN is not correct. ${tries} left before the master password is needed.`);
    } finally {
      pair.privateKey.fill(0);
    }
  }

  // App closing, or a full lock: forget everything held in memory.
  public reset(): void {
    this.discardSealed();
    this.record = null;
  }

  public discardSealed(): void {
    this.sealedDek?.fill(0);
    this.sealedDek = null;
    this.attemptsLeft = 0;
  }

  private get pinPath(): string {
    return join(this.vaultDirectory, PIN_FILE_NAME);
  }
}
