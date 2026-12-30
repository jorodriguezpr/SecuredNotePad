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
import type { BrowserWindow, MessageBoxOptions } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { MAX_TEXT_BYTES } from '../../shared/constants';
import { detectLineEnding, normalizeLineEndings } from '../../shared/encodings';
import { languageForFileName, openDialogFilters } from '../../shared/languages';
import type { NoteDocument, OpenFilesResult, RecentFileOpenResult } from '../../shared/types';
import { decodeBuffer, detectEncoding, looksBinary } from '../text/TextCodec';
import type { VaultService } from './VaultService';

const MAX_FILES_PER_OPEN = 50;

// Seam for the native question box, so Recent Files can be tested without Electron windows.
export type AskChoice = (window: BrowserWindow | null, options: MessageBoxOptions) => Promise<number>;

export const electronAskChoice: AskChoice = async (window, options) => {
  const result = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options);
  return result.response;
};

interface DiskText {
  body: string;
  encoding: NoteDocument['encoding'];
  lineEnding: NoteDocument['lineEnding'];
}

export class ImportService {
  public constructor(private readonly vault: VaultService, private readonly ask: AskChoice = electronAskChoice) {}

  // Open one or more files of any text type. Each gets an encrypted copy in the vault and stays linked
  // to its file, so Save writes back to that (unencrypted) file in its own encoding and line endings.
  public async openFiles(window: BrowserWindow | null): Promise<OpenFilesResult> {
    const options = {
      title: 'Open',
      properties: ['openFile', 'multiSelections'] as Array<'openFile' | 'multiSelections'>,
      filters: openDialogFilters(),
    };
    const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) {
      return { notes: [], errors: [] };
    }
    const notes: NoteDocument[] = [];
    const errors: string[] = [];
    if (result.filePaths.length > MAX_FILES_PER_OPEN) {
      errors.push(`Only the first ${MAX_FILES_PER_OPEN} files were opened.`);
    }
    for (const filePath of result.filePaths.slice(0, MAX_FILES_PER_OPEN)) {
      try {
        notes.push(await this.importFile(filePath));
      } catch (error) {
        errors.push(`${basename(filePath)}: ${error instanceof Error ? error.message : 'could not be opened.'}`);
      }
    }
    return { notes, errors };
  }

  public async importFile(filePath: string): Promise<NoteDocument> {
    const disk = await readDiskText(filePath);
    const note = await this.vault.createNote({
      title: basename(filePath) || 'Opened file',
      body: disk.body,
      language: languageForFileName(filePath),
      encoding: disk.encoding,
      lineEnding: disk.lineEnding,
      plainFilePath: filePath,
    });
    await this.vault.addRecentFile(filePath, note.noteId);
    return note;
  }

  // File → Recent Files → entry number `index`. A note already open in a tab is only brought forward.
  // Otherwise the file is read again from disk into its linked note (no duplicate notes); when the file
  // and the encrypted copy differ, the user chooses which one to open.
  public async openRecentFile(window: BrowserWindow | null, index: number, openNoteIds: readonly string[]): Promise<RecentFileOpenResult> {
    const entry = this.vault.listRecentFiles()[index];
    if (!entry) {
      return { notes: [], errors: ['That Recent Files entry no longer exists.'], activateNoteId: null };
    }
    const name = basename(entry.path);
    const linked = this.vault.hasNote(entry.noteId) && (await this.vault.getPlainFile(entry.noteId))?.path === entry.path;

    if (linked && openNoteIds.includes(entry.noteId)) {
      await this.vault.addRecentFile(entry.path, entry.noteId);
      return { notes: [], errors: [], activateNoteId: entry.noteId };
    }

    let disk: DiskText;
    try {
      disk = await readDiskText(entry.path);
    } catch (error) {
      if (linked) {
        // The file is gone or unreadable, but its encrypted copy is still in the vault.
        const note = await this.vault.openNote(entry.noteId);
        await this.vault.addRecentFile(entry.path, entry.noteId);
        return { notes: [note], errors: [`${name} could not be read (${messageOf(error)}); the encrypted copy was opened.`], activateNoteId: null };
      }
      await this.vault.removeRecentFile(entry.path);
      return { notes: [], errors: [`${name} could not be opened (${messageOf(error)}); it was removed from Recent Files.`], activateNoteId: null };
    }

    if (!linked) {
      return { notes: [await this.importFile(entry.path)], errors: [], activateNoteId: null };
    }

    const note = await this.vault.getNote(entry.noteId);
    if (note.body !== disk.body || note.encoding !== disk.encoding || note.lineEnding !== disk.lineEnding) {
      const choice = await this.ask(window, {
        type: 'question',
        title: 'Recent Files',
        message: `${name} and its encrypted copy are different.`,
        detail: 'The file on disk was changed, or the encrypted copy has edits that were never saved to the file. Which one do you want to open?',
        buttons: ['Cancel', 'Open the encrypted copy', 'Open the file from disk'],
        defaultId: 2,
        cancelId: 0,
        noLink: true,
      });
      if (choice === 0) {
        return { notes: [], errors: [], activateNoteId: null };
      }
      if (choice === 2) {
        await this.vault.saveNote({
          noteId: note.noteId,
          title: note.title,
          body: disk.body,
          encoding: disk.encoding,
          lineEnding: disk.lineEnding,
        });
      }
    }
    const opened = await this.vault.openNote(entry.noteId);
    await this.vault.addRecentFile(entry.path, entry.noteId);
    return { notes: [opened], errors: [], activateNoteId: null };
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message.replace(/\.$/, '') : 'unknown error';
}

async function readDiskText(filePath: string): Promise<DiskText> {
  if ((await stat(filePath)).size > MAX_TEXT_BYTES) {
    throw new Error('files larger than 10 MiB cannot be opened.');
  }
  const bytes = await readFile(filePath);
  const encoding = detectEncoding(bytes);
  if (looksBinary(bytes, encoding)) {
    throw new Error('this looks like a binary file, not text.');
  }
  const decoded = decodeBuffer(bytes, encoding);
  const lineEnding = detectLineEnding(decoded.text);
  return { body: normalizeLineEndings(decoded.text, lineEnding), encoding: decoded.encoding, lineEnding };
}
