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

import { dialog } from 'electron';
import type { BrowserWindow, MessageBoxOptions, SaveDialogOptions } from 'electron';
import { writeFile } from 'node:fs/promises';
import { basename, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { encodingLabel, normalizeLineEndings } from '../../shared/encodings';
import { defaultExtensionFor, saveDialogFilters } from '../../shared/languages';
import type { ExportPlaintextInput, ExportPlaintextResult, NoteDocument } from '../../shared/types';
import { encodeText, unrepresentableCount } from '../text/TextCodec';
import type { ExportAuditService } from './ExportAuditService';
import type { SecuritySettingsService } from './SecuritySettingsService';
import type { VaultService } from './VaultService';

// Seams for the native dialogs, so the policy and file checks can be tested without Electron windows.
export interface ExportDialogs {
  confirm(window: BrowserWindow | null, options: MessageBoxOptions): Promise<boolean>;
  chooseFile(window: BrowserWindow | null, options: SaveDialogOptions): Promise<string | null>;
}

export const electronExportDialogs: ExportDialogs = {
  async confirm(window, options) {
    const result = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options);
    return result.response === 1;
  },
  async chooseFile(window, options) {
    const result = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options);
    return result.canceled || !result.filePath ? null : result.filePath;
  },
};

function safeFileName(title: string, language: string): string {
  const cleaned = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').slice(0, 120) || 'note';
  return extname(cleaned) ? cleaned : `${cleaned}.${defaultExtensionFor(language)}`;
}

export function isInside(directory: string, target: string): boolean {
  const path = relative(resolve(directory), resolve(target));
  return path === '' || (!path.startsWith('..') && !isAbsolute(path));
}

export class ExportService {
  public constructor(
    private readonly vaultDirectory: string,
    private readonly vault: VaultService,
    private readonly settings: SecuritySettingsService,
    private readonly audit: ExportAuditService,
    private readonly defaultDirectory: () => string,
    private readonly dialogs: ExportDialogs = electronExportDialogs,
  ) {}

  // "Save As" to an ordinary file. Writes an UNENCRYPTED file, so it is blocked in Strict export mode and
  // needs a warning the user accepts. Afterwards the note stays linked to that file: Save writes back to it.
  public async exportPlaintext(window: BrowserWindow | null, input: ExportPlaintextInput): Promise<ExportPlaintextResult | null> {
    await this.requireNormalPolicy();
    const note = await this.vault.getNote(input.noteId);

    const accepted = await this.dialogs.confirm(window, {
      type: 'warning',
      title: 'Save an unencrypted file',
      message: 'The new file will NOT be encrypted.',
      detail: 'Anyone who can read the folder you choose will be able to read it. The note in the vault stays encrypted, '
        + 'and from now on Save writes this note back to that file.',
      buttons: ['Cancel', 'Save unencrypted file'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (!accepted) {
      return null;
    }

    const filePath = await this.dialogs.chooseFile(window, {
      title: 'Save As (unencrypted file)',
      defaultPath: join(this.defaultDirectory(), safeFileName(note.title, note.language)),
      filters: saveDialogFilters(note.language),
      properties: ['showOverwriteConfirmation'],
    });
    if (!filePath) {
      return null;
    }
    const result = await this.writePlain(window, note, filePath, input);
    if (result) {
      await this.vault.setPlainFile(note.noteId, { path: filePath, warnedAt: new Date().toISOString() });
      await this.vault.addRecentFile(filePath, note.noteId);
    }
    return result;
  }

  // Save a note that is linked to an ordinary file (opened from it, or saved there with Save As) back to
  // that file, unencrypted. The first time for each file the user must accept a warning; after that it is quiet.
  public async savePlainFile(window: BrowserWindow | null, input: ExportPlaintextInput): Promise<ExportPlaintextResult | null> {
    const plainFile = await this.vault.getPlainFile(input.noteId);
    if (!plainFile) {
      throw new Error('This note is not linked to a file. Use Save As to save it as an unencrypted file.');
    }
    await this.requireNormalPolicy();
    const note = await this.vault.getNote(input.noteId);
    if (!plainFile.warnedAt) {
      const accepted = await this.dialogs.confirm(window, {
        type: 'warning',
        title: 'Save an unencrypted file',
        message: `${basename(plainFile.path)} will be saved WITHOUT encryption.`,
        detail: 'It is an ordinary file, so anyone who can read its folder can read it. The copy in the vault stays encrypted. '
          + 'You will not be asked again for this file.',
        buttons: ['Cancel', 'Save unencrypted file'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (!accepted) {
        return null;
      }
    }
    const result = await this.writePlain(window, note, plainFile.path, input);
    if (result && !plainFile.warnedAt) {
      await this.vault.setPlainFile(note.noteId, { path: plainFile.path, warnedAt: new Date().toISOString() });
    }
    return result;
  }

  private async requireNormalPolicy(): Promise<void> {
    if ((await this.settings.load()).exportPolicy !== 'normal') {
      throw new Error('Saving unencrypted files is turned off (export policy: Strict). Change it in Security → Security Settings.');
    }
  }

  private async writePlain(
    window: BrowserWindow | null,
    note: NoteDocument,
    filePath: string,
    input: ExportPlaintextInput,
  ): Promise<ExportPlaintextResult | null> {
    if (isInside(this.vaultDirectory, filePath)) {
      throw new Error('Unencrypted files cannot be saved inside the vault folder.');
    }

    const text = normalizeLineEndings(note.body, input.lineEnding);
    const unrepresentable = unrepresentableCount(text, input.encoding);
    if (unrepresentable > 0) {
      const proceed = await this.dialogs.confirm(window, {
        type: 'warning',
        title: 'Characters will be lost',
        message: `${unrepresentable} character(s) cannot be stored in ${encodingLabel(input.encoding)}.`,
        detail: 'They will be saved as "?". Choose UTF-8 in the Encoding menu to keep every character.',
        buttons: ['Cancel', 'Save anyway'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (!proceed) {
        return null;
      }
    }

    const bytes = encodeText(text, input.encoding);
    await writeFile(filePath, bytes);
    await this.audit.record({
      at: new Date().toISOString(),
      noteId: note.noteId,
      fileType: (extname(filePath).slice(1) || 'none').toLowerCase().slice(0, 32),
      encoding: input.encoding,
      bytes: bytes.length,
    });
    return { fileName: basename(filePath), bytes: bytes.length, unrepresentable };
  }
}
