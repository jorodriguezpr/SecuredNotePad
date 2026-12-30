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

import type { SnpFile } from '../../shared/vault-schema';
import { CryptoService } from './CryptoService';
import type { KeyContext } from './CryptoService';

export class KeyManager {
  private context: KeyContext | null = null;

  public constructor(private readonly crypto: CryptoService = new CryptoService()) {}

  public get unlocked(): boolean {
    return this.context !== null;
  }

  public async create(password: string): Promise<void> {
    this.lock();
    this.context = await this.crypto.createKeyContext(password);
  }

  public async unlock(password: string, file: SnpFile): Promise<void> {
    this.lock();
    this.context = await this.crypto.unlockKeyContext(password, file);
  }

  // Unlock with a vault key recovered by PIN or recovery key; the caller proves it against the index.
  public restore(dek: Buffer, vaultFile: SnpFile): void {
    this.lock();
    this.context = this.crypto.contextFromDek(vaultFile, dek);
  }

  // Start using a brand-new key context (after a password change has re-encrypted the vault).
  public adopt(context: KeyContext): void {
    this.lock();
    this.context = context;
  }

  // Move the key out of another manager, leaving that one locked.
  public takeFrom(other: KeyManager): void {
    const context = other.release();
    this.adopt(context);
  }

  // Seal the vault key to a public key (recovery key or PIN), without handing the key out.
  public sealDekTo(publicKey: Buffer): Promise<Buffer> {
    return this.crypto.sealDek(this.requireContext().dek, publicKey);
  }

  public seal(payload: unknown, associatedDataContext: string): SnpFile {
    return this.crypto.encryptPayload(payload, this.requireContext(), associatedDataContext);
  }

  public open<T>(file: SnpFile, associatedDataContext: string): T {
    return this.crypto.decryptPayload<T>(file, this.requireContext().dek, associatedDataContext);
  }

  public lock(): void {
    if (this.context) {
      this.crypto.zeroize(this.context);
      this.context = null;
    }
  }

  private release(): KeyContext {
    const context = this.requireContext();
    this.context = null;
    return context;
  }

  private requireContext(): KeyContext {
    if (!this.context) {
      throw new Error('The vault is locked.');
    }
    return this.context;
  }
}
