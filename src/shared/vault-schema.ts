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

import { z } from 'zod';
import { VAULT_CIPHER, VAULT_FORMAT } from './constants';
import { ENCODING_IDS, LINE_ENDINGS } from './encodings';

const base64 = z.string().min(1).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Invalid base64 value');
const isoDate = z.string().datetime({ offset: true });

export const kdfParametersSchema = z.object({
  name: z.literal('argon2id'),
  memKiB: z.number().int().min(8),
  iterations: z.number().int().min(1),
  lanes: z.number().int().min(1),
  salt: base64,
});

export const wrappedDekSchema = z.object({
  nonce: base64,
  ciphertext: base64,
});

export const snpFileSchema = z.object({
  format: z.literal(VAULT_FORMAT),
  cipher: z.literal(VAULT_CIPHER),
  kdf: kdfParametersSchema,
  wrappedDek: wrappedDekSchema,
  payloadNonce: base64,
  payload: base64,
  createdAt: isoDate,
}).strict();

export const noteSummarySchema = z.object({
  noteId: z.uuid(),
  title: z.string().trim().min(1).max(255),
  language: z.string().min(1).max(100),
  createdAt: isoDate,
  updatedAt: isoDate,
}).strict();

// Public half of the recovery key pair. Kept inside the encrypted index, so it is authenticated by the
// vault key and cannot be swapped for someone else's key between password changes.
export const recoveryInfoSchema = z.object({
  publicKey: base64,
  createdAt: isoDate,
}).strict();

// File → Recent Files: the last ordinary files opened (or saved with Save As), newest first.
// Inside the encrypted index, so the paths are never on disk in clear text.
export const recentFileSchema = z.object({
  path: z.string().min(1).max(1024),
  noteId: z.uuid(),
}).strict();

export const vaultPayloadSchema = z.object({
  kind: z.literal('vault'),
  vaultId: z.uuid(),
  notes: z.array(noteSummarySchema),
  recentNoteIds: z.array(z.uuid()).max(20).default([]),
  recentFiles: z.array(recentFileSchema).max(10).default([]),
  recovery: recoveryInfoSchema.optional(),
}).strict();

// recovery.snp: the vault key sealed to the recovery public key. It must be readable without the
// master password, so it is the one vault file that is not encrypted with the vault key itself.
export const recoveryFileSchema = z.object({
  format: z.literal('snp1-recovery'),
  sealedDek: base64,
  createdAt: isoDate,
}).strict();

// pin.snp (encrypted with the vault key): the Argon2id salt and the public key derived from the PIN.
// It holds no copy of the vault key; that is sealed to the PIN key only in memory, at lock time.
export const pinRecordSchema = z.object({
  kind: z.literal('pin'),
  kdf: kdfParametersSchema,
  publicKey: base64,
  createdAt: isoDate,
}).strict();

export const cursorPositionSchema = z.object({
  line: z.number().int().nonnegative(),
  column: z.number().int().nonnegative(),
}).strict();

export const editorSessionSchema = z.object({
  openNoteIds: z.array(z.uuid()).max(100),
  activeNoteId: z.uuid().nullable(),
  cursors: z.record(z.uuid(), cursorPositionSchema),
  cleanShutdown: z.boolean(),
}).strict();

export const securitySettingsSchema = z.object({
  idleTimeoutSeconds: z.number().int().min(15).max(3600),
  lockOnBlur: z.boolean(),
  blurDelaySeconds: z.number().int().min(0).max(300),
  lockOnOsLock: z.boolean(),
  contentProtection: z.boolean(),
  // strict: no unencrypted copies can be written; normal: Save As plain file after confirmation
  exportPolicy: z.enum(['strict', 'normal']).default('strict'),
}).strict();

// The ordinary (unencrypted) file a note was opened from or saved to with Save As. Save writes back to it.
// Kept inside the encrypted note, so the path itself is never on disk in clear text.
export const plainFileSchema = z.object({
  path: z.string().min(1).max(1024),
  // When the user accepted the "this file is NOT encrypted" warning for this file; null = not yet.
  warnedAt: isoDate.nullable(),
}).strict();

export const notePayloadSchema = noteSummarySchema.extend({
  kind: z.literal('note'),
  body: z.string(),
  encoding: z.enum(ENCODING_IDS),
  lineEnding: z.enum(LINE_ENDINGS),
  cursor: cursorPositionSchema,
  plainFile: plainFileSchema.optional(),
}).strict();

export const exportAuditEntrySchema = z.object({
  at: isoDate,
  noteId: z.uuid(),
  fileType: z.string().max(32),
  encoding: z.enum(ENCODING_IDS),
  bytes: z.number().int().nonnegative(),
}).strict();

export const exportAuditSchema = z.object({
  kind: z.literal('export-audit'),
  entries: z.array(exportAuditEntrySchema).max(1000),
}).strict();

export type KdfParameters = z.infer<typeof kdfParametersSchema>;
export type WrappedDek = z.infer<typeof wrappedDekSchema>;
export type SnpFile = z.infer<typeof snpFileSchema>;
export type VaultPayload = z.infer<typeof vaultPayloadSchema>;
export type NotePayload = z.infer<typeof notePayloadSchema>;
export type PlainFileInfo = z.infer<typeof plainFileSchema>;
export type RecentFile = z.infer<typeof recentFileSchema>;
export type EditorSessionPayload = z.infer<typeof editorSessionSchema>;
export type RecoveryInfo = z.infer<typeof recoveryInfoSchema>;
export type RecoveryFile = z.infer<typeof recoveryFileSchema>;
export type PinRecord = z.infer<typeof pinRecordSchema>;
export type ExportAuditEntry = z.infer<typeof exportAuditEntrySchema>;
