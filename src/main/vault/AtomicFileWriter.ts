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

import { randomUUID } from 'node:crypto';
import { access, mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { DEFAULT_BACKUP_COUNT } from '../../shared/constants';

export class AtomicFileWriter {
  private readonly queues = new Map<string, Promise<void>>();

  public async writeAtomic(
    filePath: string,
    contents: string | Buffer,
    backupCount = DEFAULT_BACKUP_COUNT,
  ): Promise<void> {
    const previous = this.queues.get(filePath) ?? Promise.resolve();
    const operation = previous.catch(() => undefined).then(() => this.performWrite(filePath, contents, backupCount));
    this.queues.set(filePath, operation);

    try {
      await operation;
    } finally {
      if (this.queues.get(filePath) === operation) {
        this.queues.delete(filePath);
      }
    }
  }

  protected async replace(temporaryPath: string, targetPath: string): Promise<void> {
    await rename(temporaryPath, targetPath);
  }

  private async performWrite(filePath: string, contents: string | Buffer, backupCount: number): Promise<void> {
    await mkdir(dirname(filePath), { recursive: true });
    const temporaryPath = this.temporaryPath(filePath);

    try {
      await this.writeAndSync(temporaryPath, contents);
      if (backupCount > 0 && await this.exists(filePath)) {
        await this.rotateBackups(filePath, backupCount);
      }
      await this.replace(temporaryPath, filePath);
    } catch (error) {
      await rm(temporaryPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  private async rotateBackups(filePath: string, backupCount: number): Promise<void> {
    await rm(`${filePath}.${backupCount}.bak`, { force: true });
    for (let index = backupCount - 1; index >= 1; index -= 1) {
      const source = `${filePath}.${index}.bak`;
      if (await this.exists(source)) {
        await rename(source, `${filePath}.${index + 1}.bak`);
      }
    }

    const backupTemporaryPath = this.temporaryPath(`${filePath}.1.bak`);
    try {
      await this.writeAndSync(backupTemporaryPath, await readFile(filePath));
      await this.replace(backupTemporaryPath, `${filePath}.1.bak`);
    } catch (error) {
      await rm(backupTemporaryPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  private async writeAndSync(filePath: string, contents: string | Buffer): Promise<void> {
    const handle = await open(filePath, 'wx', 0o600);
    try {
      await writeFile(handle, contents);
      await handle.sync();
    } finally {
      await handle.close();
    }
  }

  private temporaryPath(filePath: string): string {
    return join(dirname(filePath), `.${basename(filePath)}.${randomUUID()}.tmp`);
  }

  private async exists(filePath: string): Promise<boolean> {
    try {
      await access(filePath);
      return true;
    } catch {
      return false;
    }
  }
}
