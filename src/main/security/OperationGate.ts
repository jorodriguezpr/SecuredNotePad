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

// Keeps vault work from overlapping a key change: ordinary operations (saving, reading, locking) may run
// together, but a password change or recovery-key change runs alone. Without this, an autosave arriving while
// the vault is being re-encrypted could land in the old folder and be lost, or a lock could wipe the key halfway.
export class OperationGate {
  private shared = 0;
  private exclusiveRunning = false;
  private waiting: Array<() => void> = [];

  public async run<T>(operation: () => Promise<T> | T): Promise<T> {
    while (this.exclusiveRunning) {
      await this.wait();
    }
    this.shared += 1;
    try {
      return await operation();
    } finally {
      this.shared -= 1;
      this.wake();
    }
  }

  public async runExclusive<T>(operation: () => Promise<T>): Promise<T> {
    while (this.exclusiveRunning || this.shared > 0) {
      await this.wait();
    }
    this.exclusiveRunning = true;
    try {
      return await operation();
    } finally {
      this.exclusiveRunning = false;
      this.wake();
    }
  }

  private wait(): Promise<void> {
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  private wake(): void {
    const waiting = this.waiting;
    this.waiting = [];
    for (const resolve of waiting) resolve();
  }
}
