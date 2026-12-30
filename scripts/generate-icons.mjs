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

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const svg = await readFile(resolve(root, 'assets/icon.svg'));
await mkdir(resolve(root, 'assets'), { recursive: true });
await sharp(svg, { density: 300 })
  .resize(512, 512)
  .png({ compressionLevel: 9 })
  .toFile(resolve(root, 'assets/icon.png'));

const metadata = await sharp(resolve(root, 'assets/icon.png')).metadata();
if (metadata.width !== 512 || metadata.height !== 512) {
  throw new Error('Application icon generation failed.');
}
console.log('Generated assets/icon.png (512x512).');
