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

export type LockRequestReason = 'idle' | 'os-lock' | 'blur';

export interface IdleLockSettings {
  idleTimeoutSeconds: number;
  lockOnBlur: boolean;
  blurDelaySeconds: number;
  lockOnOsLock: boolean;
  contentProtection: boolean;
}

export const DEFAULT_IDLE_LOCK_SETTINGS: Readonly<IdleLockSettings> = Object.freeze({
  idleTimeoutSeconds: 120,
  lockOnBlur: false,
  blurDelaySeconds: 30,
  lockOnOsLock: true,
  // Off by default: the locked view shows no note content, and remote desktop should see the banner.
  contentProtection: false,
});

export interface IdleLockCallbacks {
  onRequest(reason: LockRequestReason): void;
  onForce(reason: LockRequestReason): void;
  getSystemIdleSeconds(): number;
  subscribeOsLock(listener: () => void): () => void;
}

const IDLE_CHECK_INTERVAL_MS = 1_000;
const FORCE_LOCK_DELAY_MS = 5_000;

export class IdleLockService {
  private settings: IdleLockSettings = { ...DEFAULT_IDLE_LOCK_SETTINGS };
  private readonly unsubscribeOsLock: () => void;
  private idleTimer: ReturnType<typeof setInterval> | undefined;
  private forceTimer: ReturnType<typeof setTimeout> | undefined;
  private blurTimer: ReturnType<typeof setTimeout> | undefined;
  private lastActivityAt = Date.now();
  private unlocked = false;
  private pending = false;
  private disposed = false;

  constructor(private readonly callbacks: IdleLockCallbacks) {
    this.unsubscribeOsLock = callbacks.subscribeOsLock(() => {
      if (this.settings.lockOnOsLock) {
        this.requestLock('os-lock');
      }
    });
  }

  getSettings(): IdleLockSettings {
    return { ...this.settings };
  }

  setSettings(settings: IdleLockSettings): void {
    this.settings = { ...settings };
    if (!settings.lockOnBlur) {
      this.clearBlurTimer();
    }
  }

  notifyUnlocked(): void {
    if (this.disposed) {
      return;
    }

    this.clearTimers();
    this.unlocked = true;
    this.pending = false;
    this.lastActivityAt = Date.now();
    this.idleTimer = setInterval(() => this.checkIdle(), IDLE_CHECK_INTERVAL_MS);
  }

  notifyLocked(): void {
    this.clearTimers();
    this.unlocked = false;
    this.pending = false;
  }

  recordActivity(): void {
    this.lastActivityAt = Date.now();
  }

  windowBlurred(): void {
    if (!this.settings.lockOnBlur || !this.unlocked || this.pending || this.blurTimer !== undefined) {
      return;
    }

    const delayMs = Math.max(0, this.settings.blurDelaySeconds) * 1_000;
    this.blurTimer = setTimeout(() => {
      this.blurTimer = undefined;
      this.requestLock('blur');
    }, delayMs);
  }

  windowFocused(): void {
    this.clearBlurTimer();
    this.recordActivity();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    this.notifyLocked();
    this.unsubscribeOsLock();
  }

  private checkIdle(): void {
    if (!this.unlocked || this.pending) {
      return;
    }

    const appIdleSeconds = Math.max(0, (Date.now() - this.lastActivityAt) / 1_000);
    const systemIdleSeconds = Math.max(0, this.callbacks.getSystemIdleSeconds());
    if (Math.max(appIdleSeconds, systemIdleSeconds) >= this.settings.idleTimeoutSeconds) {
      this.requestLock('idle');
    }
  }

  private requestLock(reason: LockRequestReason): void {
    if (!this.unlocked || this.pending) {
      return;
    }

    this.pending = true;
    this.clearBlurTimer();
    this.forceTimer = setTimeout(() => {
      this.forceTimer = undefined;
      if (this.unlocked && this.pending) {
        this.callbacks.onForce(reason);
      }
    }, FORCE_LOCK_DELAY_MS);
    this.callbacks.onRequest(reason);
  }

  private clearBlurTimer(): void {
    if (this.blurTimer !== undefined) {
      clearTimeout(this.blurTimer);
      this.blurTimer = undefined;
    }
  }

  private clearTimers(): void {
    if (this.idleTimer !== undefined) {
      clearInterval(this.idleTimer);
      this.idleTimer = undefined;
    }
    if (this.forceTimer !== undefined) {
      clearTimeout(this.forceTimer);
      this.forceTimer = undefined;
    }
    this.clearBlurTimer();
  }
}
