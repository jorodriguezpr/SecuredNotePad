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

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CryptoService } from '../src/main/vault/CryptoService';
import { KeyManager } from '../src/main/vault/KeyManager';
import { VaultFile } from '../src/main/vault/VaultFile';

const testKdf = { memKiB: 8_192, iterations: 1, lanes: 1 };
const password = 'correct horse battery staple';

describe('cryptographic vault envelope', () => {
  let directory: string;
  let crypto: CryptoService;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'securednotepad-crypto-'));
    crypto = new CryptoService(testKdf);
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('encrypts and decrypts an authenticated payload with fresh nonces', async () => {
    const keys = new KeyManager(crypto);
    await keys.create(password);
    const payload = { message: 'confidential text', sequence: 1 };

    const first = keys.seal(payload, 'note:test');
    const second = keys.seal(payload, 'note:test');

    expect(first.payload).not.toBe(second.payload);
    expect(first.payloadNonce).not.toBe(second.payloadNonce);
    expect(keys.open<typeof payload>(first, 'note:test')).toEqual(payload);
    expect(() => keys.open(first, 'note:different-context')).toThrow(/authentication failed/i);
    keys.lock();
    expect(() => keys.open(first, 'note:test')).toThrow(/locked/i);
  });

  it('reopens the DEK with the right password and rejects the wrong password', async () => {
    const creator = new KeyManager(crypto);
    await creator.create(password);
    const file = creator.seal({ kind: 'test', value: 42 }, 'test:context');
    creator.lock();

    const wrongPassword = new KeyManager(crypto);
    await expect(wrongPassword.unlock('definitely incorrect', file)).rejects.toThrow(/invalid master password/i);
    expect(wrongPassword.unlocked).toBe(false);

    const unlocked = new KeyManager(crypto);
    await unlocked.unlock(password, file);
    expect(unlocked.open(file, 'test:context')).toEqual({ kind: 'test', value: 42 });
    unlocked.lock();
  });

  it('rejects modified ciphertext and modified authenticated metadata', async () => {
    const keys = new KeyManager(crypto);
    await keys.create(password);
    const file = keys.seal({ secret: 'do not disclose' }, 'note:test');
    const tamperedPayload = {
      ...file,
      payload: `${file.payload[0] === 'A' ? 'B' : 'A'}${file.payload.slice(1)}`,
    };
    const tamperedMetadata = { ...file, createdAt: new Date(Date.now() + 1000).toISOString() };

    expect(() => keys.open(tamperedPayload, 'note:test')).toThrow(/authentication failed/i);
    expect(() => keys.open(tamperedMetadata, 'note:test')).toThrow(/authentication failed/i);
    expect(VaultFile.serialize(file)).not.toContain('do not disclose');
  });
});
