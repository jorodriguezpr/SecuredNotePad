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

import { readFile } from 'node:fs/promises';
import { snpFileSchema } from '../../shared/vault-schema';
import type { SnpFile } from '../../shared/vault-schema';

export class VaultFile {
  public static async read(filePath: string): Promise<SnpFile> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readFile(filePath, 'utf8'));
    } catch {
      throw new Error('The vault file cannot be read or is not valid JSON.');
    }

    const result = snpFileSchema.safeParse(parsed);
    if (!result.success) {
      throw new Error('The vault file has an unsupported or invalid format.');
    }
    return result.data;
  }

  public static serialize(file: SnpFile): string {
    return `${JSON.stringify(snpFileSchema.parse(file), null, 2)}\n`;
  }
}
