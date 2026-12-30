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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_IDLE_LOCK_SETTINGS,
  IdleLockService,
  type IdleLockSettings,
} from '../src/main/security/IdleLockService';
import { UnlockThrottleService } from '../src/main/security/UnlockThrottleService';

const services: IdleLockService[] = [];

function createIdleLockService(overrides: Partial<IdleLockSettings> = {}) {
  const onRequest = vi.fn();
  const onForce = vi.fn();
  let osLockListener: (() => void) | undefined;
  let systemIdleSeconds = 0;
  const unsubscribeOsLock = vi.fn(() => {
    osLockListener = undefined;
  });
  const subscribeOsLock = vi.fn((listener: () => void) => {
    osLockListener = listener;
    return unsubscribeOsLock;
  });
  const service = new IdleLockService({
    onRequest,
    onForce,
    getSystemIdleSeconds: () => systemIdleSeconds,
    subscribeOsLock,
  });
  service.setSettings({ ...DEFAULT_IDLE_LOCK_SETTINGS, ...overrides });
  services.push(service);

  return {
    service,
    onRequest,
    onForce,
    subscribeOsLock,
    unsubscribeOsLock,
    fireOsLock: () => osLockListener?.(),
    setSystemIdleSeconds: (seconds: number) => {
      systemIdleSeconds = seconds;
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
});

afterEach(() => {
  for (const service of services) {
    service.dispose();
  }
  services.length = 0;
  vi.useRealTimers();
});

describe('IdleLockService', () => {
  it('returns independent settings copies', () => {
    const { service } = createIdleLockService();
    const settings = service.getSettings();
    settings.idleTimeoutSeconds = 1;

    expect(service.getSettings()).toEqual(DEFAULT_IDLE_LOCK_SETTINGS);
  });

  it('requests an idle lock when system idle time reaches the timeout', () => {
    const { service, onRequest, setSystemIdleSeconds } = createIdleLockService();
    setSystemIdleSeconds(120);
    service.notifyUnlocked();

    vi.advanceTimersByTime(999);
    expect(onRequest).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onRequest).toHaveBeenCalledOnce();
    expect(onRequest).toHaveBeenCalledWith('idle');
  });

  it('does not request the same pending lock repeatedly', () => {
    const { service, onRequest, onForce } = createIdleLockService();
    service.notifyUnlocked();

    vi.advanceTimersByTime(120_000);
    vi.advanceTimersByTime(30_000);

    expect(onRequest).toHaveBeenCalledOnce();
    expect(onForce).toHaveBeenCalledOnce();
  });

  it('forces a pending lock after five seconds only once', () => {
    const { service, onRequest, onForce } = createIdleLockService();
    service.notifyUnlocked();
    vi.advanceTimersByTime(120_000);
    expect(onRequest).toHaveBeenCalledWith('idle');

    vi.advanceTimersByTime(4_999);
    expect(onForce).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onForce).toHaveBeenCalledWith('idle');
    vi.advanceTimersByTime(20_000);
    expect(onForce).toHaveBeenCalledOnce();
  });

  it('resets app inactivity on activity without cancelling a pending lock', () => {
    const { service, onRequest } = createIdleLockService();
    service.notifyUnlocked();
    vi.advanceTimersByTime(60_000);
    service.recordActivity();

    vi.advanceTimersByTime(119_000);
    expect(onRequest).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(onRequest).toHaveBeenCalledOnce();

    service.recordActivity();
    vi.advanceTimersByTime(120_000);
    expect(onRequest).toHaveBeenCalledOnce();
  });

  it('stops idle and forced-lock timers when locked', () => {
    const { service, onRequest, onForce } = createIdleLockService();
    service.notifyUnlocked();
    vi.advanceTimersByTime(120_000);
    expect(onRequest).toHaveBeenCalledOnce();

    service.notifyLocked();
    vi.advanceTimersByTime(120_000);
    expect(onRequest).toHaveBeenCalledOnce();
    expect(onForce).not.toHaveBeenCalled();
  });

  it('honors blur enablement, delay, and focus cancellation', () => {
    const { service, onRequest } = createIdleLockService();
    service.notifyUnlocked();
    service.windowBlurred();
    vi.advanceTimersByTime(60_000);
    expect(onRequest).not.toHaveBeenCalled();

    service.setSettings({ ...service.getSettings(), lockOnBlur: true, blurDelaySeconds: 30 });
    service.windowBlurred();
    vi.advanceTimersByTime(10_000);
    service.windowFocused();
    vi.advanceTimersByTime(30_000);
    expect(onRequest).not.toHaveBeenCalled();

    service.windowBlurred();
    vi.advanceTimersByTime(29_999);
    expect(onRequest).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onRequest).toHaveBeenCalledWith('blur');
  });

  it('requests a zero-delay blur lock asynchronously', () => {
    const { service, onRequest } = createIdleLockService({ lockOnBlur: true, blurDelaySeconds: 0 });
    service.notifyUnlocked();

    service.windowBlurred();
    expect(onRequest).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(onRequest).toHaveBeenCalledWith('blur');
  });

  it('honors the OS lock policy and unsubscribes on disposal', () => {
    const { service, onRequest, subscribeOsLock, unsubscribeOsLock, fireOsLock } = createIdleLockService({
      lockOnOsLock: false,
    });
    expect(subscribeOsLock).toHaveBeenCalledOnce();
    service.notifyUnlocked();

    fireOsLock();
    expect(onRequest).not.toHaveBeenCalled();
    service.setSettings({ ...service.getSettings(), lockOnOsLock: true });
    fireOsLock();
    fireOsLock();
    expect(onRequest).toHaveBeenCalledOnce();
    expect(onRequest).toHaveBeenCalledWith('os-lock');

    service.dispose();
    expect(unsubscribeOsLock).toHaveBeenCalledOnce();
    fireOsLock();
    expect(onRequest).toHaveBeenCalledOnce();
  });
});

describe('UnlockThrottleService', () => {
  it('backs off exponentially and caps the retry delay at 30 seconds', () => {
    const throttle = new UnlockThrottleService();
    const delays = Array.from({ length: 7 }, () => throttle.recordFailure());

    expect(delays).toEqual([1, 2, 4, 8, 16, 30, 30]);
    expect(throttle.retryAt).toBe(Date.now() + 30_000);
    expect(() => throttle.assertAllowed()).toThrow('Try again in 30 seconds');
  });

  it('allows attempts after the delay and preserves consecutive-failure backoff', () => {
    const throttle = new UnlockThrottleService();
    expect(throttle.recordFailure()).toBe(1);
    expect(throttle.retryAt).toBe(Date.now() + 1_000);
    expect(() => throttle.assertAllowed()).toThrow('Try again in 1 second');

    vi.advanceTimersByTime(1_000);
    expect(() => throttle.assertAllowed()).not.toThrow();
    expect(throttle.retryAt).toBeNull();
    expect(throttle.recordFailure()).toBe(2);
  });

  it('reset clears the retry deadline and consecutive failures', () => {
    const throttle = new UnlockThrottleService();
    throttle.recordFailure();
    throttle.recordFailure();

    throttle.reset();
    expect(throttle.retryAt).toBeNull();
    expect(() => throttle.assertAllowed()).not.toThrow();
    expect(throttle.recordFailure()).toBe(1);
  });
});
