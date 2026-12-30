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

import { BrowserWindow, app, ipcMain, powerMonitor } from 'electron';
import { join } from 'node:path';
import { DEFAULT_SECURITY_SETTINGS, IPC_CHANNELS, RENDERER_EVENTS } from '../shared/constants';
import type { SecuritySettings, VaultState } from '../shared/types';
import { registerIpcHandlers } from './ipc';
import { setWindowLocked } from './lockWindows';
import { menuFor, refreshRecentFilesMenu, setRecentFilesProvider } from './menu';
import { assertTrustedSender } from './ipcSecurity';
import { configureApplicationSecurity } from './security';
import { IdleLockService } from './security/IdleLockService';
import { OperationGate } from './security/OperationGate';
import { PinLockService } from './security/PinLockService';
import { UnlockThrottleService } from './security/UnlockThrottleService';
import { AtomicFileWriter } from './vault/AtomicFileWriter';
import { CryptoService } from './vault/CryptoService';
import { ExportAuditService } from './vault/ExportAuditService';
import { ExportService } from './vault/ExportService';
import { ImportService } from './vault/ImportService';
import { KeyManager } from './vault/KeyManager';
import { SearchService } from './vault/SearchService';
import { SecuritySettingsService } from './vault/SecuritySettingsService';
import { SessionService } from './vault/SessionService';
import { VaultKeyService, WrongPasswordError, recoverInterruptedKeyChange } from './vault/VaultKeyService';
import { VaultService } from './vault/VaultService';
import { createMainWindow } from './windows';

// The data folder is set before the one-copy-only lock, because Electron keys that lock to the data folder:
// a copy using its own folder (the tests do) then runs next to the normal app instead of quitting.
if (process.env.SECUREDNOTEPAD_USER_DATA_DIR) {
  app.setPath('userData', process.env.SECUREDNOTEPAD_USER_DATA_DIR);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('com.securednotepad.app');
  configureApplicationSecurity();

  app.whenReady().then(async () => {
    const vaultDirectory = join(app.getPath('userData'), 'vault');
    await recoverInterruptedKeyChange(vaultDirectory);
    const crypto = new CryptoService();
    const keyManager = new KeyManager(crypto);
    const writer = new AtomicFileWriter();
    const vault = new VaultService(vaultDirectory, keyManager, writer);
    const sessions = new SessionService(vaultDirectory, keyManager, writer);
    const securitySettings = new SecuritySettingsService(vaultDirectory, keyManager, writer);
    const search = new SearchService(vault);
    const importService = new ImportService(vault);
    const exportAudit = new ExportAuditService(vaultDirectory, keyManager, writer);
    const exportService = new ExportService(vaultDirectory, vault, securitySettings, exportAudit, () => app.getPath('documents'));
    const keys = new VaultKeyService(vault, keyManager, crypto, writer);
    const pins = new PinLockService(vaultDirectory, keyManager, crypto, writer);
    const gate = new OperationGate();
    const throttle = new UnlockThrottleService();
    const recoveryThrottle = new UnlockThrottleService();
    const closeReadyWindows = new WeakSet<BrowserWindow>();

    // File → Recent Files shows paths only while the vault is open.
    setRecentFilesProvider(() => (vault.unlocked ? vault.listRecentFiles().map((entry) => entry.path) : []));

    function updateWindows(locked: boolean): void {
      for (const window of BrowserWindow.getAllWindows()) {
        setWindowLocked(window, locked, idleLock.getSettings().contentProtection);
      }
      refreshRecentFilesMenu();
    }

    async function getState(): Promise<VaultState> {
      const base = await vault.getState();
      return {
        ...base,
        pinUnlock: !base.unlocked && pins.available,
        pinAttemptsLeft: base.unlocked ? 0 : pins.remainingAttempts,
        recoveryAvailable: base.initialized && keys.recoveryAvailable,
      };
    }

    // requirePassword: the next unlock needs the master password even when a PIN is set.
    async function lockVault(forceRendererReset = false, requirePassword = false): Promise<VaultState> {
      if (vault.unlocked) {
        await pins.prepareLock(!requirePassword).catch(() => pins.discardSealed());
      }
      if (requirePassword) {
        pins.reset();
      }
      vault.lock();
      idleLock.notifyLocked();
      for (const window of BrowserWindow.getAllWindows()) {
        setWindowLocked(window, true, idleLock.getSettings().contentProtection);
        if (forceRendererReset && !window.webContents.isDestroyed()) {
          window.webContents.reload();
        }
      }
      refreshRecentFilesMenu();
      return getState();
    }

    // Shared by every way of opening the vault. fullUnlock: the master password or recovery key was used.
    async function finishUnlock(fullUnlock: boolean): Promise<VaultState> {
      if (fullUnlock) {
        await pins.load();
      }
      idleLock.setSettings(await securitySettings.load());
      updateWindows(false);
      idleLock.notifyUnlocked();
      return getState();
    }

    // Password checks inside the unlocked app count toward the same slow-down as the lock screen.
    async function checked<T>(operation: () => Promise<T>): Promise<T> {
      throttle.assertAllowed();
      try {
        const result = await operation();
        return result;
      } catch (error) {
        if (error instanceof WrongPasswordError) {
          const retrySeconds = throttle.recordFailure();
          throw new Error(`${error.message} Next attempt allowed in ${retrySeconds} seconds.`);
        }
        throw error;
      }
    }

    const idleLock = new IdleLockService({
      getSystemIdleSeconds: () => powerMonitor.getSystemIdleTime(),
      subscribeOsLock: (listener) => {
        powerMonitor.on('lock-screen', listener);
        return () => powerMonitor.removeListener('lock-screen', listener);
      },
      onRequest: (reason) => {
        for (const window of BrowserWindow.getAllWindows()) {
          if (!window.webContents.isDestroyed()) {
            window.webContents.send(RENDERER_EVENTS.securityLock, reason);
          }
        }
      },
      onForce: () => {
        void gate.run(() => lockVault(true));
      },
    });

    async function initializeVault(password: string): Promise<VaultState> {
      try {
        await vault.initialize(password);
        await securitySettings.save({ ...DEFAULT_SECURITY_SETTINGS });
        throttle.reset();
        return await finishUnlock(true);
      } catch (error) {
        await lockVault();
        throw error;
      }
    }

    async function unlockVault(password: string): Promise<VaultState> {
      throttle.assertAllowed();
      try {
        await vault.unlock(password);
        throttle.reset();
        return await finishUnlock(true);
      } catch (error) {
        vault.lock();
        idleLock.notifyLocked();
        const retrySeconds = throttle.recordFailure();
        const message = error instanceof Error ? error.message : 'Vault unlock failed.';
        throw new Error(`${message} Next attempt allowed in ${retrySeconds} seconds.`);
      }
    }

    async function unlockWithPin(pin: string): Promise<VaultState> {
      const dek = await pins.open(pin);
      try {
        await vault.unlockWithKey(dek);
        return await finishUnlock(false);
      } catch (error) {
        vault.lock();
        idleLock.notifyLocked();
        throw error;
      } finally {
        dek.fill(0);
      }
    }

    async function resetWithRecoveryKey(recoveryKey: string, newPassword: string): Promise<VaultState> {
      recoveryThrottle.assertAllowed();
      try {
        await keys.resetWithRecoveryKey(recoveryKey, newPassword);
      } catch (error) {
        vault.lock();
        idleLock.notifyLocked();
        const retrySeconds = recoveryThrottle.recordFailure();
        const message = error instanceof Error ? error.message : 'The password could not be reset.';
        throw new Error(`${message} Next attempt allowed in ${retrySeconds} seconds.`);
      }
      recoveryThrottle.reset();
      throttle.reset();
      return finishUnlock(true);
    }

    async function applySecuritySettings(settings: SecuritySettings): Promise<SecuritySettings> {
      const saved = await securitySettings.save(settings);
      idleLock.setSettings(saved);
      idleLock.recordActivity();
      return saved;
    }

    const createWindow = (): BrowserWindow => {
      const window = createMainWindow(
        (candidate) => closeReadyWindows.has(candidate) || !vault.unlocked,
      );
      window.on('blur', () => idleLock.windowBlurred());
      window.on('focus', () => idleLock.windowFocused());
      return window;
    };

    registerIpcHandlers({
      gate,
      getState,
      unlockWithPin,
      resetWithRecoveryKey,
      getKeyStatus: async () => ({ pinEnabled: pins.enabled, recoveryKeyCreatedAt: vault.recovery?.createdAt ?? null }),
      changePassword: (current, next) => checked(async () => {
        await keys.changePassword(current, next);
        throttle.reset();
      }),
      setPin: (password, pin) => checked(async () => {
        PinLockService.validatePin(pin);
        await keys.verifyPassword(password);
        throttle.reset();
        await pins.setPin(pin);
      }),
      removePin: () => pins.removePin(),
      createRecoveryKey: (password) => checked(async () => {
        const result = await keys.createRecoveryKey(password);
        throttle.reset();
        return { recoveryKey: result.recoveryKey ?? '', createdAt: result.recoveryCreatedAt ?? '' };
      }),
      removeRecoveryKey: (password) => checked(async () => {
        await keys.removeRecoveryKey(password);
        throttle.reset();
      }),
      vault,
      sessions,
      search,
      importService,
      exportService,
      securitySettings,
      initializeVault,
      unlockVault,
      lockVault: (requirePassword) => lockVault(false, requirePassword),
      recordActivity: () => idleLock.recordActivity(),
      applySecuritySettings,
    });
    app.on('browser-window-created', (_event, window) => {
      window.webContents.on('render-process-gone', () => {
        if (vault.unlocked) {
          void gate.run(() => lockVault(true));
        }
      });
    });
    ipcMain.on(IPC_CHANNELS.closeReady, (event) => {
      assertTrustedSender(event.sender);
      const window = BrowserWindow.fromWebContents(event.sender);
      if (window) {
        closeReadyWindows.add(window);
        window.close();
      }
    });
    ipcMain.on(IPC_CHANNELS.menuClick, (event, menuItemId: unknown) => {
      assertTrustedSender(event.sender);
      const window = BrowserWindow.fromWebContents(event.sender);
      const item = window ? menuFor(window)?.getMenuItemById(String(menuItemId)) : null;
      if (item) {
        item.click(undefined, undefined, event.sender);
      }
    });
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
    app.on('before-quit', () => {
      idleLock.dispose();
      pins.reset();
      vault.lock();
    });
    app.on('window-all-closed', () => {
      idleLock.notifyLocked();
      pins.reset();
      vault.lock();
      if (process.platform !== 'darwin') {
        app.quit();
      }
    });
  }).catch(() => {
    app.quit();
  });

  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window) {
      if (window.isMinimized()) {
        window.restore();
      }
      window.focus();
    }
  });
}
