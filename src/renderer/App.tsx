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

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { VaultState } from '../shared/types';
import EditorWorkspace from './EditorWorkspace';
import LockedShell from './LockedShell';

const api = window.securedNotePad;

const LOCKED: VaultState = { initialized: false, unlocked: false, pinUnlock: false, pinAttemptsLeft: 0, recoveryAvailable: false };

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : 'The operation could not be completed.';
  // Electron prefixes errors that cross from the main process; the user only needs the reason.
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

type LockView = 'auto' | 'password' | 'recovery';

export default function App() {
  const [state, setState] = useState<VaultState>(LOCKED);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [pin, setPin] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [view, setView] = useState<LockView>('auto');
  const [notice, setNotice] = useState('');
  // After a lock the window shows only a blank screen; the unlock form appears when asked for.
  const [blank, setBlank] = useState(false);

  useEffect(() => {
    if (state.unlocked || blank || !state.initialized) {
      return undefined;
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !busy && view !== 'recovery') {
        event.preventDefault();
        switchView('auto');
        setBlank(true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    api.getVaultState()
      .then(setState)
      .catch((reason: unknown) => setError(errorMessage(reason)))
      .finally(() => setLoading(false));
  }, []);

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (reason) {
      setError(errorMessage(reason));
      // A wrong PIN can use up the last try; the state then says the master password is needed.
      await api.getVaultState().then(setState).catch(() => undefined);
    } finally {
      setBusy(false);
      setPassword('');
      setConfirmation('');
      setPin('');
    }
  }

  async function submitVault(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!state.initialized && password !== confirmation) {
      setError('The password confirmation does not match.');
      return;
    }

    const creating = !state.initialized;
    await run(async () => {
      const nextState = state.initialized
        ? await api.unlockVault(password)
        : await api.initializeVault(password);
      setNotice(creating
        ? 'Vault created. Create a recovery key (Security → Recovery Key…) so a forgotten password does not lock you out of your notes.'
        : '');
      setView('auto');
      setState(nextState);
    });
  }

  async function submitPin(event: FormEvent): Promise<void> {
    event.preventDefault();
    await run(async () => {
      setNotice('');
      setState(await api.unlockWithPin(pin));
    });
  }

  async function submitRecovery(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (password !== confirmation) {
      setError('The password confirmation does not match.');
      return;
    }
    await run(async () => {
      const nextState = await api.resetWithRecoveryKey(recoveryKey, password);
      setRecoveryKey('');
      setView('auto');
      setNotice('Your master password was changed and the vault was encrypted again with a new key. Your recovery key still works: keep it safe.');
      setState(nextState);
    });
  }

  function switchView(next: LockView): void {
    setError('');
    setPassword('');
    setConfirmation('');
    setPin('');
    setRecoveryKey('');
    setView(next);
  }

  if (loading) {
    return <main className="centered"><p>Loading secure vault…</p></main>;
  }

  if (!state.unlocked && blank && state.initialized) {
    return <LockedShell onUnlockRequested={() => setBlank(false)} />;
  }

  if (!state.unlocked) {
    const showPin = state.pinUnlock && view === 'auto';
    const showRecovery = view === 'recovery' && state.initialized;
    return (
      <main className="lock-screen">
        <section className="auth-card" aria-labelledby="auth-title">
          <div className="shield" aria-hidden="true">SN</div>
          <h1 id="auth-title">SecuredNotePad</h1>
          {showRecovery ? (
            <>
              <p>Reset the master password with your recovery key.</p>
              <form onSubmit={submitRecovery}>
                <label htmlFor="recovery-key">Recovery key</label>
                <input
                  id="recovery-key"
                  className="recovery-input"
                  value={recoveryKey}
                  onChange={(event) => setRecoveryKey(event.target.value)}
                  placeholder="8 groups of 5 letters and digits"
                  autoComplete="off"
                  spellCheck={false}
                  autoFocus
                  required
                />
                <label htmlFor="new-password">New master password</label>
                <input id="new-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={12} required />
                <label htmlFor="new-confirmation">Confirm new master password</label>
                <input id="new-confirmation" type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" minLength={12} required />
                <p className="muted">All notes are encrypted again with a new key. The same recovery key keeps working afterwards.</p>
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit" disabled={busy}>{busy ? 'Encrypting the vault again…' : 'Reset password and unlock'}</button>
              </form>
              <button type="button" className="link-button" onClick={() => switchView('auto')} disabled={busy}>Back</button>
            </>
          ) : showPin ? (
            <>
              <p>The vault is locked. Enter your PIN.</p>
              <form onSubmit={submitPin}>
                <label htmlFor="pin">PIN</label>
                <input
                  id="pin"
                  type="password"
                  value={pin}
                  onChange={(event) => setPin(event.target.value)}
                  autoComplete="off"
                  autoFocus
                  required
                />
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit" disabled={busy || pin.length === 0}>{busy ? 'Please wait…' : 'Unlock with PIN'}</button>
              </form>
              <button type="button" className="link-button" onClick={() => switchView('password')} disabled={busy}>Use the master password instead</button>
            </>
          ) : (
            <>
              <p>{state.initialized ? 'Unlock your encrypted vault.' : 'Create your encrypted vault.'}</p>
              <form onSubmit={submitVault}>
                <label htmlFor="password">Master password</label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={state.initialized ? 'current-password' : 'new-password'}
                  autoFocus
                  required
                />
                {!state.initialized && (
                  <>
                    <label htmlFor="confirmation">Confirm master password</label>
                    <input
                      id="confirmation"
                      type="password"
                      value={confirmation}
                      onChange={(event) => setConfirmation(event.target.value)}
                      autoComplete="new-password"
                      minLength={12}
                      required
                    />
                    <p className="warning">Use at least 12 characters. After the vault is created you can make a recovery key; without one, a forgotten password cannot be recovered.</p>
                  </>
                )}
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit" disabled={busy || (state.initialized && password.length === 0)}>
                  {busy ? 'Please wait…' : state.initialized ? 'Unlock vault' : 'Create encrypted vault'}
                </button>
              </form>
              {state.pinUnlock && (
                <button type="button" className="link-button" onClick={() => switchView('auto')} disabled={busy}>Use my PIN instead</button>
              )}
              {state.initialized && state.recoveryAvailable && (
                <button type="button" className="link-button" onClick={() => switchView('recovery')} disabled={busy}>Forgot your password? Use your recovery key</button>
              )}
            </>
          )}
        </section>
      </main>
    );
  }

  return (
    <EditorWorkspace
      initialNotice={notice}
      onLocked={(nextState, lockError) => {
        setNotice('');
        setView('auto');
        setState(nextState);
        setError(lockError ?? '');
        setBusy(false);
        // A lock that came with an error shows the form, so the error is seen.
        setBlank(!lockError);
      }}
    />
  );
}
