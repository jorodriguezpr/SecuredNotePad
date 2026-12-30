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

const assert = require('node:assert/strict');
const { mkdtemp, readFile, readdir, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { _electron: electron } = require('playwright');

const root = resolve(__dirname, '..');
const password = 'idle lock smoke password';
let application;
const pageErrors = [];
const watchdog = setTimeout(() => {
  console.error('LOCK E2E: global timeout');
  try { application?.evaluate(({ app }) => app.exit(1)); } catch { /* already exited */ }
  process.exit(1);
}, 300_000);

async function launch(userDataDirectory) {
  const executablePath = process.env.SECUREDNOTEPAD_EXECUTABLE;
  const target = executablePath ? { executablePath, args: [] } : { args: ['.'], cwd: root };
  application = await electron.launch({
    ...target,
    env: { ...process.env, SECUREDNOTEPAD_USER_DATA_DIR: userDataDirectory },
    timeout: 30_000,
  });
  const page = await application.firstWindow();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.waitForLoadState('domcontentloaded');
  return page;
}

async function showUnlockForm(page, timeout = 30_000) {
  // After a lock the window shows the app's look with a "Locked" banner; nothing of the vault is on it.
  // Three clicks on the banner open the PIN/password form; fewer clicks do nothing.
  const banner = page.getByRole('button', { name: 'Locked', exact: true });
  await banner.waitFor({ timeout });
  assert.equal(await page.locator('.cm-content').count(), 0);
  assert.equal(await page.locator('.auth-card').count(), 0);
  await banner.click();
  await banner.click();
  assert.equal(await page.locator('.auth-card').count(), 0);
  assert.match(await page.locator('.lock-banner-hint').textContent() || '', /1 more click/);
  await banner.click();
  await page.locator('.auth-card').waitFor();
}

async function unlock(page, masterPassword = password) {
  await page.getByLabel('Master password', { exact: true }).fill(masterPassword);
  await page.getByRole('button', { name: 'Unlock vault' }).click();
  await page.getByText('Encrypted vault unlocked').waitFor();
  await page.locator('.editors-stack').waitFor();
}

async function close(appToClose) {
  if (!appToClose) return;
  const exited = new Promise((resolvePromise) => appToClose.process().once('exit', resolvePromise));
  try {
    await appToClose.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
    await Promise.race([exited, new Promise((_, reject) => setTimeout(() => reject(new Error('close timeout')), 15_000))]);
  } catch {
    await appToClose.evaluate(({ app }) => app.exit(1)).catch(() => undefined);
    await Promise.race([exited, new Promise((resolvePromise) => setTimeout(resolvePromise, 5_000))]);
  }
  if (application === appToClose) application = undefined;
}

(async () => {
  const userDataDirectory = await mkdtemp(join(tmpdir(), 'securednotepad-lock-e2e-'));
  try {
    const page = await launch(userDataDirectory);
    await page.getByLabel('Master password', { exact: true }).fill(password);
    await page.getByLabel('Confirm master password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Create encrypted vault' }).click();
    await page.getByText('Encrypted vault unlocked').waitFor();
    await page.getByRole('button', { name: 'New', exact: true }).click();
    await page.locator('.editor-host.active .cm-content').waitFor({ state: 'visible' });
    await page.locator('.editor-host.active .cm-content').click();
    await page.keyboard.type('Idle lock secret 32e24a9d');
    await page.waitForTimeout(2_300);

    await page.getByRole('button', { name: 'Security', exact: true }).click();
    await page.locator('#idle-timeout').fill('15');
    // Screen-capture protection is off by default in a new vault; turn it on to test it.
    const captureProtection = page.getByLabel('Hide this window from screen capture while locked');
    assert.equal(await captureProtection.isChecked(), false);
    await captureProtection.check();
    await page.getByRole('button', { name: 'Save encrypted settings' }).click();
    await page.locator('.settings-dialog').waitFor({ state: 'detached' });
    console.log('LOCK E2E: configured 15-second idle timeout (capture protection off by default, turned on)');

    const vaultDirectory = join(userDataDirectory, 'vault');
    const encryptedSettings = await readFile(join(vaultDirectory, 'security-settings.snp'), 'utf8');
    assert.ok(!encryptedSettings.includes('idleTimeoutSeconds'));

    await showUnlockForm(page);
    assert.equal(await page.locator('.cm-content').count(), 0);
    assert.ok(!(await page.content()).includes('Idle lock secret 32e24a9d'));
    const lockedWindow = await application.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0];
      return {
        kiosk: window.isKiosk(),
        alwaysOnTop: window.isAlwaysOnTop(),
        contentProtected: window.isContentProtected(),
      };
    });
    // The lock affects only this window: no kiosk, no always-on-top.
    assert.equal(lockedWindow.kiosk, false);
    assert.equal(lockedWindow.alwaysOnTop, false);
    assert.equal(lockedWindow.contentProtected, true);
    console.log('LOCK E2E: idle lock blanked content in this window only (capture protection on)');

    await page.getByLabel('Master password', { exact: true }).fill('incorrect password one');
    await page.getByRole('button', { name: 'Unlock vault' }).click();
    await page.waitForFunction(() => document.querySelector('.error')?.textContent.includes('Next attempt allowed in 1 seconds'));
    await page.waitForTimeout(1_100);
    await page.getByLabel('Master password', { exact: true }).fill('incorrect password two');
    await page.getByRole('button', { name: 'Unlock vault' }).click();
    await page.waitForFunction(() => document.querySelector('.error')?.textContent.includes('Next attempt allowed in 2 seconds'));
    await page.getByLabel('Master password', { exact: true }).fill('incorrect password three');
    await page.getByRole('button', { name: 'Unlock vault' }).click();
    await page.waitForFunction(() => document.querySelector('.error')?.textContent.includes('Too many failed unlock attempts'));
    await page.waitForTimeout(2_200);

    await unlock(page);
    assert.match(await page.locator('.editor-host.active .cm-content').textContent() || '', /Idle lock secret 32e24a9d/);
    const unlockedWindow = await application.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0];
      return { kiosk: window.isKiosk(), alwaysOnTop: window.isAlwaysOnTop(), contentProtected: window.isContentProtected() };
    });
    assert.deepEqual(unlockedWindow, { kiosk: false, alwaysOnTop: false, contentProtected: false });
    console.log('LOCK E2E: throttling and unlock restoration passed');

    await page.getByRole('button', { name: 'Lock now' }).click();
    await showUnlockForm(page);
    // Esc on the form goes back to the blank screen.
    await page.keyboard.press('Escape');
    await showUnlockForm(page, 5_000);
    await unlock(page);
    console.log('LOCK E2E: manual lock (blank screen, Esc back to blank) passed');

    await application.evaluate(({ powerMonitor }) => powerMonitor.emit('lock-screen'));
    await showUnlockForm(page);
    await unlock(page);
    console.log('LOCK E2E: OS-session lock passed');

    await page.getByRole('button', { name: 'Security', exact: true }).click();
    await page.getByLabel('Lock when the application loses focus').check();
    await page.locator('#blur-delay').fill('0');
    await page.getByRole('button', { name: 'Save encrypted settings' }).click();
    await page.locator('.settings-dialog').waitFor({ state: 'detached' });
    await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.blur());
    await showUnlockForm(page);
    await unlock(page);
    const persisted = await page.evaluate(() => window.securedNotePad.getSecuritySettings());
    assert.equal(persisted.idleTimeoutSeconds, 15);
    assert.equal(persisted.lockOnBlur, true);
    console.log('LOCK E2E: blur lock and encrypted settings restoration passed');

    // Ctrl+L locks from inside the editor.
    await page.locator('.editor-host.active .cm-content').click();
    await page.keyboard.press('Control+L');
    await showUnlockForm(page);
    await unlock(page);
    console.log('LOCK E2E: Ctrl+L lock passed');

    // Set a PIN, then the lock screen asks for it.
    const pin = 'Pin42x';
    await page.evaluate(() => window.securedNotePad.clickMenuItem('pin'));
    await page.locator('#keys-current-password').fill(password);
    await page.locator('#keys-new').fill(pin);
    await page.locator('#keys-confirm').fill(pin);
    await page.getByRole('button', { name: 'Set PIN' }).click();
    await page.getByText('PIN set.').waitFor();
    await page.locator('.editor-host.active .cm-content').click();
    await page.keyboard.press('Control+L');
    await showUnlockForm(page);
    await page.getByRole('button', { name: 'Unlock with PIN' }).waitFor();
    assert.equal(await page.locator('.cm-content').count(), 0);
    await page.getByLabel('PIN', { exact: true }).fill('wrong-pin');
    await page.getByRole('button', { name: 'Unlock with PIN' }).click();
    await page.waitForFunction(() => document.querySelector('.error')?.textContent.includes('4 tries left'));
    await page.getByLabel('PIN', { exact: true }).fill(pin);
    await page.getByRole('button', { name: 'Unlock with PIN' }).click();
    await page.locator('.editors-stack').waitFor();
    assert.match(await page.locator('.editor-host.active .cm-content').textContent() || '', /Idle lock secret 32e24a9d/);
    console.log('LOCK E2E: PIN unlock after Ctrl+L passed');

    // The idle timeout (15 s) also locks to the PIN screen, with the window blanked as before.
    await showUnlockForm(page);
    await page.getByRole('button', { name: 'Unlock with PIN' }).waitFor();
    assert.equal(await page.locator('.cm-content').count(), 0);
    assert.equal(await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isKiosk()), false);
    await page.getByLabel('PIN', { exact: true }).fill(pin);
    await page.getByRole('button', { name: 'Unlock with PIN' }).click();
    await page.locator('.editors-stack').waitFor();
    console.log('LOCK E2E: PIN unlock after idle lock passed');

    // "Lock and Require Master Password" skips the PIN.
    await page.evaluate(() => window.securedNotePad.clickMenuItem('lock-password'));
    await showUnlockForm(page);
    assert.equal(await page.getByRole('button', { name: 'Use my PIN instead' }).count(), 0);
    await unlock(page);
    console.log('LOCK E2E: master-password-only lock passed');

    // Change the master password.
    const secondPassword = 'changed master password 1';
    await page.evaluate(() => window.securedNotePad.clickMenuItem('change-password'));
    await page.locator('#keys-current-password').fill(password);
    await page.locator('#keys-new').fill(secondPassword);
    await page.locator('#keys-confirm').fill(secondPassword);
    await page.getByRole('button', { name: 'Change password' }).click();
    await page.getByText('Master password changed.').waitFor();
    await page.evaluate(() => window.securedNotePad.clickMenuItem('lock-password'));
    await showUnlockForm(page);
    await unlock(page, secondPassword);
    assert.match(await page.locator('.editor-host.active .cm-content').textContent() || '', /Idle lock secret 32e24a9d/);
    console.log('LOCK E2E: password change passed');

    // Create a recovery key and use it to reset a "forgotten" password.
    await page.evaluate(() => window.securedNotePad.clickMenuItem('recovery-key'));
    await page.locator('#keys-current-password').fill(secondPassword);
    await page.getByRole('button', { name: 'Create recovery key' }).click();
    const recoveryKey = (await page.locator('.recovery-code').textContent()).trim();
    assert.match(recoveryKey, /^([0-9A-Z]{5}-){7}[0-9A-Z]{5}$/);
    assert.equal(await page.getByRole('button', { name: 'Done' }).isDisabled(), true);
    await page.getByLabel('I have saved my recovery key somewhere safe').check();
    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByText('Recovery key created.').waitFor();
    await page.evaluate(() => window.securedNotePad.clickMenuItem('lock-password'));
    await showUnlockForm(page);
    await page.getByRole('button', { name: 'Forgot your password? Use your recovery key' }).click();
    const thirdPassword = 'reset master password 22';
    await page.getByLabel('Recovery key', { exact: true }).fill(recoveryKey.toLowerCase());
    await page.getByLabel('New master password', { exact: true }).fill(thirdPassword);
    await page.getByLabel('Confirm new master password', { exact: true }).fill(thirdPassword);
    await page.getByRole('button', { name: 'Reset password and unlock' }).click();
    await page.locator('.editors-stack').waitFor();
    await page.getByText('Your master password was changed').waitFor();
    assert.match(await page.locator('.editor-host.active .cm-content').textContent() || '', /Idle lock secret 32e24a9d/);
    await page.evaluate(() => window.securedNotePad.clickMenuItem('lock-password'));
    await showUnlockForm(page);
    await unlock(page, thirdPassword);
    console.log('LOCK E2E: recovery key reset passed');

    await page.getByRole('button', { name: 'Lock now' }).click();
    await showUnlockForm(page);
    assert.deepEqual(pageErrors, []);
    const vaultEntries = await readdir(vaultDirectory);
    assert.ok(vaultEntries.includes('recovery.snp') && vaultEntries.includes('pin.snp'));
    for (const fileName of vaultEntries) {
      const contents = await readFile(join(vaultDirectory, fileName), 'utf8');
      assert.ok(!contents.includes(pin), `PIN leaked in ${fileName}`);
      assert.ok(!contents.includes(recoveryKey), `Recovery key leaked in ${fileName}`);
    }
    for (const fileName of await readdir(vaultDirectory)) {
      const contents = await readFile(join(vaultDirectory, fileName), 'utf8');
      assert.ok(!contents.includes('Idle lock secret 32e24a9d'), `Plaintext leaked in ${fileName}`);
    }
    await close(application);
    console.log('Electron idle-lock smoke test passed.');
  } finally {
    clearTimeout(watchdog);
    try { await close(application); } catch { /* best-effort cleanup */ }
    await rm(userDataDirectory, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch(() => undefined);
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
