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

// Recovery keys: 25 random bytes (200 bits) written as 40 Crockford Base32 characters in 8 groups of 5,
// for example 7KQ2M-....  Crockford's alphabet has no I, L, O or U, and reading treats O as 0 and I/L as 1,
// so a key copied by hand is forgiving about those look-alike letters. Case, spaces and dashes are ignored.

export const RECOVERY_SECRET_BYTES = 25;
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = (RECOVERY_SECRET_BYTES * 8) / 5;

export function formatRecoveryCode(secret: Buffer): string {
  if (secret.length !== RECOVERY_SECRET_BYTES) {
    throw new Error('Invalid recovery secret length.');
  }
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of secret) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  return output.match(/.{5}/g)!.join('-');
}

export function parseRecoveryCode(code: string): Buffer {
  const cleaned = code.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (cleaned.length !== CODE_LENGTH) {
    throw new Error(`A recovery key has ${CODE_LENGTH} letters and digits (8 groups of 5). Check that you typed all of it.`);
  }
  const secret = Buffer.alloc(RECOVERY_SECRET_BYTES);
  let bits = 0;
  let value = 0;
  let index = 0;
  for (const character of cleaned) {
    const digit = ALPHABET.indexOf(character);
    if (digit < 0) {
      throw new Error(`The recovery key contains "${character}", which is not used in recovery keys.`);
    }
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      secret[index] = (value >>> (bits - 8)) & 255;
      index += 1;
      bits -= 8;
      value &= (1 << bits) - 1;
    }
  }
  return secret;
}
