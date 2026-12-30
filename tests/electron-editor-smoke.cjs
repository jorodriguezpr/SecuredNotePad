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
const { mkdtemp, readdir, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { _electron: electron } = require('playwright');

const root = resolve(__dirname, '..');
const password = 'electron smoke password';
let application;
const pageErrors = [];
const watchdog = setTimeout(() => {
  console.error('E2E: global timeout');
  try { application?.process().kill('SIGKILL'); } catch { /* already exited */ }
  process.exit(1);
}, 90_000);

async function launch(userDataDirectory) {
  const executablePath = process.env.SECUREDNOTEPAD_EXECUTABLE;
  const target = executablePath ? { executablePath, args: [] } : { args: ['.'], cwd: root };
  application = await electron.launch({
    ...target,
    env: {
      ...process.env,
      SECUREDNOTEPAD_USER_DATA_DIR: userDataDirectory,
    },
    timeout: 30_000,
  });
  const page = await application.firstWindow();
  console.log('E2E: first window available');
  page.setDefaultTimeout(15_000);
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.waitForLoadState('domcontentloaded');
  console.log('E2E: renderer DOM loaded');
  return page;
}

async function unlock(page) {
  await page.getByLabel('Master password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Unlock vault' }).click();
  await page.getByText('Encrypted vault unlocked').waitFor();
  await page.locator('.editors-stack').waitFor();
}

async function close(applicationToClose) {
  if (!applicationToClose) return;
  const child = applicationToClose.process();
  const exited = new Promise((resolvePromise) => child.once('exit', resolvePromise));
  let timeout;
  try {
    await Promise.race([
      (async () => {
        await applicationToClose.evaluate(({ BrowserWindow }) => {
          BrowserWindow.getAllWindows()[0]?.close();
        });
        await exited;
      })(),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Electron close timed out')), 15_000); }),
    ]);
  } catch (error) {
    console.warn('E2E: graceful close fallback', error.message);
    child.kill('SIGKILL');
    await Promise.race([exited, new Promise((resolvePromise) => setTimeout(resolvePromise, 5_000))]);
  } finally {
    clearTimeout(timeout);
  }
  if (application === applicationToClose) application = undefined;
}

(async () => {
  const userDataDirectory = await mkdtemp(join(tmpdir(), 'securednotepad-e2e-'));
  try {
    console.log('E2E: launching isolated vault');
    let page = await launch(userDataDirectory);
    await page.getByLabel('Master password', { exact: true }).fill(password);
    await page.getByLabel('Confirm master password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Create encrypted vault' }).click();
    await page.getByText('Encrypted vault unlocked').waitFor();
    console.log('E2E: vault created');
    await page.getByRole('button', { name: 'New', exact: true }).waitFor();

    await page.getByRole('button', { name: 'New', exact: true }).click();
    await page.locator('.editor-host.active .cm-content').waitFor();
    await page.getByLabel('Note title').fill('Alpha');
    await page.getByLabel('Language').selectOption('TypeScript');
    await page.waitForFunction(() => document.querySelectorAll('.editor-tab').length === 1
      && document.querySelector('.editor-tab.active .editor-tab-title')?.textContent === 'Alpha'
      && (document.querySelector('.editor-host.active')?.getBoundingClientRect().height || 0) > 100);
    await page.locator('.editor-host.active .cm-content').click();
    await page.keyboard.type('Secret one\nnothing here\nSECRET three');
    await page.waitForTimeout(2_400);

    await page.getByRole('button', { name: 'New', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.editor-tab').length === 2
      && document.querySelector('.editor-tab.active .editor-tab-title')?.textContent === 'Untitled note');
    await page.getByLabel('Note title').fill('Beta');
    await page.waitForFunction(() => document.querySelector('.editor-tab.active .editor-tab-title')?.textContent === 'Beta'
      && (document.querySelector('.editor-host.active')?.getBoundingClientRect().height || 0) > 100);
    await page.locator('.editor-host.active .cm-content').click();
    await page.keyboard.type('token-123 and token-456');
    await page.waitForTimeout(2_400);
    assert.equal(await page.locator('.editor-tab').count(), 2);
    console.log('E2E: notes edited and autosaved');

    // Notepad++-style commands: Replace dialog, Edit menu, Encoding menu and editor shortcuts.
    const editorText = () => page.evaluate(() => {
      const lines = [...document.querySelectorAll('.editor-host.active .cm-line')].map((line) => line.textContent);
      return lines.join('\n');
    });
    await page.locator('.editor-host.active .cm-content').click();
    await page.keyboard.press('Control+H');
    await page.getByLabel('Find what').waitFor();
    await page.getByLabel('Find what').fill('token-(\\d+)');
    await page.getByLabel('Replace with').fill('T$1');
    await page.getByLabel('Regular expression').check();
    await page.getByRole('button', { name: 'Replace All', exact: true }).click();
    await page.getByText('Replace All: 2 occurrences were replaced.').waitFor();
    assert.equal(await editorText(), 'T123 and T456');
    await page.getByLabel('Find what').fill('t');
    await page.getByLabel('Normal').check();
    await page.getByLabel('Match case').check();
    await page.getByRole('tab', { name: 'Find' }).click();
    await page.getByRole('button', { name: 'Count' }).click();
    await page.getByText('Count: 0 matches.').waitFor();
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    await page.locator('.editor-host.active .cm-content').click();
    await page.keyboard.press('Control+A');
    await page.evaluate(() => window.securedNotePad.clickMenuItem('case-lower'));
    await page.waitForFunction(() => document.querySelector('.editor-host.active .cm-content')?.textContent === 't123 and t456');
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Control+D');
    await page.waitForFunction(() => document.querySelectorAll('.editor-host.active .cm-line').length === 2);
    await page.evaluate(() => window.securedNotePad.clickMenuItem('sort-lex-desc'));
    assert.equal(await editorText(), 't123 and t456\nt123 and t456');
    await page.evaluate(() => window.securedNotePad.clickMenuItem('line-remove-duplicates'));
    await page.waitForFunction(() => document.querySelectorAll('.editor-host.active .cm-line').length === 1);

    await page.evaluate(() => window.securedNotePad.clickMenuItem('conv:UTF-16LE-BOM'));
    await page.locator('.status-bar').getByText('UTF-16 LE BOM', { exact: true }).waitFor();
    await page.evaluate(() => window.securedNotePad.clickMenuItem('eol:CRLF'));
    await page.locator('.status-bar').getByText('Windows (CR LF)', { exact: true }).waitFor();

    // New vaults allow unencrypted files (export policy Normal): Save As shows the warning form.
    await page.evaluate(() => window.securedNotePad.clickMenuItem('save-as'));
    await page.getByText('I understand the new file will not be encrypted').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Choose file…' }).isDisabled(), true);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.waitForTimeout(2_400);
    console.log('E2E: replace, edit, encoding, EOL and Save As warning checks passed');

    // Open a .ps1 file, edit it, Save: written back to the same file, unencrypted, warning only the first time.
    const plainFile = join(userDataDirectory, 'outside', 'deploy.ps1');
    await require('node:fs/promises').mkdir(join(userDataDirectory, 'outside'), { recursive: true });
    await writeFile(plainFile, Buffer.from('Write-Host "caf\xe9"\r\n', 'latin1'));
    await application.evaluate(({ dialog }, filePath) => {
      globalThis.__snpPrompts = 0;
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
      dialog.showMessageBox = async () => { globalThis.__snpPrompts += 1; return { response: 1, checkboxChecked: false }; };
    }, plainFile);
    await page.evaluate(() => window.securedNotePad.clickMenuItem('open'));
    await page.locator('.editor-tab.active .editor-tab-plain').waitFor();
    assert.match(await page.locator('.editor-tab.active').textContent() || '', /deploy\.ps1/);
    assert.equal(await page.getByRole('button', { name: 'Save to file' }).count(), 1);
    assert.equal(await page.locator('[aria-label="Language"]').inputValue(), 'PowerShell');
    await page.locator('.editor-host.active .cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('# edited');
    await page.getByRole('button', { name: 'Save to file' }).click();
    await page.getByText(/Saved deploy\.ps1 \(unencrypted/).waitFor();
    assert.equal((await readFile(plainFile)).toString('latin1'), 'Write-Host "caf\xe9"\r\n# edited');
    assert.equal(await application.evaluate(() => globalThis.__snpPrompts), 1);
    await page.locator('.editor-host.active .cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('!');
    await page.locator('.editor-tab.active .editor-tab-dirty').waitFor();
    await page.getByRole('button', { name: 'Save to file' }).click();
    for (let tries = 0; tries < 50 && !(await readFile(plainFile)).toString('latin1').endsWith('!'); tries += 1) {
      await page.waitForTimeout(100);
    }
    assert.equal((await readFile(plainFile)).toString('latin1'), 'Write-Host "caf\xe9"\r\n# edited!');
    assert.equal(await application.evaluate(() => globalThis.__snpPrompts), 1);
    await page.evaluate(() => window.securedNotePad.clickMenuItem('close-tab'));
    await page.waitForFunction(() => document.querySelectorAll('.editor-tab').length === 2);
    console.log('E2E: opened file saved back unencrypted, warned once');

    // File → Recent Files lists it; clicking reopens the same note (no duplicate), and the list hides while locked.
    const recentLabel = () => application.evaluate(() => globalThis.__snpMenuLabel('recent:0'));
    assert.ok((await recentLabel() || '').endsWith('deploy.ps1'));
    const notesBefore = (await page.evaluate(() => window.securedNotePad.listNotes())).length;
    await page.evaluate(() => window.securedNotePad.clickMenuItem('recent:0'));
    await page.locator('.editor-tab.active', { hasText: 'deploy.ps1' }).waitFor();
    assert.match(await page.locator('.editor-host.active .cm-content').textContent() || '', /# edited!/);
    assert.equal((await page.evaluate(() => window.securedNotePad.listNotes())).length, notesBefore);
    await page.evaluate(() => window.securedNotePad.clickMenuItem('close-tab'));
    await page.waitForFunction(() => document.querySelectorAll('.editor-tab').length === 2);
    await page.getByRole('button', { name: 'Lock now' }).click();
    await page.getByRole('button', { name: 'Locked', exact: true }).waitFor();
    assert.equal(await recentLabel(), null);
    for (let click = 0; click < 3; click += 1) {
      await page.getByRole('button', { name: 'Locked', exact: true }).click();
    }
    await unlock(page);
    await page.waitForFunction(() => document.querySelectorAll('.editor-tab').length === 2);
    assert.ok((await recentLabel() || '').endsWith('deploy.ps1'));
    console.log('E2E: Recent Files menu reopened the file and hid while locked');

    await page.getByRole('button', { name: 'Find in Vault' }).click();
    await page.locator('#vault-search-input').waitFor({ state: 'visible' });
    await page.locator('#vault-search-input').fill('secret');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.search-results li').length === 2);

    console.log('E2E: search passed; closing cleanly');
    const firstApplication = application;
    await close(firstApplication);

    console.log('E2E: verifying clean restart');
    page = await launch(userDataDirectory);
    await unlock(page);
    await page.waitForFunction(() => document.querySelectorAll('.editor-tab').length === 2);
    assert.equal(await page.locator('.recovery-banner').count(), 0);

    await page.locator('.editor-host.active .cm-content').click();
    await page.keyboard.press('Control+End');
    console.log('E2E: clean restart passed; simulating crash');
    await page.keyboard.type('\nCrash recovery secret 6d22f813');
    await page.waitForTimeout(2_600);
    const crashedApplication = application;
    application = undefined;
    const crashExit = new Promise((resolvePromise) => crashedApplication.process().once('exit', resolvePromise));
    await crashedApplication.evaluate(({ app }) => app.exit(1)).catch(() => undefined);
    await Promise.race([crashExit, new Promise((resolvePromise) => setTimeout(resolvePromise, 5_000))]);
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 500));

    page = await launch(userDataDirectory);
    await unlock(page);
    console.log('E2E: verifying crash recovery');
    await page.locator('.recovery-banner').waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.editor-tab').length === 2);
    const recoveredText = await page.locator('.editor-host.active .cm-content').textContent();
    assert.match(recoveredText || '', /Crash recovery secret 6d22f813/);

    const vaultDirectory = join(userDataDirectory, 'vault');
    for (const fileName of await readdir(vaultDirectory)) {
      const contents = await readFile(join(vaultDirectory, fileName), 'utf8');
      assert.ok(!contents.includes('Crash recovery secret 6d22f813'), `Plaintext leaked in ${fileName}`);
      assert.ok(!contents.includes('openNoteIds'), `Plaintext session key leaked in ${fileName}`);
    }
    assert.deepEqual(pageErrors, []);
    await close(application);
    console.log('Electron editor smoke test passed: tabs, autosave, search, restart, crash recovery and ciphertext checks.');
  } finally {
    clearTimeout(watchdog);
    try {
      await close(application);
    } catch (error) {
      console.warn('E2E cleanup: application close failed', error);
    }
    try {
      await rm(userDataDirectory, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
    } catch (error) {
      console.warn('E2E cleanup: temporary directory removal deferred', error);
    }
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
