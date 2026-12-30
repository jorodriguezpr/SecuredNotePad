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
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { VAULT_FILE_NAME } from '../../shared/constants';
import { SUPPORTED_LANGUAGES } from '../../shared/languages';
import type {
  CreateNoteInput,
  NoteDocument,
  NoteSummary,
  SaveNoteInput,
  VaultState,
  EditorSession,
} from '../../shared/types';
import type { RecoveryInfo, SnpFile } from '../../shared/vault-schema';
import { notePayloadSchema, noteSummarySchema, vaultPayloadSchema } from '../../shared/vault-schema';
import type { NotePayload, PlainFileInfo, RecentFile, VaultPayload } from '../../shared/vault-schema';
import { AtomicFileWriter } from './AtomicFileWriter';
import { KeyManager } from './KeyManager';
import { VaultFile } from './VaultFile';

// The part of the vault state the vault itself knows; PIN and recovery details are added by the app.
export type BaseVaultState = Pick<VaultState, 'initialized' | 'unlocked'>;

// Windows paths are not case-sensitive.
export function recentFileKey(path: string): string {
  return process.platform === 'win32' ? path.toLowerCase() : path;
}

export class VaultService {
  private metadata: VaultPayload | null = null;
  // Changes to the vault run one at a time: each one reads the index after the previous one has
  // written it, so two saves at the same moment (autosave + New, Save All) cannot undo each other.
  private changes: Promise<unknown> = Promise.resolve();

  public constructor(
    private readonly vaultDirectory: string,
    private readonly keyManager: KeyManager = new KeyManager(),
    private readonly writer: AtomicFileWriter = new AtomicFileWriter(),
  ) {}

  public get unlocked(): boolean {
    return this.keyManager.unlocked && this.metadata !== null;
  }

  public async getState(): Promise<BaseVaultState> {
    return {
      initialized: existsSync(this.vaultFilePath),
      unlocked: this.unlocked,
    };
  }

  public async initialize(password: string): Promise<BaseVaultState> {
    if (existsSync(this.vaultFilePath)) {
      throw new Error('A vault already exists. Unlock it instead.');
    }
    this.validateNewPassword(password);
    this.keyManager.lock();

    const metadata: VaultPayload = {
      kind: 'vault',
      vaultId: randomUUID(),
      notes: [],
      recentNoteIds: [],
      recentFiles: [],
    };

    try {
      await this.keyManager.create(password);
      const file = this.keyManager.seal(metadata, this.vaultContext());
      await this.writer.writeAtomic(this.vaultFilePath, VaultFile.serialize(file));
      this.metadata = metadata;
      return this.getState();
    } catch (error) {
      this.lock();
      throw error;
    }
  }

  public async unlock(password: string): Promise<BaseVaultState> {
    if (typeof password !== 'string' || password.length === 0) {
      throw new Error('Enter the master password.');
    }
    this.lock();

    try {
      const file = await VaultFile.read(this.vaultFilePath);
      await this.keyManager.unlock(password, file);
      this.metadata = this.openIndex(file);
      return this.getState();
    } catch (error) {
      this.lock();
      throw error;
    }
  }

  // Unlock with a vault key recovered by PIN or recovery key. Decrypting the index proves the key.
  public async unlockWithKey(dek: Buffer): Promise<BaseVaultState> {
    this.lock();
    try {
      const file = await VaultFile.read(this.vaultFilePath);
      this.keyManager.restore(dek, file);
      try {
        this.metadata = this.openIndex(file);
      } catch {
        throw new Error('That key does not open this vault.');
      }
      return this.getState();
    } catch (error) {
      this.lock();
      throw error;
    }
  }

  // Read the index again from disk with the key now held (after the vault was re-encrypted).
  public async reloadIndex(): Promise<void> {
    this.metadata = this.openIndex(await VaultFile.read(this.vaultFilePath));
  }

  public async readVaultHeader(): Promise<SnpFile> {
    return VaultFile.read(this.vaultFilePath);
  }

  public get directory(): string {
    return this.vaultDirectory;
  }

  public get recovery(): RecoveryInfo | undefined {
    const recovery = this.requireMetadata().recovery;
    return recovery ? { ...recovery } : undefined;
  }

  public async setRecovery(recovery: RecoveryInfo | undefined): Promise<void> {
    await this.exclusive(async () => {
      const { recovery: _previous, ...rest } = this.requireMetadata();
      await this.persistMetadata(recovery ? { ...rest, recovery } : rest);
    });
  }

  // Runs a change to the vault after the changes already waiting, never alongside them.
  // A task must not call another public method that changes the vault (it would wait for itself).
  public exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.changes.then(task, task);
    this.changes = run.catch(() => undefined);
    return run;
  }

  public indexSnapshot(): VaultPayload {
    return structuredClone(this.requireMetadata());
  }

  public assertNewPassword(password: string): void {
    this.validateNewPassword(password);
  }

  public lock(): void {
    this.metadata = null;
    this.keyManager.lock();
  }

  public listNotes(): NoteSummary[] {
    return [...this.requireMetadata().notes]
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map((note) => ({ ...note }));
  }

  public async createNote(input: CreateNoteInput): Promise<NoteDocument> {
    return this.exclusive(() => this.createNoteNow(input));
  }

  private async createNoteNow(input: CreateNoteInput): Promise<NoteDocument> {
    this.requireMetadata();
    const timestamp = new Date().toISOString();
    const noteId = randomUUID();
    const payload: NotePayload = {
      kind: 'note',
      noteId,
      title: this.validateTitle(input.title),
      body: typeof input.body === 'string' ? input.body : '',
      language: this.normalizeLanguage(input.language, 'Plain Text'),
      encoding: input.encoding ?? 'UTF-8',
      lineEnding: input.lineEnding ?? 'LF',
      createdAt: timestamp,
      updatedAt: timestamp,
      cursor: { line: 0, column: 0 },
      ...(input.plainFilePath ? { plainFile: { path: input.plainFilePath, warnedAt: null } } : {}),
    };
    notePayloadSchema.parse(payload);

    await this.writer.writeAtomic(
      this.noteFilePath(noteId),
      VaultFile.serialize(this.keyManager.seal(payload, this.noteContext(noteId))),
    );
    const metadata = this.requireMetadata();
    await this.persistMetadata({
      ...metadata,
      notes: [...metadata.notes, this.toSummary(payload)],
      recentNoteIds: [noteId, ...metadata.recentNoteIds.filter((id) => id !== noteId)].slice(0, 10),
    });
    return this.toDocument(payload);
  }

  public async saveNote(input: SaveNoteInput): Promise<NoteSummary> {
    return this.exclusive(() => this.saveNoteNow(input));
  }

  private async saveNoteNow(input: SaveNoteInput): Promise<NoteSummary> {
    const existing = await this.readNotePayload(input.noteId);
    const payload: NotePayload = {
      ...existing,
      kind: 'note',
      title: this.validateTitle(input.title),
      body: input.body,
      language: this.normalizeLanguage(input.language, existing.language),
      encoding: input.encoding ?? existing.encoding,
      lineEnding: input.lineEnding ?? existing.lineEnding,
      cursor: input.cursor ?? existing.cursor,
      updatedAt: new Date().toISOString(),
    };
    notePayloadSchema.parse(payload);

    await this.writer.writeAtomic(
      this.noteFilePath(input.noteId),
      VaultFile.serialize(this.keyManager.seal(payload, this.noteContext(input.noteId))),
    );
    const metadata = this.requireMetadata();
    await this.persistMetadata({
      ...metadata,
      notes: metadata.notes.map((note) => note.noteId === input.noteId ? this.toSummary(payload) : note),
    });
    return this.toSummary(payload);
  }

  public async openNote(noteId: string): Promise<NoteDocument> {
    const document = await this.readNote(noteId);
    await this.markRecent(noteId);
    return document;
  }

  // File → Recent Files (main process only: the renderer never receives the paths).
  public listRecentFiles(): RecentFile[] {
    return this.requireMetadata().recentFiles.map((entry) => ({ ...entry }));
  }

  // Put a file at the top of Recent Files (at most 10; the same path once, compared without case on Windows).
  public async addRecentFile(path: string, noteId: string): Promise<void> {
    await this.exclusive(async () => {
      const metadata = this.requireMetadata();
      const key = recentFileKey(path);
      const recentFiles = [{ path, noteId }, ...metadata.recentFiles.filter((entry) => recentFileKey(entry.path) !== key)].slice(0, 10);
      await this.persistMetadata({ ...metadata, recentFiles });
    });
  }

  public async removeRecentFile(path: string): Promise<void> {
    await this.exclusive(async () => {
      const metadata = this.requireMetadata();
      const key = recentFileKey(path);
      await this.persistMetadata({ ...metadata, recentFiles: metadata.recentFiles.filter((entry) => recentFileKey(entry.path) !== key) });
    });
  }

  public async clearRecentFiles(): Promise<void> {
    await this.exclusive(async () => {
      await this.persistMetadata({ ...this.requireMetadata(), recentFiles: [] });
    });
  }

  public hasNote(noteId: string): boolean {
    return this.requireMetadata().notes.some((note) => note.noteId === noteId);
  }

  // The ordinary file linked to a note (main process only: the renderer only ever sees the file name).
  public async getPlainFile(noteId: string): Promise<PlainFileInfo | undefined> {
    const payload = await this.readNotePayload(noteId);
    return payload.plainFile ? { ...payload.plainFile } : undefined;
  }

  // Link a note to an ordinary file (Save As), or record that its warning was accepted.
  public async setPlainFile(noteId: string, plainFile: PlainFileInfo): Promise<void> {
    await this.exclusive(async () => {
      const existing = await this.readNotePayload(noteId);
      const payload: NotePayload = { ...existing, plainFile: { ...plainFile } };
      notePayloadSchema.parse(payload);
      await this.writer.writeAtomic(
        this.noteFilePath(noteId),
        VaultFile.serialize(this.keyManager.seal(payload, this.noteContext(noteId))),
      );
    });
  }

  // Read a note without changing the recent-notes list (used for Save As).
  public async getNote(noteId: string): Promise<NoteDocument> {
    return this.readNote(noteId);
  }

  public listRecentNotes(): NoteSummary[] {
    const metadata = this.requireMetadata();
    return metadata.recentNoteIds
      .map((noteId) => metadata.notes.find((note) => note.noteId === noteId))
      .filter((note): note is NoteSummary => note !== undefined)
      .map((note) => ({ ...note }));
  }

  public async getSearchableNotes(): Promise<NoteDocument[]> {
    const documents: NoteDocument[] = [];
    for (const note of this.requireMetadata().notes) {
      documents.push(await this.readNote(note.noteId));
    }
    return documents;
  }

  public sanitizeSession(session: EditorSession): EditorSession {
    const metadata = this.requireMetadata();
    const knownIds = new Set(metadata.notes.map((note) => note.noteId));
    const openNoteIds = [...new Set(session.openNoteIds)].filter((noteId) => knownIds.has(noteId));
    const activeNoteId = session.activeNoteId && openNoteIds.includes(session.activeNoteId)
      ? session.activeNoteId
      : openNoteIds[0] ?? null;
    const cursors = Object.fromEntries(
      Object.entries(session.cursors).filter(([noteId]) => openNoteIds.includes(noteId)),
    );
    return { openNoteIds, activeNoteId, cursors, cleanShutdown: session.cleanShutdown };
  }

  private openIndex(file: SnpFile): VaultPayload {
    const result = vaultPayloadSchema.safeParse(this.keyManager.open<unknown>(file, this.vaultContext()));
    if (!result.success) {
      throw new Error('The decrypted vault index is invalid.');
    }
    return result.data;
  }

  private async readNote(noteId: string): Promise<NoteDocument> {
    return this.toDocument(await this.readNotePayload(noteId));
  }

  private async readNotePayload(noteId: string): Promise<NotePayload> {
    const metadata = this.requireMetadata();
    if (!metadata.notes.some((note) => note.noteId === noteId)) {
      throw new Error('Note not found.');
    }

    const file = await VaultFile.read(this.noteFilePath(noteId));
    const decrypted = this.keyManager.open<unknown>(file, this.noteContext(noteId));
    const result = notePayloadSchema.safeParse(decrypted);
    if (!result.success || result.data.noteId !== noteId) {
      throw new Error('The decrypted note is invalid.');
    }
    return result.data;
  }

  private async markRecent(noteId: string): Promise<void> {
    await this.exclusive(async () => {
      const metadata = this.requireMetadata();
      if (metadata.recentNoteIds[0] === noteId) {
        return;
      }
      await this.persistMetadata({
        ...metadata,
        recentNoteIds: [noteId, ...metadata.recentNoteIds.filter((id) => id !== noteId)].slice(0, 10),
      });
    });
  }

  private async persistMetadata(metadata: VaultPayload): Promise<void> {
    vaultPayloadSchema.parse(metadata);
    const file = this.keyManager.seal(metadata, this.vaultContext());
    await this.writer.writeAtomic(this.vaultFilePath, VaultFile.serialize(file));
    if (this.keyManager.unlocked) {
      this.metadata = metadata;
    }
  }

  private requireMetadata(): VaultPayload {
    if (!this.metadata || !this.keyManager.unlocked) {
      throw new Error('The vault is locked.');
    }
    return this.metadata;
  }

  private validateNewPassword(password: string): void {
    if (typeof password !== 'string' || password.length < 12 || password.length > 1024) {
      throw new Error('The master password must contain between 12 and 1024 characters.');
    }
  }

  private validateTitle(title: string): string {
    return noteSummarySchema.shape.title.parse(typeof title === 'string' ? title.trim() : '');
  }

  private normalizeLanguage(language: string | undefined, fallback: string): string {
    return SUPPORTED_LANGUAGES.find((supported) => supported === language) ?? fallback;
  }

  private toSummary(payload: NotePayload): NoteSummary {
    return {
      noteId: payload.noteId,
      title: payload.title,
      language: payload.language,
      createdAt: payload.createdAt,
      updatedAt: payload.updatedAt,
    };
  }

  private toDocument(payload: NotePayload): NoteDocument {
    return {
      ...this.toSummary(payload),
      body: payload.body,
      encoding: payload.encoding,
      lineEnding: payload.lineEnding,
      cursor: { ...payload.cursor },
      plainFileName: payload.plainFile ? basename(payload.plainFile.path) : null,
    };
  }

  private noteContext(noteId: string): string {
    return `note:${noteId}`;
  }

  private vaultContext(): string {
    return 'vault:index';
  }

  private get vaultFilePath(): string {
    return join(this.vaultDirectory, VAULT_FILE_NAME);
  }

  private noteFilePath(noteId: string): string {
    return join(this.vaultDirectory, `${noteId}.snp`);
  }
}
