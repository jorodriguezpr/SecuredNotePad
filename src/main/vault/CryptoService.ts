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

import argon2 from 'argon2';
import sodium from 'libsodium-wrappers-sumo';
import { DEFAULT_KDF_PARAMETERS, VAULT_CIPHER, VAULT_FORMAT } from '../../shared/constants';
import type { KdfParameters, SnpFile, WrappedDek } from '../../shared/vault-schema';

const KEY_BYTES = 32;
const SALT_BYTES = 16;
const NONCE_BYTES = 24;
const WRAPPED_DEK_AAD = 'securednotepad:snp1:wrapped-dek';

// The password-derived key (KEK) is used only to wrap or unwrap the vault key and is wiped at once;
// the context keeps the vault key (DEK) and the header written into every encrypted file.
export interface KeyContext {
  kdf: KdfParameters;
  wrappedDek: WrappedDek;
  dek: Buffer;
}

export interface BoxKeyPair {
  publicKey: Buffer;
  privateKey: Buffer;
}

const SEALED_DEK_BYTES = KEY_BYTES + 48;
const RECOVERY_SEED_CONTEXT = 'securednotepad:recovery-key:v1';

interface KdfOptions {
  memKiB: number;
  iterations: number;
  lanes: number;
}

export class CryptoService {
  public constructor(private readonly kdfOptions: KdfOptions = DEFAULT_KDF_PARAMETERS) {}

  public async createKeyContext(password: string): Promise<KeyContext> {
    await sodium.ready;
    const salt = Buffer.from(sodium.randombytes_buf(SALT_BYTES));
    const dek = Buffer.from(sodium.randombytes_buf(KEY_BYTES));
    const kdf: KdfParameters = {
      name: 'argon2id',
      ...this.kdfOptions,
      salt: salt.toString('base64'),
    };
    const kek = await this.deriveKek(password, kdf);

    try {
      const wrappedDek = this.wrapDek(dek, kek);
      return { kdf, wrappedDek, dek };
    } catch (error) {
      dek.fill(0);
      throw error;
    } finally {
      kek.fill(0);
    }
  }

  // Build a context from a vault key recovered another way (PIN or recovery key).
  // The caller must then prove the key by decrypting the vault index with it.
  public contextFromDek(file: SnpFile, dek: Buffer): KeyContext {
    this.validateKdf(file.kdf);
    if (dek.length !== KEY_BYTES) {
      throw new Error('Invalid vault key length.');
    }
    return { kdf: file.kdf, wrappedDek: file.wrappedDek, dek: Buffer.from(dek) };
  }

  // Seal the vault key to a public key (anonymous sealed box). Only the matching private key opens it.
  public async sealDek(dek: Buffer, publicKey: Buffer): Promise<Buffer> {
    await sodium.ready;
    return Buffer.from(sodium.crypto_box_seal(dek, publicKey));
  }

  public async openSealedDek(sealed: Buffer, keyPair: BoxKeyPair): Promise<Buffer> {
    await sodium.ready;
    if (sealed.length !== SEALED_DEK_BYTES) {
      throw new Error('The sealed vault key has an invalid length.');
    }
    let opened: Uint8Array;
    try {
      opened = sodium.crypto_box_seal_open(sealed, keyPair.publicKey, keyPair.privateKey);
    } catch {
      throw new Error('The key does not open this vault.');
    }
    const dek = Buffer.from(opened);
    opened.fill(0);
    if (dek.length !== KEY_BYTES) {
      dek.fill(0);
      throw new Error('Invalid vault key length.');
    }
    return dek;
  }

  // A recovery key is 200 random bits, so a fast hash is enough to turn it into a key pair.
  public async recoveryKeyPair(secret: Buffer): Promise<BoxKeyPair> {
    await sodium.ready;
    const seed = Buffer.from(sodium.crypto_generichash(32, secret, Buffer.from(RECOVERY_SEED_CONTEXT, 'utf8')));
    return this.keyPairFromSeed(seed);
  }

  // A PIN is short, so it goes through Argon2id with its own salt before it becomes a key pair.
  public async pinKeyPair(pin: string, kdf: KdfParameters): Promise<BoxKeyPair> {
    await sodium.ready;
    return this.keyPairFromSeed(await this.deriveKek(pin, kdf));
  }

  public async newKdfParameters(): Promise<KdfParameters> {
    await sodium.ready;
    return {
      name: 'argon2id',
      ...this.kdfOptions,
      salt: Buffer.from(sodium.randombytes_buf(SALT_BYTES)).toString('base64'),
    };
  }

  public async randomBytes(length: number): Promise<Buffer> {
    await sodium.ready;
    return Buffer.from(sodium.randombytes_buf(length));
  }

  private keyPairFromSeed(seed: Buffer): BoxKeyPair {
    try {
      const pair = sodium.crypto_box_seed_keypair(seed);
      return { publicKey: Buffer.from(pair.publicKey), privateKey: Buffer.from(pair.privateKey) };
    } finally {
      seed.fill(0);
    }
  }

  public async unlockKeyContext(password: string, file: SnpFile): Promise<KeyContext> {
    await sodium.ready;
    this.validateKdf(file.kdf);
    this.validateNonce(file.wrappedDek.nonce, 'wrapped key nonce');
    const kek = await this.deriveKek(password, file.kdf);

    try {
      const ciphertext = Buffer.from(file.wrappedDek.ciphertext, 'base64');
      const nonce = Buffer.from(file.wrappedDek.nonce, 'base64');
      const decrypted = sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
        null,
        ciphertext,
        Buffer.from(WRAPPED_DEK_AAD, 'utf8'),
        nonce,
        kek,
      );
      const dek = Buffer.from(decrypted);
      if (dek.length !== KEY_BYTES) {
        dek.fill(0);
        throw new Error('Invalid vault key length.');
      }
      return { kdf: file.kdf, wrappedDek: file.wrappedDek, dek };
    } catch {
      throw new Error('Invalid master password or damaged vault.');
    } finally {
      kek.fill(0);
    }
  }

  public encryptPayload(
    payload: unknown,
    context: KeyContext,
    associatedDataContext: string,
    createdAt = new Date().toISOString(),
  ): SnpFile {
    const header: SnpFile = {
      format: VAULT_FORMAT,
      cipher: VAULT_CIPHER,
      kdf: context.kdf,
      wrappedDek: context.wrappedDek,
      payloadNonce: Buffer.from(sodium.randombytes_buf(NONCE_BYTES)).toString('base64'),
      payload: '',
      createdAt,
    };
    const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');

    try {
      const ciphertext = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
        plaintext,
        this.buildAssociatedData(header, associatedDataContext),
        null,
        Buffer.from(header.payloadNonce, 'base64'),
        context.dek,
      );
      return { ...header, payload: Buffer.from(ciphertext).toString('base64') };
    } finally {
      plaintext.fill(0);
    }
  }

  public decryptPayload<T>(file: SnpFile, dek: Buffer, associatedDataContext: string): T {
    this.validateNonce(file.payloadNonce, 'payload nonce');
    let plaintext: Buffer | undefined;

    try {
      const decrypted = sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
        null,
        Buffer.from(file.payload, 'base64'),
        this.buildAssociatedData(file, associatedDataContext),
        Buffer.from(file.payloadNonce, 'base64'),
        dek,
      );
      plaintext = Buffer.from(decrypted);
      return JSON.parse(plaintext.toString('utf8')) as T;
    } catch {
      throw new Error('Vault authentication failed. The file may be damaged or modified.');
    } finally {
      plaintext?.fill(0);
    }
  }

  public zeroize(context: KeyContext): void {
    context.dek.fill(0);
  }

  private async deriveKek(password: string, kdf: KdfParameters): Promise<Buffer> {
    this.validateKdf(kdf);
    const salt = Buffer.from(kdf.salt, 'base64');
    if (salt.length !== SALT_BYTES) {
      throw new Error('Invalid vault salt length.');
    }

    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: kdf.memKiB,
      timeCost: kdf.iterations,
      parallelism: kdf.lanes,
      hashLength: KEY_BYTES,
      raw: true,
      salt,
    });
  }

  private wrapDek(dek: Buffer, kek: Buffer): WrappedDek {
    const nonce = Buffer.from(sodium.randombytes_buf(NONCE_BYTES));
    const ciphertext = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
      dek,
      Buffer.from(WRAPPED_DEK_AAD, 'utf8'),
      null,
      nonce,
      kek,
    );
    return {
      nonce: nonce.toString('base64'),
      ciphertext: Buffer.from(ciphertext).toString('base64'),
    };
  }

  private buildAssociatedData(file: SnpFile, context: string): Buffer {
    return Buffer.from(JSON.stringify({
      format: file.format,
      cipher: file.cipher,
      kdf: file.kdf,
      wrappedDek: file.wrappedDek,
      createdAt: file.createdAt,
      context,
    }), 'utf8');
  }

  private validateKdf(kdf: KdfParameters): void {
    if (kdf.name !== 'argon2id' || kdf.memKiB < 8 || kdf.memKiB > 1_048_576
      || kdf.iterations < 1 || kdf.iterations > 20 || kdf.lanes < 1 || kdf.lanes > 16) {
      throw new Error('Unsupported or unsafe vault KDF parameters.');
    }
  }

  private validateNonce(encodedNonce: string, label: string): void {
    if (Buffer.from(encodedNonce, 'base64').length !== NONCE_BYTES) {
      throw new Error(`Invalid ${label} length.`);
    }
  }
}
