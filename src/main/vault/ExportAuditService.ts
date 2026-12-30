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
import { exportAuditSchema } from '../../shared/vault-schema';
import type { ExportAuditEntry } from '../../shared/vault-schema';
import type { AtomicFileWriter } from './AtomicFileWriter';
import type { KeyManager } from './KeyManager';
import { VaultFile } from './VaultFile';

const AUDIT_CONTEXT = 'export:audit';
const MAX_ENTRIES = 500;

// Encrypted record of every unencrypted copy written: when, which note, file type, encoding and size.
// No paths and no note text are recorded.
export class ExportAuditService {
  private readonly auditPath: string;

  public constructor(
    vaultDirectory: string,
    private readonly keyManager: KeyManager,
    private readonly writer: AtomicFileWriter,
  ) {
    this.auditPath = join(vaultDirectory, 'export-audit.snp');
  }

  public async list(): Promise<ExportAuditEntry[]> {
    if (!existsSync(this.auditPath)) {
      return [];
    }
    const file = await VaultFile.read(this.auditPath);
    return exportAuditSchema.parse(this.keyManager.open<unknown>(file, AUDIT_CONTEXT)).entries;
  }

  public async record(entry: ExportAuditEntry): Promise<void> {
    const entries = [...await this.list(), entry].slice(-MAX_ENTRIES);
    const payload = exportAuditSchema.parse({ kind: 'export-audit', entries });
    await this.writer.writeAtomic(this.auditPath, VaultFile.serialize(this.keyManager.seal(payload, AUDIT_CONTEXT)));
  }
}
