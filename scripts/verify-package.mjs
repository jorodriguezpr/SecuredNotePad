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
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractFile, listPackage } from '@electron/asar';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const unpackedArgument = process.argv[2] || 'release/win-unpacked';
const platform = process.argv[3] || (unpackedArgument.includes('linux') ? 'linux' : 'win32');
const unpackedDirectory = resolve(root, unpackedArgument);
const archive = join(unpackedDirectory, 'resources', 'app.asar');
assert.ok(existsSync(archive), `Missing application archive: ${archive}`);

const entries = listPackage(archive).map((entry) => entry.replace(/^[/\\]/, '').replaceAll('\\', '/'));
for (const required of ['out/main/index.js', 'out/preload/index.js', 'out/renderer/index.html', 'package.json', 'THIRD_PARTY_NOTICES.md']) {
  assert.ok(entries.includes(required), `Package is missing ${required}`);
}

const html = extractFile(archive, join('out', 'renderer', 'index.html')).toString('utf8');
assert.ok(html.includes("default-src 'self'"), 'CSP default-src is missing.');
assert.ok(html.includes("connect-src 'none'"), 'Network connections are not disabled by CSP.');
assert.ok(html.includes("object-src 'none'"), 'CSP object-src is missing.');

const packageJson = JSON.parse(extractFile(archive, join('package.json')).toString('utf8'));
assert.equal(packageJson.main, './out/main/index.js');
assert.ok(!packageJson.devDependencies, 'Development dependencies must not be packaged.');

const nativeBinding = platform === 'linux'
  ? 'node_modules/argon2/prebuilds/linux-x64/argon2.glibc.node'
  : 'node_modules/argon2/prebuilds/win32-x64/argon2.glibc.node';
const unpackedBinding = join(unpackedDirectory, 'resources', 'app.asar.unpacked', nativeBinding);
assert.ok(existsSync(unpackedBinding), `Native Argon2 binding is missing: ${unpackedBinding}`);

const windowSource = await readFile(resolve(root, 'src/main/windows.ts'), 'utf8');
for (const required of ['contextIsolation: true', 'nodeIntegration: false', 'sandbox: true', 'webSecurity: true', 'allowRunningInsecureContent: false', 'devTools: !app.isPackaged']) {
  assert.ok(windowSource.includes(required), `Window hardening setting is missing: ${required}`);
}
console.log(`Package verification passed: ${unpackedArgument}`);
console.log(`Archive entries: ${entries.length}; native Argon2 binding verified for ${platform}.`);
