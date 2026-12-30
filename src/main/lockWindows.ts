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

import type { BrowserWindow } from 'electron';

// The lock only affects this app's own window: the renderer shows a blank screen inside it.
// No kiosk or always-on-top, so the rest of the desktop (and remote desktop sessions) keep working.
export function setWindowLocked(window: BrowserWindow, locked: boolean, contentProtection: boolean): void {
  if (window.isDestroyed()) {
    return;
  }

  try {
    // Leave kiosk/always-on-top left over from older versions.
    if (window.isKiosk()) {
      window.setKiosk(false);
    }
    if (window.isAlwaysOnTop()) {
      window.setAlwaysOnTop(false);
    }
    window.setContentProtection(locked && contentProtection);
  } catch {
    // Capture protection varies by platform; vault locking still applies.
  }
}
