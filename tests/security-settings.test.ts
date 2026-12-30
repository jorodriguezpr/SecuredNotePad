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

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SECURITY_SETTINGS } from '../src/shared/constants';
import { AtomicFileWriter } from '../src/main/vault/AtomicFileWriter';
import { CryptoService } from '../src/main/vault/CryptoService';
import { KeyManager } from '../src/main/vault/KeyManager';
import { SecuritySettingsService } from '../src/main/vault/SecuritySettingsService';
import { VaultService } from '../src/main/vault/VaultService';

const password = 'security settings password';
const testKdf = { memKiB: 8_192, iterations: 1, lanes: 1 };

describe('SecuritySettingsService', () => {
  let directory: string;
  let keyManager: KeyManager;
  let vault: VaultService;
  let settings: SecuritySettingsService;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'securednotepad-settings-'));
    keyManager = new KeyManager(new CryptoService(testKdf));
    const writer = new AtomicFileWriter();
    vault = new VaultService(directory, keyManager, writer);
    settings = new SecuritySettingsService(directory, keyManager, writer);
    await vault.initialize(password);
  });

  afterEach(async () => {
    vault.lock();
    await rm(directory, { recursive: true, force: true });
  });

  it('provides secure defaults and persists encrypted policies across unlock', async () => {
    expect(await settings.load()).toEqual(DEFAULT_SECURITY_SETTINGS);
    const custom = {
      idleTimeoutSeconds: 15,
      lockOnBlur: true,
      blurDelaySeconds: 0,
      lockOnOsLock: true,
      contentProtection: true,
      exportPolicy: 'normal' as const,
    };
    await settings.save(custom);
    const path = join(directory, 'security-settings.snp');
    const encrypted = await readFile(path, 'utf8');
    expect(encrypted).not.toContain('idleTimeoutSeconds');
    expect(encrypted).not.toContain('lockOnBlur');

    vault.lock();
    await vault.unlock(password);
    expect(await settings.load()).toEqual(custom);
  });

  it('rejects invalid policies and modified ciphertext', async () => {
    await expect(settings.save({ ...DEFAULT_SECURITY_SETTINGS, idleTimeoutSeconds: 5 })).rejects.toThrow();
    await settings.save(DEFAULT_SECURITY_SETTINGS);
    const path = join(directory, 'security-settings.snp');
    const file = JSON.parse(await readFile(path, 'utf8')) as { payload: string };
    file.payload = `${file.payload[0] === 'A' ? 'B' : 'A'}${file.payload.slice(1)}`;
    await writeFile(path, JSON.stringify(file));
    await expect(settings.load()).rejects.toThrow(/authentication failed/i);
  });
});
