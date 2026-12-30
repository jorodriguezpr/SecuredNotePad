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
import { DEFAULT_SECURITY_SETTINGS } from '../../shared/constants';
import type { SecuritySettings } from '../../shared/types';
import { securitySettingsSchema } from '../../shared/vault-schema';
import type { AtomicFileWriter } from './AtomicFileWriter';
import type { KeyManager } from './KeyManager';
import { VaultFile } from './VaultFile';

const SETTINGS_CONTEXT = 'security:settings';

export class SecuritySettingsService {
  private readonly settingsPath: string;

  public constructor(
    vaultDirectory: string,
    private readonly keyManager: KeyManager,
    private readonly writer: AtomicFileWriter,
  ) {
    this.settingsPath = join(vaultDirectory, 'security-settings.snp');
  }

  public async load(): Promise<SecuritySettings> {
    if (!existsSync(this.settingsPath)) {
      return { ...DEFAULT_SECURITY_SETTINGS };
    }
    const file = await VaultFile.read(this.settingsPath);
    const decrypted = this.keyManager.open<unknown>(file, SETTINGS_CONTEXT);
    return securitySettingsSchema.parse(decrypted);
  }

  public async save(settings: SecuritySettings): Promise<SecuritySettings> {
    const validated = securitySettingsSchema.parse(settings);
    const file = this.keyManager.seal(validated, SETTINGS_CONTEXT);
    await this.writer.writeAtomic(this.settingsPath, VaultFile.serialize(file));
    return validated;
  }
}
