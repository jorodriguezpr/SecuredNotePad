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

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import checker from 'license-checker';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const packages = await new Promise((resolvePromise, reject) => {
  checker.init({ start: root, production: true }, (error, result) => {
    if (error) reject(error);
    else resolvePromise(result);
  });
});

const sections = ['# Third-Party Notices', '', 'SecuredNotePad includes the following production dependencies. Development-only packaging and test tools are not included in the application package.', ''];
for (const [packageName, details] of Object.entries(packages).sort(([left], [right]) => left.localeCompare(right))) {
  sections.push(`## ${packageName}`, '', `- License: ${details.licenses || 'See package metadata'}`);
  if (details.repository) sections.push(`- Repository: ${details.repository}`);
  sections.push('');
  if (details.licenseFile) {
    try {
      sections.push('```text', await readFile(details.licenseFile, 'utf8'), '```', '');
    } catch {
      sections.push('License text is available from the package repository.', '');
    }
  }
}
await writeFile(resolve(root, 'THIRD_PARTY_NOTICES.md'), `${sections.join('\n')}\n`, 'utf8');
console.log(`Generated THIRD_PARTY_NOTICES.md for ${Object.keys(packages).length} production packages.`);
