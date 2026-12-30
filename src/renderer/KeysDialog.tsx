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
import { PIN_ATTEMPTS, PIN_MIN_LENGTH } from '../shared/constants';
import type { KeyStatus } from '../shared/types';

const api = window.securedNotePad;

export type KeysDialogMode = 'password' | 'pin' | 'recovery';

interface KeysDialogProps {
  mode: KeysDialogMode;
  onClose(): void;
  onDone(message: string): void;
}

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : 'The operation could not be completed.';
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

const TITLES: Record<KeysDialogMode, string> = {
  password: 'Change master password',
  pin: 'PIN for the lock screen',
  recovery: 'Recovery key',
};

export default function KeysDialog({ mode, onClose, onDone }: KeysDialogProps) {
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.getKeyStatus().then(setStatus).catch((reason: unknown) => setError(errorMessage(reason)));
  }, []);

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
      setCurrent('');
      setNext('');
      setConfirmation('');
    }
  }

  function mismatch(label: string): boolean {
    if (next !== confirmation) {
      setError(`The ${label} confirmation does not match.`);
      return true;
    }
    return false;
  }

  async function changePassword(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (mismatch('password')) return;
    await run(async () => {
      await api.changePassword(current, next);
      onDone('Master password changed. All notes were encrypted again with a new key.');
    });
  }

  async function savePin(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (mismatch('PIN')) return;
    await run(async () => {
      await api.setPin(current, next);
      onDone(status?.pinEnabled ? 'PIN changed.' : 'PIN set. It unlocks the vault after the screen locks, while the app stays open.');
    });
  }

  async function removePin(): Promise<void> {
    await run(async () => {
      await api.removePin();
      onDone('PIN removed. The master password is needed after every lock.');
    });
  }

  async function createRecovery(event: FormEvent): Promise<void> {
    event.preventDefault();
    await run(async () => {
      const result = await api.createRecoveryKey(current);
      setRecoveryKey(result.recoveryKey);
    });
  }

  async function removeRecovery(): Promise<void> {
    if (current.length === 0) {
      setError('Enter the master password to remove the recovery key.');
      return;
    }
    await run(async () => {
      await api.removeRecoveryKey(current);
      onDone('Recovery key removed. The vault was encrypted again with a new key, so the old recovery key no longer works.');
    });
  }

  const passwordField = (
    <>
      <label htmlFor="keys-current-password">Master password</label>
      <input id="keys-current-password" type="password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" autoFocus required />
    </>
  );

  let body;
  if (!status) {
    body = <p>Loading…</p>;
  } else if (mode === 'password') {
    body = (
      <form onSubmit={changePassword}>
        <label htmlFor="keys-current-password">Current master password</label>
        <input id="keys-current-password" type="password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" autoFocus required />
        <label htmlFor="keys-new">New master password</label>
        <input id="keys-new" type="password" value={next} onChange={(event) => setNext(event.target.value)} autoComplete="new-password" minLength={12} required />
        <label htmlFor="keys-confirm">Confirm new master password</label>
        <input id="keys-confirm" type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" minLength={12} required />
        <p className="muted">Use at least 12 characters. All notes are encrypted again with a new key, so copies of the old vault files cannot be opened with the old password. Your PIN and recovery key keep working.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="settings-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" disabled={busy}>{busy ? 'Encrypting the vault again…' : 'Change password'}</button>
        </div>
      </form>
    );
  } else if (mode === 'pin') {
    body = (
      <form onSubmit={savePin}>
        <p className="muted">
          After the screen locks (idle timeout, Lock Now, leaving the app or locking Windows), the PIN opens the vault again
          while SecuredNotePad stays open. After you close the app, or after {PIN_ATTEMPTS} wrong PINs, the master password is needed.
          Letters, digits and symbols are allowed; use at least {PIN_MIN_LENGTH} characters.
        </p>
        {status.pinEnabled && <p><strong>A PIN is set.</strong> Enter a new one to change it.</p>}
        {passwordField}
        <label htmlFor="keys-new">{status.pinEnabled ? 'New PIN' : 'PIN'}</label>
        <input id="keys-new" type="password" value={next} onChange={(event) => setNext(event.target.value)} autoComplete="off" minLength={PIN_MIN_LENGTH} required />
        <label htmlFor="keys-confirm">Confirm PIN</label>
        <input id="keys-confirm" type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" minLength={PIN_MIN_LENGTH} required />
        {error && <p className="error" role="alert">{error}</p>}
        <div className="settings-actions">
          {status.pinEnabled && <button type="button" className="secondary danger" onClick={() => void removePin()} disabled={busy}>Remove PIN</button>}
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" disabled={busy}>{busy ? 'Please wait…' : status.pinEnabled ? 'Change PIN' : 'Set PIN'}</button>
        </div>
      </form>
    );
  } else if (recoveryKey) {
    body = (
      <div>
        <p>This is your recovery key. It is shown only now.</p>
        <output className="recovery-code" aria-label="Recovery key">
          {/* Two lines of four groups; the text still copies as one key with all its dashes. */}
          <span>{recoveryKey.split('-').slice(0, 4).join('-')}-</span>
          <span>{recoveryKey.split('-').slice(4).join('-')}</span>
        </output>
        <p className="warning">
          Write it down or keep it in a password manager, away from this computer. Anyone who has it can open your notes,
          and it is the only way back in if you forget the master password.
        </p>
        <label className="settings-checkbox">
          <input type="checkbox" checked={saved} onChange={(event) => setSaved(event.target.checked)} />
          I have saved my recovery key somewhere safe
        </label>
        <div className="settings-actions">
          <button
            type="button"
            disabled={!saved}
            onClick={() => {
              setRecoveryKey('');
              onDone('Recovery key created. Use "Forgot your password?" on the lock screen if you ever need it.');
            }}
          >
            Done
          </button>
        </div>
      </div>
    );
  } else {
    const created = status.recoveryKeyCreatedAt ? new Date(status.recoveryKeyCreatedAt).toLocaleString() : null;
    body = (
      <form onSubmit={createRecovery}>
        <p className="muted">
          A recovery key lets you set a new master password if you forget the current one. It keeps working after password changes.
        </p>
        {created
          ? <p><strong>A recovery key exists</strong> (made {created}). Making a new one encrypts the vault again, and the old key stops working.</p>
          : <p><strong>This vault has no recovery key.</strong></p>}
        {passwordField}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="settings-actions">
          {created && <button type="button" className="secondary danger" onClick={() => void removeRecovery()} disabled={busy}>Remove recovery key</button>}
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" disabled={busy}>{busy ? 'Please wait…' : created ? 'Make a new recovery key' : 'Create recovery key'}</button>
        </div>
      </form>
    );
  }

  return (
    <div className="settings-backdrop">
      <section className="settings-dialog keys-dialog" role="dialog" aria-modal="true" aria-labelledby="keys-dialog-title">
        <h2 id="keys-dialog-title">{TITLES[mode]}</h2>
        {body}
      </section>
    </div>
  );
}
