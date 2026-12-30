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

const MAX_RETRY_DELAY_SECONDS = 30;

export class UnlockThrottleService {
  private consecutiveFailures = 0;
  private retryAtValue: number | null = null;

  assertAllowed(): void {
    if (this.retryAtValue === null) {
      return;
    }

    const remainingMs = this.retryAtValue - Date.now();
    if (remainingMs <= 0) {
      this.retryAtValue = null;
      return;
    }

    const remainingSeconds = Math.ceil(remainingMs / 1_000);
    const unit = remainingSeconds === 1 ? 'second' : 'seconds';
    throw new Error(`Too many failed unlock attempts. Try again in ${remainingSeconds} ${unit}.`);
  }

  recordFailure(): number {
    const delaySeconds = Math.min(MAX_RETRY_DELAY_SECONDS, 2 ** this.consecutiveFailures);
    this.consecutiveFailures += 1;
    this.retryAtValue = Date.now() + delaySeconds * 1_000;
    return delaySeconds;
  }

  reset(): void {
    this.consecutiveFailures = 0;
    this.retryAtValue = null;
  }

  get retryAt(): number | null {
    return this.retryAtValue;
  }
}
