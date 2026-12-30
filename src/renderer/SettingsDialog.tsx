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
import { DEFAULT_SECURITY_SETTINGS } from '../shared/constants';
import type { SecuritySettings } from '../shared/types';
import type { KeysDialogMode } from './KeysDialog';

const api = window.securedNotePad;

interface SettingsDialogProps {
  onClose(): void;
  onSaved(settings: SecuritySettings): void;
  onOpenKeys(mode: KeysDialogMode): void;
}

export default function SettingsDialog({ onClose, onSaved, onOpenKeys }: SettingsDialogProps) {
  const [settings, setSettings] = useState<SecuritySettings>({ ...DEFAULT_SECURITY_SETTINGS });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getSecuritySettings()
      .then(setSettings)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Settings could not be loaded.'))
      .finally(() => setLoading(false));
  }, []);

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      onSaved(await api.saveSecuritySettings(settings));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Settings could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="settings-backdrop">
      <section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="security-settings-title">
        <h2 id="security-settings-title">Security settings</h2>
        <div className="keys-buttons" role="group" aria-label="Password, PIN and recovery key">
          <button type="button" className="secondary" onClick={() => onOpenKeys('password')}>Change master password…</button>
          <button type="button" className="secondary" onClick={() => onOpenKeys('pin')}>PIN…</button>
          <button type="button" className="secondary" onClick={() => onOpenKeys('recovery')}>Recovery key…</button>
        </div>
        {loading ? <p>Loading encrypted settings…</p> : (
          <form onSubmit={save}>
            <label htmlFor="idle-timeout">Idle timeout in seconds (15–3600)</label>
            <input
              id="idle-timeout"
              type="number"
              min={15}
              max={3600}
              required
              value={settings.idleTimeoutSeconds}
              onChange={(event) => setSettings({ ...settings, idleTimeoutSeconds: event.target.valueAsNumber })}
            />
            <label className="settings-checkbox">
              <input
                type="checkbox"
                checked={settings.lockOnBlur}
                onChange={(event) => setSettings({ ...settings, lockOnBlur: event.target.checked })}
              />
              Lock when the application loses focus
            </label>
            <label htmlFor="blur-delay">Delay before blur lock in seconds (0–300)</label>
            <input
              id="blur-delay"
              type="number"
              min={0}
              max={300}
              required
              disabled={!settings.lockOnBlur}
              value={settings.blurDelaySeconds}
              onChange={(event) => setSettings({ ...settings, blurDelaySeconds: event.target.valueAsNumber })}
            />
            <label className="settings-checkbox">
              <input
                type="checkbox"
                checked={settings.lockOnOsLock}
                onChange={(event) => setSettings({ ...settings, lockOnOsLock: event.target.checked })}
              />
              Lock when the operating-system session is locked
            </label>
            <label className="settings-checkbox">
              <input
                type="checkbox"
                checked={settings.contentProtection}
                onChange={(event) => setSettings({ ...settings, contentProtection: event.target.checked })}
              />
              Hide this window from screen capture while locked
            </label>
            <p className="muted">Locking blanks only this window; other programs are not affected. With capture protection on, this window shows black in screen sharing and remote desktop (for example RustDesk) while locked.</p>
            <label htmlFor="export-policy">Unencrypted files (Save As, and Save of opened files)</label>
            <select
              id="export-policy"
              value={settings.exportPolicy}
              onChange={(event) => setSettings({ ...settings, exportPolicy: event.target.value === 'normal' ? 'normal' : 'strict' })}
            >
              <option value="strict">Strict — never write unencrypted files</option>
              <option value="normal">Normal — allow unencrypted files after a warning (once per file)</option>
            </select>
            {settings.exportPolicy === 'normal' && (
              <p className="warning">With Normal, Save As writes an ordinary file that anyone with access to that folder can read, and a file you open is saved back to the same file, unencrypted. The copy in the vault always stays encrypted. Each unencrypted save is recorded in the encrypted export log.</p>
            )}
            {error && <p className="error" role="alert">{error}</p>}
            <div className="settings-actions">
              <button type="button" className="secondary" onClick={onClose} disabled={saving}>Cancel</button>
              <button type="submit" disabled={saving || !Number.isFinite(settings.idleTimeoutSeconds) || !Number.isFinite(settings.blurDelaySeconds)}>
                {saving ? 'Saving…' : 'Save encrypted settings'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
