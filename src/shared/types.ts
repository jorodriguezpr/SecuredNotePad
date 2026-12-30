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

import type { EncodingId, LineEnding } from './encodings';

export interface VaultState {
  initialized: boolean;
  unlocked: boolean;
  // Locked, and the PIN can open it (the app has stayed open since the master password was entered).
  pinUnlock: boolean;
  pinAttemptsLeft: number;
  // A recovery key exists, so "Forgot password?" can be offered on the lock screen.
  recoveryAvailable: boolean;
}

export interface KeyStatus {
  pinEnabled: boolean;
  recoveryKeyCreatedAt: string | null;
}

export interface RecoveryKeyResult {
  recoveryKey: string;
  createdAt: string;
}

export interface NoteSummary {
  noteId: string;
  title: string;
  language: string;
  createdAt: string;
  updatedAt: string;
}

export interface NoteDocument extends NoteSummary {
  body: string;
  encoding: EncodingId;
  lineEnding: LineEnding;
  cursor: {
    line: number;
    column: number;
  };
  // Name (not the path) of the unencrypted file Save writes back to; null for vault-only notes.
  plainFileName: string | null;
}

export interface CreateNoteInput {
  title: string;
  body?: string | undefined;
  language?: string | undefined;
  encoding?: EncodingId | undefined;
  lineEnding?: LineEnding | undefined;
  // Main process only (Open): the file the note came from. The renderer's IPC schema does not accept it.
  plainFilePath?: string | undefined;
}

export interface SaveNoteInput {
  noteId: string;
  title: string;
  body: string;
  language?: string | undefined;
  encoding?: EncodingId | undefined;
  lineEnding?: LineEnding | undefined;
  cursor?: CursorPosition | undefined;
}

export interface CursorPosition {
  line: number;
  column: number;
}

export interface EditorSession {
  openNoteIds: string[];
  activeNoteId: string | null;
  cursors: Record<string, CursorPosition>;
  cleanShutdown: boolean;
}

export interface SearchInput {
  query: string;
  caseSensitive: boolean;
  useRegex: boolean;
}

export interface SecuritySettings {
  idleTimeoutSeconds: number;
  lockOnBlur: boolean;
  blurDelaySeconds: number;
  lockOnOsLock: boolean;
  contentProtection: boolean;
  exportPolicy: 'strict' | 'normal';
}

export interface OpenFilesResult {
  notes: NoteDocument[];
  errors: string[];
}

export interface RecentFileOpenResult extends OpenFilesResult {
  // The note is already open in a tab: bring that tab forward instead.
  activateNoteId: string | null;
}

export interface ExportPlaintextInput {
  noteId: string;
  encoding: EncodingId;
  lineEnding: LineEnding;
}

export interface ExportPlaintextResult {
  fileName: string;
  bytes: number;
  unrepresentable: number;
}

export interface ConvertTextInput {
  text: string;
  encoding: EncodingId;
}

export interface ConvertTextResult {
  text: string;
  unrepresentable: number;
}

export interface ReinterpretTextInput {
  text: string;
  from: EncodingId;
  to: EncodingId;
}

export interface MenuState {
  hasDocument: boolean;
  encoding: EncodingId | null;
  lineEnding: LineEnding | null;
  wrap: boolean;
  documentList: boolean;
}

export type SecurityLockReason = 'idle' | 'os-lock' | 'blur';

export interface SearchResult {
  noteId: string;
  title: string;
  line: number;
  column: number;
  preview: string;
  matchLength: number;
}

export interface SecuredNotePadApi {
  getVaultState(): Promise<VaultState>;
  initializeVault(password: string): Promise<VaultState>;
  unlockVault(password: string): Promise<VaultState>;
  lockVault(requirePassword?: boolean): Promise<VaultState>;
  unlockWithPin(pin: string): Promise<VaultState>;
  resetWithRecoveryKey(recoveryKey: string, newPassword: string): Promise<VaultState>;
  getKeyStatus(): Promise<KeyStatus>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  setPin(password: string, pin: string): Promise<void>;
  removePin(): Promise<void>;
  createRecoveryKey(password: string): Promise<RecoveryKeyResult>;
  removeRecoveryKey(password: string): Promise<void>;
  listNotes(): Promise<NoteSummary[]>;
  createNote(input: CreateNoteInput): Promise<NoteDocument>;
  saveNote(input: SaveNoteInput): Promise<NoteSummary>;
  openNote(noteId: string): Promise<NoteDocument>;
  listRecentNotes(): Promise<NoteSummary[]>;
  openFiles(): Promise<OpenFilesResult>;
  exportPlaintext(input: ExportPlaintextInput): Promise<ExportPlaintextResult | null>;
  // Save a note opened from (or saved to) an ordinary file back to that file, unencrypted.
  savePlainFile(input: ExportPlaintextInput): Promise<ExportPlaintextResult | null>;
  // File → Recent Files (the paths stay in the main process; entries are addressed by number).
  openRecentFile(index: number, openNoteIds: string[]): Promise<RecentFileOpenResult>;
  clearRecentFiles(): Promise<void>;
  convertText(input: ConvertTextInput): Promise<ConvertTextResult>;
  reinterpretText(input: ReinterpretTextInput): Promise<string>;
  updateMenuState(state: MenuState): void;
  searchNotes(input: SearchInput): Promise<SearchResult[]>;
  getSession(): Promise<EditorSession | null>;
  saveSession(session: EditorSession): Promise<void>;
  onFlushAndClose(callback: () => void): () => void;
  finishClose(): void;
  reportActivity(): void;
  onSecurityLock(callback: (reason: SecurityLockReason) => void): () => void;
  onMenuAction(callback: (action: string) => void): () => void;
  clickMenuItem(menuItemId: string): void;
  getSecuritySettings(): Promise<SecuritySettings>;
  saveSecuritySettings(settings: SecuritySettings): Promise<SecuritySettings>;
}
