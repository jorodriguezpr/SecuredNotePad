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

import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, RENDERER_EVENTS } from '../shared/constants';
import type {
  ConvertTextInput,
  CreateNoteInput,
  ExportPlaintextInput,
  MenuState,
  ReinterpretTextInput,
  EditorSession,
  SaveNoteInput,
  SearchInput,
  SecuredNotePadApi,
  SecurityLockReason,
  SecuritySettings,
} from '../shared/types';

const api: SecuredNotePadApi = {
  getVaultState: () => ipcRenderer.invoke(IPC_CHANNELS.getState),
  initializeVault: (password: string) => ipcRenderer.invoke(IPC_CHANNELS.initialize, password),
  unlockVault: (password: string) => ipcRenderer.invoke(IPC_CHANNELS.unlock, password),
  lockVault: (requirePassword?: boolean) => ipcRenderer.invoke(IPC_CHANNELS.lock, requirePassword ?? false),
  unlockWithPin: (pin: string) => ipcRenderer.invoke(IPC_CHANNELS.unlockWithPin, pin),
  resetWithRecoveryKey: (recoveryKey: string, newPassword: string) => ipcRenderer.invoke(IPC_CHANNELS.resetWithRecoveryKey, recoveryKey, newPassword),
  getKeyStatus: () => ipcRenderer.invoke(IPC_CHANNELS.getKeyStatus),
  changePassword: (currentPassword: string, newPassword: string) => ipcRenderer.invoke(IPC_CHANNELS.changePassword, currentPassword, newPassword),
  setPin: (password: string, pin: string) => ipcRenderer.invoke(IPC_CHANNELS.setPin, password, pin),
  removePin: () => ipcRenderer.invoke(IPC_CHANNELS.removePin),
  createRecoveryKey: (password: string) => ipcRenderer.invoke(IPC_CHANNELS.createRecoveryKey, password),
  removeRecoveryKey: (password: string) => ipcRenderer.invoke(IPC_CHANNELS.removeRecoveryKey, password),
  listNotes: () => ipcRenderer.invoke(IPC_CHANNELS.listNotes),
  createNote: (input: CreateNoteInput) => ipcRenderer.invoke(IPC_CHANNELS.createNote, input),
  saveNote: (input: SaveNoteInput) => ipcRenderer.invoke(IPC_CHANNELS.saveNote, input),
  openNote: (noteId: string) => ipcRenderer.invoke(IPC_CHANNELS.openNote, noteId),
  listRecentNotes: () => ipcRenderer.invoke(IPC_CHANNELS.listRecentNotes),
  openFiles: () => ipcRenderer.invoke(IPC_CHANNELS.importPlaintext),
  exportPlaintext: (input: ExportPlaintextInput) => ipcRenderer.invoke(IPC_CHANNELS.exportPlaintext, input),
  savePlainFile: (input: ExportPlaintextInput) => ipcRenderer.invoke(IPC_CHANNELS.savePlainFile, input),
  openRecentFile: (index: number, openNoteIds: string[]) => ipcRenderer.invoke(IPC_CHANNELS.openRecentFile, index, openNoteIds),
  clearRecentFiles: () => ipcRenderer.invoke(IPC_CHANNELS.clearRecentFiles),
  convertText: (input: ConvertTextInput) => ipcRenderer.invoke(IPC_CHANNELS.convertText, input),
  reinterpretText: (input: ReinterpretTextInput) => ipcRenderer.invoke(IPC_CHANNELS.reinterpretText, input),
  updateMenuState: (state: MenuState) => ipcRenderer.send(IPC_CHANNELS.menuState, state),
  searchNotes: (input: SearchInput) => ipcRenderer.invoke(IPC_CHANNELS.searchNotes, input),
  getSession: () => ipcRenderer.invoke(IPC_CHANNELS.getSession),
  saveSession: (session: EditorSession) => ipcRenderer.invoke(IPC_CHANNELS.saveSession, session),
  onFlushAndClose: (callback: () => void) => {
    const listener = (): void => callback();
    ipcRenderer.on(RENDERER_EVENTS.flushAndClose, listener);
    return () => ipcRenderer.removeListener(RENDERER_EVENTS.flushAndClose, listener);
  },
  finishClose: () => ipcRenderer.send(IPC_CHANNELS.closeReady),
  reportActivity: () => ipcRenderer.send(IPC_CHANNELS.activity),
  onSecurityLock: (callback: (reason: SecurityLockReason) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, reason: SecurityLockReason): void => callback(reason);
    ipcRenderer.on(RENDERER_EVENTS.securityLock, listener);
    return () => ipcRenderer.removeListener(RENDERER_EVENTS.securityLock, listener);
  },
  onMenuAction: (callback: (action: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, action: string): void => callback(action);
    ipcRenderer.on(RENDERER_EVENTS.menuAction, listener);
    return () => ipcRenderer.removeListener(RENDERER_EVENTS.menuAction, listener);
  },
  clickMenuItem: (menuItemId: string) => ipcRenderer.send(IPC_CHANNELS.menuClick, menuItemId),
  getSecuritySettings: () => ipcRenderer.invoke(IPC_CHANNELS.getSecuritySettings),
  saveSecuritySettings: (settings: SecuritySettings) => ipcRenderer.invoke(IPC_CHANNELS.saveSecuritySettings, settings),
};

contextBridge.exposeInMainWorld('securedNotePad', api);
