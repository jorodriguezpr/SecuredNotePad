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

export const VAULT_FORMAT = 'snp1' as const;
export const VAULT_CIPHER = 'xchacha20-poly1305' as const;
export const VAULT_FILE_NAME = 'vault.snp';
export const RECOVERY_FILE_NAME = 'recovery.snp';
export const PIN_FILE_NAME = 'pin.snp';
export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 64;
// Wrong PINs allowed after one lock before the master password is required.
export const PIN_ATTEMPTS = 5;
export const DEFAULT_BACKUP_COUNT = 3;

export const DEFAULT_KDF_PARAMETERS = {
  memKiB: 65_536,
  iterations: 3,
  lanes: 2,
} as const;

export const IPC_CHANNELS = {
  getState: 'vault:get-state',
  initialize: 'vault:initialize',
  unlock: 'vault:unlock',
  lock: 'vault:lock',
  listNotes: 'notes:list',
  createNote: 'notes:create',
  saveNote: 'notes:save',
  openNote: 'notes:open',
  listRecentNotes: 'notes:list-recent',
  importPlaintext: 'notes:import-plaintext',
  searchNotes: 'notes:search',
  getSession: 'session:get',
  saveSession: 'session:save',
  closeReady: 'app:close-ready',
  activity: 'security:activity',
  getSecuritySettings: 'security:get-settings',
  saveSecuritySettings: 'security:save-settings',
  menuClick: 'menu:click',
  menuState: 'menu:update-state',
  exportPlaintext: 'notes:export-plaintext',
  savePlainFile: 'notes:save-plain-file',
  openRecentFile: 'files:open-recent',
  clearRecentFiles: 'files:clear-recent',
  convertText: 'text:convert',
  reinterpretText: 'text:reinterpret',
  unlockWithPin: 'vault:unlock-pin',
  resetWithRecoveryKey: 'vault:reset-with-recovery-key',
  getKeyStatus: 'keys:get-status',
  changePassword: 'keys:change-password',
  setPin: 'keys:set-pin',
  removePin: 'keys:remove-pin',
  createRecoveryKey: 'keys:create-recovery-key',
  removeRecoveryKey: 'keys:remove-recovery-key',
} as const;

export const RENDERER_EVENTS = {
  flushAndClose: 'app:flush-and-close',
  securityLock: 'security:lock-requested',
  menuAction: 'menu:action',
} as const;

export const DEFAULT_SECURITY_SETTINGS = {
  idleTimeoutSeconds: 120,
  lockOnBlur: false,
  blurDelaySeconds: 30,
  lockOnOsLock: true,
  // Off by default for new vaults; existing vaults keep their saved choice.
  contentProtection: false,
  // New vaults allow unencrypted files (with a warning); Strict blocks them.
  exportPolicy: 'normal',
} as const;

// Largest text accepted over IPC for encoding work and the largest file the Open dialog reads.
export const MAX_TEXT_BYTES = 10 * 1024 * 1024;
