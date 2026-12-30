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

import { BrowserWindow, ipcMain } from 'electron';
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { IPC_CHANNELS, MAX_TEXT_BYTES, PIN_MAX_LENGTH } from '../shared/constants';
import { ENCODING_IDS, LINE_ENDINGS } from '../shared/encodings';
import { SUPPORTED_LANGUAGES } from '../shared/languages';
import { cursorPositionSchema, editorSessionSchema, securitySettingsSchema } from '../shared/vault-schema';
import type { KeyStatus, RecoveryKeyResult, SecuritySettings, VaultState } from '../shared/types';
import { assertTrustedSender } from './ipcSecurity';
import type { OperationGate } from './security/OperationGate';
import { refreshRecentFilesMenu, updateMenuState } from './menu';
import { convertText, reinterpretText } from './text/TextCodec';
import type { ExportService } from './vault/ExportService';
import type { ImportService } from './vault/ImportService';
import type { SearchService } from './vault/SearchService';
import type { SecuritySettingsService } from './vault/SecuritySettingsService';
import type { SessionService } from './vault/SessionService';
import type { VaultService } from './vault/VaultService';

let gate: OperationGate | null = null;

// Every request runs through the gate; key changes (exclusive) wait for the others and run alone.
function handle(
  channel: string,
  listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
  exclusive = false,
): void {
  ipcMain.handle(channel, (event, ...args) => {
    assertTrustedSender(event.sender);
    const current = gate;
    if (!current) {
      throw new Error('The application is not ready.');
    }
    return exclusive
      ? current.runExclusive(async () => listener(event, ...args))
      : current.run(() => listener(event, ...args));
  });
}

function on(channel: string, listener: (event: IpcMainEvent, ...args: unknown[]) => void): void {
  ipcMain.on(channel, (event, ...args) => {
    assertTrustedSender(event.sender);
    listener(event, ...args);
  });
}

const textSchema = z.string().max(MAX_TEXT_BYTES);
const encodingSchema = z.enum(ENCODING_IDS);
const lineEndingSchema = z.enum(LINE_ENDINGS);
const passwordSchema = z.string().min(1).max(1024);
const pinSchema = z.string().min(1).max(PIN_MAX_LENGTH);
const recoveryKeySchema = z.string().min(1).max(200);
const createNoteSchema = z.object({
  title: z.string().max(255),
  body: z.string().optional(),
  language: z.enum(SUPPORTED_LANGUAGES).optional(),
  encoding: encodingSchema.optional(),
  lineEnding: lineEndingSchema.optional(),
}).strict();
const saveNoteSchema = z.object({
  noteId: z.uuid(),
  title: z.string().max(255),
  body: z.string(),
  language: z.enum(SUPPORTED_LANGUAGES).optional(),
  encoding: encodingSchema.optional(),
  lineEnding: lineEndingSchema.optional(),
  cursor: cursorPositionSchema.optional(),
}).strict();
const exportSchema = z.object({
  noteId: z.uuid(),
  encoding: encodingSchema,
  lineEnding: lineEndingSchema,
}).strict();
const convertSchema = z.object({ text: textSchema, encoding: encodingSchema }).strict();
const reinterpretSchema = z.object({ text: textSchema, from: encodingSchema, to: encodingSchema }).strict();
const menuStateSchema = z.object({
  hasDocument: z.boolean(),
  encoding: encodingSchema.nullable(),
  lineEnding: lineEndingSchema.nullable(),
  wrap: z.boolean(),
  documentList: z.boolean(),
}).strict();
const searchSchema = z.object({
  query: z.string().max(500),
  caseSensitive: z.boolean(),
  useRegex: z.boolean(),
}).strict();

interface IpcServices {
  gate: OperationGate;
  getState(): Promise<VaultState>;
  unlockWithPin(pin: string): Promise<VaultState>;
  resetWithRecoveryKey(recoveryKey: string, newPassword: string): Promise<VaultState>;
  getKeyStatus(): Promise<KeyStatus>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  setPin(password: string, pin: string): Promise<void>;
  removePin(): Promise<void>;
  createRecoveryKey(password: string): Promise<RecoveryKeyResult>;
  removeRecoveryKey(password: string): Promise<void>;
  vault: VaultService;
  sessions: SessionService;
  search: SearchService;
  importService: ImportService;
  exportService: ExportService;
  securitySettings: SecuritySettingsService;
  initializeVault(password: string): Promise<VaultState>;
  unlockVault(password: string): Promise<VaultState>;
  lockVault(requirePassword: boolean): Promise<VaultState>;
  recordActivity(): void;
  applySecuritySettings(settings: SecuritySettings): Promise<SecuritySettings>;
}

export function registerIpcHandlers(services: IpcServices): void {
  const {
    vault,
    sessions,
    search,
    importService,
    exportService,
    securitySettings,
    initializeVault,
    unlockVault,
    lockVault,
    recordActivity,
    applySecuritySettings,
  } = services;
  gate = services.gate;
  handle(IPC_CHANNELS.getState, () => services.getState());
  handle(IPC_CHANNELS.unlockWithPin, (_event, pin: unknown) => services.unlockWithPin(pinSchema.parse(pin)));
  handle(IPC_CHANNELS.resetWithRecoveryKey, (_event, recoveryKey: unknown, newPassword: unknown) => {
    return services.resetWithRecoveryKey(recoveryKeySchema.parse(recoveryKey), passwordSchema.parse(newPassword));
  }, true);
  handle(IPC_CHANNELS.getKeyStatus, () => services.getKeyStatus());
  handle(IPC_CHANNELS.changePassword, (_event, current: unknown, next: unknown) => {
    return services.changePassword(passwordSchema.parse(current), passwordSchema.parse(next));
  }, true);
  handle(IPC_CHANNELS.setPin, (_event, password: unknown, pin: unknown) => {
    return services.setPin(passwordSchema.parse(password), pinSchema.parse(pin));
  });
  handle(IPC_CHANNELS.removePin, () => services.removePin());
  handle(IPC_CHANNELS.createRecoveryKey, (_event, password: unknown) => {
    return services.createRecoveryKey(passwordSchema.parse(password));
  }, true);
  handle(IPC_CHANNELS.removeRecoveryKey, (_event, password: unknown) => {
    return services.removeRecoveryKey(passwordSchema.parse(password));
  }, true);
  handle(IPC_CHANNELS.initialize, (_event, password: unknown) => {
    return initializeVault(passwordSchema.parse(password));
  });
  handle(IPC_CHANNELS.unlock, (_event, password: unknown) => {
    return unlockVault(passwordSchema.parse(password));
  });
  handle(IPC_CHANNELS.lock, (_event, requirePassword: unknown) => lockVault(z.boolean().optional().parse(requirePassword) ?? false));
  on(IPC_CHANNELS.activity, () => recordActivity());
  handle(IPC_CHANNELS.getSecuritySettings, () => securitySettings.load());
  handle(IPC_CHANNELS.saveSecuritySettings, (_event, settings: unknown) => {
    return applySecuritySettings(securitySettingsSchema.parse(settings));
  });
  handle(IPC_CHANNELS.listNotes, () => vault.listNotes());
  handle(IPC_CHANNELS.listRecentNotes, () => vault.listRecentNotes());
  handle(IPC_CHANNELS.createNote, (_event, input: unknown) => {
    return vault.createNote(createNoteSchema.parse(input));
  });
  handle(IPC_CHANNELS.saveNote, (_event, input: unknown) => {
    return vault.saveNote(saveNoteSchema.parse(input));
  });
  handle(IPC_CHANNELS.openNote, (_event, noteId: unknown) => {
    return vault.openNote(z.uuid().parse(noteId));
  });
  handle(IPC_CHANNELS.importPlaintext, async (event) => {
    const result = await importService.openFiles(BrowserWindow.fromWebContents(event.sender));
    refreshRecentFilesMenu();
    return result;
  });
  handle(IPC_CHANNELS.exportPlaintext, async (event, input: unknown) => {
    const result = await exportService.exportPlaintext(BrowserWindow.fromWebContents(event.sender), exportSchema.parse(input));
    refreshRecentFilesMenu();
    return result;
  });
  handle(IPC_CHANNELS.openRecentFile, async (event, index: unknown, openNoteIds: unknown) => {
    try {
      return await importService.openRecentFile(
        BrowserWindow.fromWebContents(event.sender),
        z.number().int().min(0).max(9).parse(index),
        z.array(z.uuid()).max(100).parse(openNoteIds),
      );
    } finally {
      refreshRecentFilesMenu();
    }
  });
  handle(IPC_CHANNELS.clearRecentFiles, async () => {
    await vault.clearRecentFiles();
    refreshRecentFilesMenu();
  });
  handle(IPC_CHANNELS.savePlainFile, (event, input: unknown) => {
    return exportService.savePlainFile(BrowserWindow.fromWebContents(event.sender), exportSchema.parse(input));
  });
  handle(IPC_CHANNELS.convertText, (_event, input: unknown) => {
    const { text, encoding } = convertSchema.parse(input);
    return convertText(text, encoding);
  });
  handle(IPC_CHANNELS.reinterpretText, (_event, input: unknown) => {
    const { text, from, to } = reinterpretSchema.parse(input);
    return reinterpretText(text, from, to);
  });
  on(IPC_CHANNELS.menuState, (event, state: unknown) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (window) {
      updateMenuState(window, menuStateSchema.parse(state));
    }
  });
  handle(IPC_CHANNELS.searchNotes, (_event, input: unknown) => {
    return search.search(searchSchema.parse(input));
  });
  handle(IPC_CHANNELS.getSession, async () => {
    const session = await sessions.load();
    return session ? vault.sanitizeSession(session) : null;
  });
  handle(IPC_CHANNELS.saveSession, (_event, session: unknown) => {
    const validated = editorSessionSchema.parse(session);
    return sessions.save(vault.sanitizeSession(validated));
  });
}
