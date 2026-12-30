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
import { join } from 'node:path';
import type { EditorSession } from '../../shared/types';
import { editorSessionSchema } from '../../shared/vault-schema';
import type { AtomicFileWriter } from './AtomicFileWriter';
import type { KeyManager } from './KeyManager';
import { VaultFile } from './VaultFile';

const SESSION_CONTEXT = 'session:index';

export class SessionService {
  private readonly sessionPath: string;

  public constructor(
    vaultDirectory: string,
    private readonly keyManager: KeyManager,
    private readonly writer: AtomicFileWriter,
  ) {
    this.sessionPath = join(vaultDirectory, 'session.snp');
  }

  public async load(): Promise<EditorSession | null> {
    if (!existsSync(this.sessionPath)) {
      return null;
    }
    const file = await VaultFile.read(this.sessionPath);
    const decrypted = this.keyManager.open<unknown>(file, SESSION_CONTEXT);
    return editorSessionSchema.parse(decrypted);
  }

  public async save(session: EditorSession): Promise<void> {
    const validated = editorSessionSchema.parse(session);
    const file = this.keyManager.seal(validated, SESSION_CONTEXT);
    await this.writer.writeAtomic(this.sessionPath, VaultFile.serialize(file));
  }
}
