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
import { AtomicFileWriter } from '../src/main/vault/AtomicFileWriter';

class InterruptibleWriter extends AtomicFileWriter {
  public failReplacement = false;

  protected override async replace(temporaryPath: string, targetPath: string): Promise<void> {
    if (this.failReplacement) {
      throw new Error('Simulated interrupted replacement');
    }
    await super.replace(temporaryPath, targetPath);
  }
}

describe('AtomicFileWriter', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'securednotepad-writer-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('preserves the previous valid file and removes temporary files after interruption', async () => {
    const writer = new InterruptibleWriter();
    const filePath = join(directory, 'note.snp');
    await writer.writeAtomic(filePath, 'first-valid-ciphertext');

    writer.failReplacement = true;
    await expect(writer.writeAtomic(filePath, 'second-ciphertext')).rejects.toThrow(/interrupted replacement/i);

    expect(await readFile(filePath, 'utf8')).toBe('first-valid-ciphertext');
    expect((await readdir(directory)).some((name) => name.endsWith('.tmp'))).toBe(false);
  });

  it('rotates three backups without changing the current payload', async () => {
    const writer = new AtomicFileWriter();
    const filePath = join(directory, 'note.snp');
    for (let version = 1; version <= 5; version += 1) {
      await writer.writeAtomic(filePath, `ciphertext-version-${version}`);
    }

    expect(await readFile(filePath, 'utf8')).toBe('ciphertext-version-5');
    expect(await readFile(`${filePath}.1.bak`, 'utf8')).toBe('ciphertext-version-4');
    expect(await readFile(`${filePath}.2.bak`, 'utf8')).toBe('ciphertext-version-3');
    expect(await readFile(`${filePath}.3.bak`, 'utf8')).toBe('ciphertext-version-2');
    expect((await readdir(directory)).some((name) => name.endsWith('.4.bak'))).toBe(false);
  });
});
