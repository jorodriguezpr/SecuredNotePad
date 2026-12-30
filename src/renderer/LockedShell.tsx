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

import { useEffect, useRef, useState } from 'react';

// Clicks on the banner needed to show the PIN/password form, and how close together they must be.
export const UNLOCK_CLICKS = 3;
const CLICK_WINDOW_MS = 2_000;

// Shown after a lock: the app window stays open at its size and looks like the app,
// with a "Locked" banner. No note content is here (the renderer was cleared by the lock).
export default function LockedShell({ onUnlockRequested }: { onUnlockRequested: () => void }) {
  const [clicks, setClicks] = useState(0);
  const resetTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  function onBannerClick(): void {
    window.clearTimeout(resetTimer.current);
    const next = clicks + 1;
    if (next >= UNLOCK_CLICKS) {
      setClicks(0);
      onUnlockRequested();
      return;
    }
    setClicks(next);
    resetTimer.current = window.setTimeout(() => setClicks(0), CLICK_WINDOW_MS);
  }

  const left = UNLOCK_CLICKS - clicks;
  const hint = clicks === 0 ? `Click ${UNLOCK_CLICKS} times to unlock` : `${left} more click${left === 1 ? '' : 's'}`;

  return (
    <main className="lock-shell" aria-label="SecuredNotePad is locked">
      <div className="lock-shell-toolbar">
        <span className="lock-shell-name">SecuredNotePad</span>
        <span className="lock-shell-state">Locked</span>
      </div>
      <div className="lock-shell-tabs" aria-hidden="true">
        <span className="lock-shell-tab">Locked</span>
      </div>
      <div className="lock-shell-body">
        <button
          type="button"
          className="lock-banner"
          aria-label="Locked"
          aria-describedby="lock-banner-hint"
          onClick={onBannerClick}
          autoFocus
        >
          <span className="lock-banner-icon" aria-hidden="true">&#x1F512;&#xFE0E;</span>
          <span className="lock-banner-title">Locked</span>
          <span id="lock-banner-hint" className="lock-banner-hint">{hint}</span>
        </button>
      </div>
      <div className="lock-shell-status">The vault is locked. Notes are encrypted.</div>
    </main>
  );
}
