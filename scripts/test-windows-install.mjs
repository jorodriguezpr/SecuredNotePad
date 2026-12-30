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

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const releaseDirectory = resolve(root, 'release');
const installerName = (await readdir(releaseDirectory)).find((name) => /^SecuredNotePad-Setup-.*-x64\.exe$/.test(name));
assert.ok(installerName, 'Windows NSIS installer was not found. Run npm run dist:win first.');
const installer = join(releaseDirectory, installerName);
const installDirectory = join(tmpdir(), `securednotepad-install-${randomUUID()}`);
const installedExecutable = join(installDirectory, 'SecuredNotePad.exe');
let uninstalled = false;

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', timeout: 120_000, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status}`);
}

function uninstall() {
  if (uninstalled || !existsSync(installDirectory)) return;
  const uninstaller = join(installDirectory, 'Uninstall SecuredNotePad.exe');
  if (existsSync(uninstaller)) {
    spawnSync(uninstaller, ['/S'], { stdio: 'inherit', timeout: 60_000 });
  }
  uninstalled = true;
}

try {
  console.log(`Installing ${installerName} into an isolated directory.`);
  run(installer, ['/S', `/D=${installDirectory}`]);
  assert.ok(existsSync(installedExecutable), 'Installed SecuredNotePad.exe was not found.');

  const env = { ...process.env, SECUREDNOTEPAD_EXECUTABLE: installedExecutable };
  run(process.execPath, ['tests/electron-editor-smoke.cjs'], { cwd: root, env });
  run(process.execPath, ['tests/electron-lock-smoke.cjs'], { cwd: root, env });
  uninstall();
  await rm(installDirectory, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  console.log('Windows install, installed-application security tests and uninstall passed.');
} finally {
  uninstall();
  await rm(installDirectory, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch(() => undefined);
}
