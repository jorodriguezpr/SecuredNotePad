# SecuredNotePad — Design and Implementation Plan

**Document status:** Initial design  
**Target platforms:** Windows 11 and Linux  
**Primary implementation:** Node.js, Electron, TypeScript and React

## 1. Executive Summary

SecuredNotePad will be an independent Notepad++-style desktop editor with two mandatory security properties:

1. Every note is encrypted before it is written to disk. Autosaves, backups and restored sessions must also be encrypted.
2. Note content is hidden after a configurable period of inactivity. Unlocking the application requires the master password again.

The application will provide a familiar multi-tab text-editing experience, syntax highlighting, search and replace, autosave, encrypted backups, session recovery and cross-platform desktop packaging. The encrypted vault and automatic lock screen are foundational services, not optional add-ons.

The first production target is an offline, single-user desktop application. Cloud synchronization, public-key sharing and a plugin ecosystem are deferred until the core editor and security model have been verified.

## 2. Goals and Constraints

### 2.1 Functional goals

- Create, edit, rename, close and reorder notes in tabs.
- Persist every note as an authenticated encrypted `.snp` document.
- Open existing `.snp` documents after master-password verification.
- Import plaintext files into encrypted notes without creating plaintext autosaves.
- Provide syntax highlighting for common programming and markup languages.
- Provide find/replace within a note and search across vault notes.
- Restore encrypted sessions, including open tabs, cursor positions and language selections.
- Autosave frequently and recover from crashes without leaving plaintext recovery files.
- Hide all note content when idle, on manual lock and optionally on window blur or OS session lock.
- Produce installable Windows 11 and Linux artifacts.

### 2.2 Security goals

- Use established cryptographic libraries rather than custom cryptography.
- Derive a key-encryption key from the master password using Argon2id.
- Encrypt note payloads with authenticated encryption and a fresh random nonce per save.
- Keep passwords and encryption keys out of the renderer process, logs and persistent application settings.
- Prevent note text, note metadata and recent-file history from being written to disk as plaintext.
- Fail closed on an incorrect password, malformed vault or failed authentication tag.
- Make decrypted export an explicit, controlled exception rather than a normal save path.

### 2.3 Constraints and limitations

- Decrypted text must exist in application memory while the user is editing. JavaScript cannot guarantee complete erasure of every immutable string; the design uses short key lifetimes and best-effort zeroization.
- The lock screen protects application content. It cannot provide absolute protection against operating-system capture tools, external photography or a compromised host.
- Loss of the master password means loss of access unless the user deliberately created a recovery key during setup.
- Electron uses more memory than a native editor. Language modules will be lazy-loaded and inactive editors will be disposed when practical.

## 3. Scope and Priorities

### 3.1 Minimum viable product

| Priority | Feature |
|---|---|
| P0 | Encrypted note creation, opening and saving |
| P0 | Argon2id password-based key derivation and authenticated encryption |
| P0 | Automatic idle lock and manual Ctrl+L lock |
| P0 | Master-password unlock with retry throttling |
| P0 | Multi-tab plain-text editing |
| P0 | Atomic writes, encrypted autosave and encrypted backups |
| P0 | Crash recovery from the latest valid encrypted checkpoint |
| P1 | Syntax highlighting and language selection |
| P1 | Find/replace and search across notes |
| P1 | Session restoration and encrypted recent-file history |
| P1 | Editor preferences, themes and keyboard shortcuts |
| P1 | Windows 11 installer, portable executable and Linux packages |
| P2 | Controlled plaintext/PDF export in non-strict mode |
| P2 | Large-file handling and additional languages |

### 3.2 Deferred features

- Plugin marketplace and third-party plugin execution.
- Cloud accounts or mandatory network connectivity.
- Built-in terminal, debugger or compiler integration.
- Real-time collaborative editing.
- Mobile clients.
- Enterprise key escrow and centralized administration.

## 4. Technology Selection

| Layer | Selection | Reason |
|---|---|---|
| Desktop runtime | Electron | One implementation can be packaged for Windows 11 and Linux. |
| Language | TypeScript | Typed IPC, vault schemas and safer refactoring. |
| UI framework | React | Component-based tabs, dialogs, settings and lock state. |
| Editor | CodeMirror 6 | Extensible editing, syntax highlighting and accessible keyboard behavior. |
| Password KDF | `argon2` | Argon2id with configurable memory, time and parallelism costs. |
| Encryption | `libsodium-wrappers-sumo` | XChaCha20-Poly1305 authenticated encryption and secure random values. |
| Build | electron-vite / Vite | Separate main, preload and renderer builds with development hot reload. |
| Tests | Vitest and Playwright Electron | Unit, integration and desktop end-to-end coverage. |
| Packaging | electron-builder | NSIS, portable Windows executable, AppImage, deb and rpm outputs. |
| CI | GitHub Actions | Reproducible Windows and Linux build/test matrices. |

Exact dependency versions will be pinned in the lockfile when implementation begins. Native dependency builds and prebuilt binaries must be tested on both target platforms.

## 5. User Experience Design

### 5.1 Main window

The main window contains:

1. **Application menu:** File, Edit, Search, View, Security and Help.
2. **Tab bar:** note title, modified indicator, language icon, close button and context menu.
3. **Editor surface:** line numbers, active-line highlight, code folding, selection and search markers.
4. **Optional sidebar:** encrypted vault note list and search results.
5. **Status bar:** line/column, selection length, encoding, line ending, language, save state and lock state.

### 5.2 First-run flow

1. Explain that notes are always encrypted and that a forgotten password cannot be recovered by the application.
2. Ask the user to create and confirm a master password.
3. Display password-strength guidance without transmitting or logging the password.
4. Offer an optional one-time recovery key. If accepted, require the user to confirm that it has been stored safely.
5. Create an encrypted vault and open an empty note.

### 5.3 Editing behavior

- Ctrl+N creates a new encrypted note.
- Ctrl+O opens an encrypted note or imports a plaintext file.
- Ctrl+S and Ctrl+Shift+S save encrypted documents.
- Ctrl+W closes the active tab, with a modified-note confirmation if needed.
- Ctrl+F and Ctrl+H open find and replace.
- Ctrl+Tab and Ctrl+Shift+Tab move between tabs.
- Ctrl+L locks immediately.
- Autosave displays `Saving`, `Saved encrypted` or `Save failed` without exposing paths or secrets in logs.

### 5.4 Import and export

Plaintext import is an explicit conversion operation. The selected source file is read, inserted into an encrypted note and never copied into an application plaintext cache. Deleting the original source file is optional and never implicit.

Two application policies control export:

- **Strict mode, recommended default:** plaintext and decrypted PDF export are disabled.
- **Normal mode:** export requires a dedicated dialog, a second confirmation and a visible warning that the destination will not be encrypted. Export events are recorded without recording note contents.

Encrypted `.snp` export is always permitted.

## 6. Application Architecture

### 6.1 Process responsibilities

```text
+-----------------------------------------------------------+
| Electron main process                                     |
|                                                           |
|  Window lifecycle     Idle/OS lock detection              |
|  Master password      Argon2id KEK derivation             |
|  Key manager          DEK unwrap/zeroization              |
|  Vault service        Encryption/decryption               |
|  File service         Atomic writes/backups/recovery      |
|  Session service      Encrypted session and recent files  |
+----------------------------+------------------------------+
                             |
                    Narrow typed IPC API
                             |
+----------------------------+------------------------------+
| Preload                                                 |
|  Allowlisted methods only; no general Node.js access     |
+----------------------------+------------------------------+
                             |
+----------------------------+------------------------------+
| Renderer                                                |
|  React UI, CodeMirror, tabs, search, settings            |
|  Decrypted note text only while unlocked                 |
+-----------------------------------------------------------+
```

The renderer never receives the master password, KEK, DEK, wrapped keys or raw cryptographic material. It receives only the information required to render the current unlocked note.

### 6.2 BrowserWindow hardening

- `contextIsolation: true`
- `nodeIntegration: false`
- `sandbox: true`
- Explicit IPC allowlist and payload validation.
- Restrictive Content Security Policy.
- No remote application content.
- No `eval` or unrestricted dynamic module loading.
- Navigation and new-window creation denied unless explicitly required.
- Production DevTools disabled.
- No secrets in telemetry, crash messages or logs.

## 7. Encrypted Vault Design

### 7.1 Key hierarchy

**KEK — Key Encryption Key**

- Derived from `master password + random per-vault salt` using Argon2id.
- Initial parameters: 64 MiB memory, 3 iterations and 2 lanes, subject to benchmark testing on supported hardware.
- Exists only in the main process while unlocked.
- Never stored on disk or transmitted through IPC.

**DEK — Data Encryption Key**

- Random 32-byte key generated per vault.
- Used to encrypt note and session payloads.
- Wrapped with the KEK and stored in the vault header.
- A password change re-wraps the DEK without requiring every note to use a new data key.

### 7.2 Encryption algorithm

- XChaCha20-Poly1305 authenticated encryption.
- Fresh cryptographically random 192-bit nonce for every payload save.
- Authentication failure aborts the read and does not return partial plaintext.
- The vault format version and non-secret header fields are included as authenticated associated data.

### 7.3 Document model

Each note is stored in its own `.snp` file. This avoids rewriting the entire vault after every keystroke and limits corruption to one document. The session index and vault settings are separate encrypted documents.

Example header:

```json
{
  "format": "snp1",
  "cipher": "xchacha20-poly1305",
  "kdf": {
    "name": "argon2id",
    "memKiB": 65536,
    "iterations": 3,
    "lanes": 2,
    "salt": "BASE64"
  },
  "wrappedDek": "BASE64",
  "payloadNonce": "BASE64",
  "payload": "BASE64_CIPHERTEXT",
  "createdAt": "ISO_TIMESTAMP"
}
```

The decrypted payload is validated against a versioned schema and contains:

```text
noteId, title, body, language, encoding, lineEnding,
createdAt, updatedAt, cursor, selection, editorOptions
```

Filenames use generated identifiers or sanitized titles. No note body or sensitive title is written into logs or temporary filenames.

### 7.4 Password change

1. Require the current master password and unlock the vault.
2. Generate a new random KDF salt.
3. Derive a new KEK from the new password.
4. Re-wrap the existing DEK.
5. Write the new encrypted vault header atomically.
6. Verify that the new header can unwrap the DEK before deleting the previous encrypted backup.

### 7.5 Recovery key

An optional recovery key is a high-entropy random value shown once. It wraps a second copy of the DEK. It is never saved as plaintext by the application. If the user declines the recovery key, the application clearly states that password loss is unrecoverable.

**As built (2026-12-29), differs from 7.1 and 7.4:** every encrypted file's header holds the wrapped DEK and that header is authenticated data, so re-wrapping the DEK would mean rewriting every file anyway. A password change therefore re-encrypts the whole vault under a **new** DEK (written to a separate folder and swapped in), which also makes copies of the old files useless with the old password. To let the recovery key survive that, it does not wrap the DEK symmetrically: it derives an X25519 key pair, and the DEK is sealed to its public key (libsodium sealed box), whose public half is kept inside the encrypted index. A new DEK can then be sealed to it again without knowing the recovery key. The same construction, with an Argon2id-derived key pair and the sealed copy kept only in memory while locked, provides the lock-screen PIN (§8).

## 8. Automatic Lock and Screen Blanking

### 8.1 Configuration

| Setting | Default | Allowed behavior |
|---|---|---|
| Idle timeout | 120 seconds | 15 seconds to 60 minutes |
| Manual lock shortcut | Ctrl+L | Always available |
| Lock on window blur | Off initially | Immediate or delayed configurable lock |
| Lock on OS session lock | Enabled when supported | Main-process event driven |
| Retry throttling | Enabled | Exponential backoff after failed attempts |

### 8.2 Idle detection

The main process combines renderer activity timestamps with Electron `powerMonitor` system-idle information. Keyboard, mouse and other genuine activity reset the timer. A locked application cannot reset the idle timer through stale renderer callbacks.

### 8.3 Lock sequence

1. Flush pending edits through the encrypted autosave path.
2. Send a `vault:clear` command to every editor window.
3. Clear note bodies, selections, undo/redo history, search results and transient previews from the renderer.
4. Hide editor windows behind an always-on-top, kiosk-style lock window with no note content.
5. Optionally minimize editor windows and enable supported content-protection APIs.
6. Clear key references and request best-effort zeroization in the main process.
7. Require the master password for every subsequent unlock.

### 8.4 Unlock sequence

1. Accept the password only in the lock window.
2. Apply retry throttling after failures.
3. Derive the KEK and attempt to unwrap the DEK.
4. On success, read and authenticate the latest encrypted note/session documents.
5. Recreate the editor state and restore tab order and cursor positions.
6. On failure, retain the blank lock screen and reveal no vault metadata.

## 9. Autosave, Atomic Writes and Recovery

### 9.1 Autosave policy

- Start autosave after approximately 750 ms without typing.
- Force a save after a bounded interval during continuous typing, initially 2 seconds.
- Encrypt in the main process before opening any output file.
- Save on lock and before normal application exit.
- A failed save leaves the previous valid encrypted document untouched and displays an error.

### 9.2 Atomic write protocol

1. Serialize and authenticate-encrypt the complete payload.
2. Write ciphertext to a same-directory temporary file.
3. Flush the file and close it.
4. Rename it over the destination using the platform's safest atomic replacement strategy.
5. Retain the previous valid encrypted version as a backup.

Temporary files contain ciphertext only. Startup cleanup may remove abandoned ciphertext temporary files after validating that they are not needed for recovery.

### 9.3 Backups and crash recovery

- Keep the latest three valid encrypted backups per note by default.
- Include a format version and integrity validation in every backup.
- On startup, detect an interrupted write or modified-note session marker.
- Offer recovery from the latest valid encrypted checkpoint.
- Never create plaintext swap, recovery or index files.

## 10. Search and Performance Design

- Current-note search runs in the renderer against the unlocked CodeMirror document.
- Cross-note search decrypts only while unlocked and uses bounded worker execution to avoid blocking typing.
- Search indexes remain in memory and are cleared on lock; no plaintext index is persisted.
- Syntax modes are lazy-loaded.
- Large files receive a configurable warning and may use reduced highlighting or read-only mode.
- Autosave operations are serialized per note to prevent stale writes replacing newer content.

## 11. Proposed Repository Structure

```text
SecuredNotePad/
  package.json
  package-lock.json
  electron.vite.config.ts
  electron-builder.yml
  tsconfig.json
  src/
    main/
      index.ts
      windows.ts
      idleLock.ts
      ipc.ts
      security.ts
      vault/
        CryptoService.ts
        VaultService.ts
        VaultFile.ts
        KeyManager.ts
        BackupService.ts
        SessionService.ts
        SearchService.ts
    preload/
      index.ts
      api.d.ts
    renderer/
      index.html
      App.tsx
      components/
        EditorTabs.tsx
        CodeEditor.tsx
        LockScreen.tsx
        FindReplace.tsx
        StatusBar.tsx
        RecentFiles.tsx
        ExportDialog.tsx
        SettingsDialog.tsx
      stores/
        notes.ts
        settings.ts
        lockState.ts
      styles/
        app.css
    shared/
      types.ts
      constants.ts
      vault-schema.ts
      shortcuts.ts
  tests/
    crypto.test.ts
    vault.test.ts
    autosave.test.ts
    idleLock.test.ts
    exportPolicy.test.ts
    e2e/
      editor.spec.ts
      lock-screen.spec.ts
      recovery.spec.ts
  assets/
    icon.ico
    icon.png
  scripts/
    verify-package.mjs
  release/
```

## 12. Preload and IPC Contract

The preload layer exposes a small typed surface rather than generic filesystem or process access:

```text
vault.initialize(password)
vault.unlock(password)
vault.lock()
vault.changePassword(currentPassword, newPassword)
notes.list()
notes.open(noteId)
notes.create(metadata)
notes.save(noteId, body, editorState)
notes.close(noteId)
notes.importPlaintext(path)
notes.exportEncrypted(noteId, destination)
notes.exportDecrypted(noteId, destination, confirmation)
session.get()
settings.get()
settings.update(allowedSettings)
security.getLockState()
```

Every payload is validated in the main process. Paths returned by the renderer are not trusted blindly; open/save destinations are selected through main-process dialogs and checked against the requested operation.

## 13. Packaging and Distribution

### 13.1 Development commands

```powershell
cd SecuredNotePad
npm ci
npm run dev
npm run test
npm run build
npm run dist:win
npm run dist:linux
```

### 13.2 Release artifacts

- `SecuredNotePad-Setup-x.y.z.exe` — Windows 11 NSIS installer.
- `SecuredNotePad-x.y.z-portable.exe` — portable Windows executable; vault storage location must still be explicit.
- `SecuredNotePad-x.y.z.AppImage`.
- `securednotepad_x.y.z_amd64.deb`.
- `securednotepad-x.y.z.x86_64.rpm`.

Release packaging must include application icons, version metadata, license notices and dependency attribution. Windows signing and optional auto-update should use an appropriate code-signing certificate and signed update feed when available.

## 14. Test Strategy

### 14.1 Cryptographic and vault tests

- Encrypt/decrypt round trip with valid test vectors.
- Incorrect password rejected without exposing partial content.
- Modified ciphertext, truncated payload and invalid nonce rejected.
- Fresh salt per vault and fresh nonce per save.
- Password change preserves note access through DEK re-wrapping.
- Recovery-key flow works only when deliberately configured.
- Plaintext scans of note files, backups, sessions, temporary files and logs find no note text.

### 14.2 Lock-screen tests

- Idle timeout locks using fake timers and integration tests.
- Manual Ctrl+L lock works immediately.
- All note bodies, previews, search results and tab titles are hidden at lock.
- Failed unlock attempts are throttled.
- Successful unlock restores notes and cursor positions.
- OS session-lock and window-blur policies behave according to configuration.

### 14.3 Reliability tests

- Simulated interrupted writes preserve the previous valid encrypted document.
- Stale autosave cannot overwrite newer content.
- Backup rotation retains only valid ciphertext.
- Crash recovery restores the latest valid checkpoint.
- Strict export policy rejects plaintext export.
- Normal export policy requires confirmation and emits no note content to logs.

### 14.4 Platform tests

- Windows 11 installation, first run, upgrade and uninstall smoke tests.
- Linux AppImage/deb/rpm startup and vault round trip.
- Native crypto modules load on each packaged target.
- Offline operation with network access denied.
- CI runs unit tests, renderer tests, Electron integration tests and package verification.

## 15. Implementation Milestones

### Milestone 1 — Foundation and security core

**Status:** Implemented on 2026-12-28. The Electron/React foundation, encrypted vault services, minimal vault/note UI, hardened IPC, atomic writes and encrypted backups are present. TypeScript validation, production builds, runtime startup and the initial eight security/reliability tests pass.

**Deliverables**

- Electron/TypeScript/React scaffold and typed IPC.
- Main/preload/renderer security configuration.
- Argon2id KEK derivation, DEK wrapping and XChaCha20-Poly1305 encryption.
- Versioned `.snp` schema, atomic writes and encrypted backups.
- Crypto and plaintext-scan tests.

**Exit criteria**

- Notes can be created, encrypted, reopened and tamper-tested.
- Wrong passwords and modified ciphertext fail closed.
- No persisted artifact contains plaintext note content.

### Milestone 2 — Editor MVP

**Status:** Implemented on 2026-12-28. Multi-tab CodeMirror editing, lazy languages, find/replace, in-memory vault search, plaintext import, bounded revision-aware autosave, encrypted recent/session state, clean-close flushing and crash recovery are present. TypeScript, production build, thirteen backend tests and the isolated Electron UI/crash-recovery smoke test pass.

**Deliverables**

- Multi-tab CodeMirror editor, language modes, status bar and shortcuts.
- Open/save/import, recent files and encrypted session restore.
- Find/replace, cross-note search, autosave and crash recovery.

**Exit criteria**

- Multiple notes survive close/reopen with correct tab and editor state.
- Autosave and recovery work without plaintext temporary files.
- Search does not create a persistent plaintext index.

### Milestone 3 — Idle lock and unlock

**Status:** Implemented on 2026-12-28. Main-process idle/activity detection, encrypted lock policies, kiosk blanking, content protection, manual/blur/OS locking, failed-unlock backoff, renderer clearing, forced fallback and unlock restoration are present. TypeScript, twenty-seven backend tests, the production build and both isolated Electron editor and idle-lock workflows pass on Windows.

**Deliverables**

- Idle detection, manual lock, lock overlay and retry throttling.
- Renderer state clearing and main-process key lifecycle.
- Unlock restoration and configurable security policies.

**Exit criteria**

- No note content remains visible after the configured timeout.
- Unlock requires the password and restores the correct encrypted session.
- Lock/unlock passes automated and manual Windows/Linux checks.

### Milestone 4 — Hardening and packaging

**Status:** Implemented on 2026-12-28 with a Windows-only release focus. Includes runtime/IPC hardening, Windows NSIS and portable packaging, package verification, license notices, a Windows CI workflow, silent install/uninstall testing, and a classic Notepad++-style Windows desktop UI with native menus, toolbar, light editor theme and optional panels. TypeScript, 27 backend tests, production build, both Electron security suites, package verification, installed-app suites and portable launch checks pass.

**Deliverables**

- Windows and Linux installers and portable/package artifacts.
- CSP and Electron permission hardening.
- End-to-end tests, CI workflows and release verification scripts.
- User-facing security and recovery documentation.

**Exit criteria**

- Fresh Windows 11 and Linux installations can create, edit, lock, unlock and recover notes offline.
- Packages pass startup smoke tests and contain required licenses.
- Release candidate has no unresolved P0 security or data-loss defects.

### Notepad++ feature update

**Status:** Implemented on 2026-12-29. Encoding menu (Unicode variants and 52 character sets, Encode in / Convert to), CR line endings, a non-modal Find / Replace / Mark dialog with Normal, Extended and Regex modes, the Edit-menu case, line, blank, comment and text-conversion operations, multi-file Open for 59 file types with encoding detection, and plaintext Save As governed by the section 5.4 export policy (Strict by default, Normal with confirmation and an encrypted audit log). 53 backend tests, both Electron suites, package verification, installed-app suites and the portable launch check pass.

### Milestone 5 — Optional enhancements

- Additional language modes and advanced Notepad++-style shortcuts.
- Multi-window support.
- Controlled print/PDF workflows.
- Public-key sharing of encrypted notes.
- Optional end-to-end encrypted synchronization.

## 16. Release Acceptance Checklist

- [ ] Every new note is persisted only as authenticated ciphertext.
- [ ] Autosaves, backups, recent files and sessions are encrypted.
- [ ] Incorrect passwords and modified vaults fail closed.
- [ ] Idle timeout and Ctrl+L hide all note content.
- [ ] Unlock requires the master password and restores the session.
- [ ] Interrupted writes do not destroy the previous valid note.
- [ ] Strict mode prevents decrypted export.
- [ ] No passwords, keys or note contents appear in logs.
- [ ] Production windows use context isolation, sandboxing and disabled Node integration.
- [ ] Windows 11 and Linux packages pass offline smoke tests.
- [ ] Password-loss and screenshot-protection limitations are documented for users.

## 17. Risk Register

| Risk | Impact | Mitigation |
|---|---|---|
| Forgotten master password | Permanent data loss | First-run warning and optional high-entropy recovery key. |
| Interrupted autosave | Note loss/corruption | Atomic replacement, serialized saves and encrypted backups. |
| Native crypto packaging failure | Application will not start | Pin versions, test prebuilt binaries and provide node-gyp build CI. |
| Plaintext leakage through exports or caches | Confidentiality loss | Strict default policy, confirmation workflow and plaintext artifact scans. |
| Incomplete JavaScript memory erasure | Residual secrets in RAM | Main-process key isolation, short lifetimes, best-effort zeroization and documented limits. |
| External screen capture | Locked content may still be captured by a compromised host | Lock overlay, optional minimization/content protection and clear documentation. |
| Electron resource usage | Poor large-file performance | Lazy language modules, bounded search workers and large-file safeguards. |
| Third-party dependency compromise | Application or vault compromise | Lockfiles, dependency review, updates, SBOM/license generation and release scanning. |

## 18. Initial Design Decisions

1. **Use Electron and TypeScript** to support Windows 11 and Linux from one codebase.
2. **Use per-note encrypted files** rather than one monolithic vault to reduce autosave cost and corruption scope.
3. **Use envelope encryption** so password changes re-wrap the DEK rather than re-encrypting every note with a password-derived key directly.
4. **Use Argon2id and XChaCha20-Poly1305** through maintained libraries; no custom cryptographic construction.
5. **Keep all key handling in the main process** and expose only a narrow typed preload API.
6. **Default to strict encrypted-only storage.** Decrypted export is a separate, explicit policy decision.
7. **Make idle locking a P0 feature** with the same release importance as editing and saving.
8. **Build as an independent implementation** of Notepad++-style workflows, without copying Notepad++ source code or branding.
