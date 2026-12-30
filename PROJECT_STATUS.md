# SecuredNotePad — Project Status Report

**Generated:** 2026-12-29 (updated after the Notepad++ feature update)  
**Release focus:** Windows 11 x64 only (per user decision)  
**Current version:** 0.3.0 (built and installer-tested 2026-12-29: recovery key, password change, PIN, Locked banner view, smaller fonts, code colours + Batch, unencrypted files with write-back, File → Recent Files)

---

## 1. Project Summary

SecuredNotePad is a security-first, Notepad++-style desktop text editor for Windows 11. Its two mandatory properties are:

1. **Every note is always encrypted at rest** — notes, autosaves, backups, sessions, recent-file history and security settings are written only as authenticated ciphertext.
2. **The screen blanks under inactivity** — an automatic idle lock hides all content behind a blank screen inside the app window (other programs are not affected) that requires the master password again.

**Technology stack**

| Area | Choice |
|---|---|
| Runtime | Electron 45, Node.js 24 |
| Language | TypeScript (strict mode) |
| UI | React 19, CodeMirror 6 |
| Crypto | Argon2id (KEK),libsodium XChaCha20-Poly1305 (AEAD), wrapped DEK |
| Text encodings | iconv-lite 0.7.4 (MIT) for legacy code pages |
| Packaging | electron-builder — NSIS installer + portable executable |
| Tests | Vitest (63 tests in 11 files) + two Playwright Electron UI suites |

**Security model**

- Master password → Argon2id KEK (64 MiB, 3 iterations, 2 lanes, per-vault salt).
- Random DEK per vault, wrapped by the KEK. A password change re-encrypts the vault under a new DEK; the recovery key and PIN reach the DEK through sealed boxes (see the 2026-12-29 key update).
- Every payload is AEAD-encrypted with a fresh nonce; format/KDF/wrapped-key/timestamp/context metadata are authenticated as associated data.
- Wrong passwords, modified ciphertext and tampered metadata fail closed.
- Keys live only in the main process and are zeroized on lock/exit; renderer never sees keys or the password.
- All I/O is atomic (temp file → fsync → rename) with three rotating encrypted backups.

**User experience**

Classic Windows/Notepad++ look: native File/Edit/Search/View/Security/Help menus, compact toolbar, light theme, editor tabs with drag-and-drop reorder, optional Document List and Find-in-Vault panels, and a classic status bar showing cursor, selection, encoding, EOL, language and encrypted-save state.

---

## 2. Tasks Completed

### Milestone 1 — Foundation and security core ✅

- Electron/React/TypeScript scaffold with hardened main/preload/renderer boundaries (context isolation, sandbox, no Node integration, CSP, denied navigation/webviews/permissions, dev tools disabled when packaged).
- Argon2id KEK derivation and random wrapped DEKs (CryptoService, KeyManager).
- XChaCha20-Poly1305 authenticated encryption with fresh nonces and associated-data enforcement.
- Versioned, schema-validated `snp1` vault/note files (Zod schemas).
- AtomicFileWriter with serialized per-file writes, fsync and 3 encrypted backups.
- Minimal vault UI: create/unlock/lock, note create/save/open.
- Milestone status recorded in `DESIGN_AND_IMPLEMENTATION_PLAN.md`.

### Milestone 2 — Editor MVP ✅

- Multi-tab CodeMirror 6 editing with per-tab undo history, close and drag/drop reorder.
- Lazy-loaded syntax highlighting for 59 languages (own Batch highlighter, Markdown with coloured code fences), Notepad++-like colour style and depth-coloured brackets (src/renderer/editor/codeColors.ts, batchLanguage.ts); title extension picks the language; language, line-ending and wrap controls.
- In-note find/replace (CodeMirror search panel) and cross-note "Find in Vault" (case/regex, in-memory only, 200-result cap, no plaintext index).
- Plaintext import via native file dialog (10 MiB cap, immediately encrypted).
- Bounded revision-aware autosave (750 ms idle / 2 s max) — an older autosave can never clear newer edits.
- Encrypted session persistence: open tabs, active tab, cursors, recent notes.
- Clean-close flush protocol and crash recovery from the latest valid encrypted checkpoint.
- Legacy Milestone-1 vault compatibility (backfill of new metadata fields).

### Milestone 3 — Idle lock and unlock ✅

- Main-process idle detection combining system idle time with renderer activity.
- Configurable timeout 15 s – 60 min (default 120 s), encrypted `SecuritySettingsService` persistence.
- Lock sequence: flush saves → persist session → clear renderer state → "Locked" banner view in this window (src/renderer/LockedShell.tsx, 3 clicks → PIN/password form) + optional capture protection (no kiosk, no always-on-top, since 12-29) → zeroize keys.
- Forced fallback: reload-and-lock after 5 s if the renderer never acknowledges.
- Lock triggers: idle, manual (toolbar/menu), optional window-blur (delay 0–300 s), OS session lock.
- Failed-unlock exponential backoff: 1 → 2 → 4 → 8 → 16 → 30 s cap.
- Full unlock restoration of notes, tabs, cursors and window mode.
- Security Settings dialog in the UI.

### Milestone 4 — Hardening and packaging (Windows-only) ✅

- IPC sender validation on every channel (`ipcSecurity.ts`), renderer-crash auto-lock, webview denial, dialog safety, insecure-content blocking.
- `electron-builder` configuration for NSIS installer + portable executable; native Argon2 binaries unpacked from ASAR.
- Generated original app icon (`assets/icon.svg` → `icon.png`), third-party license notices (`THIRD_PARTY_NOTICES.md`, 73 production packages).
- `verify-package` script: ASAR entry checks, CSP assertions, no devDependencies, native binding presence, window-hardening source assertions.
- Windows-only GitHub Actions workflow (test → build → package → verify → install-test → publish artifacts) — kept out of the public repository for now; to be added later.
- Narrowed dependency overrides; `npm audit` reports **0 vulnerabilities** (production and dev).
- Silent Windows install → both installed-app security suites → uninstall validation.
- Portable executable launch/window smoke test.
- Classic Notepad++-style desktop UI (native menus, toolbar, light theme, optional panels) with menu-action IPC bridging accelerators to React.

### Notepad++ feature update (2026-12-29) ✅

- **Encoding menu:** ANSI, UTF-8, UTF-8-BOM, UTF-16 BE/LE BOM and 52 character sets in 17 groups (Arabic … Vietnamese). Choosing one reads the same bytes again in that encoding ("Encode in"); "Convert to ANSI/UTF-8/UTF-8-BOM/UTF-16 BE/LE" keeps the text and warns before characters would be lost. The active encoding is ticked in the menu and shown in the status bar. Notes store their encoding inside the encrypted payload.
- **EOL Conversion:** Windows (CR LF), Unix (LF) and Macintosh (CR).
- **Find / Replace / Mark dialog** (non-modal, Ctrl+F / Ctrl+H / Ctrl+M): Normal, Extended (\n \r \t \0 \x \u \o \d \b) and Regular expression modes, ". matches newline", match case, whole word, wrap around, backward direction, in selection; Find Next, Count, Find All in current / all opened documents (results panel), Replace, Replace All, Replace All in all opened documents, Mark All / Clear marks. F3 / Shift+F3, Select and Find Next/Previous (Ctrl+F3), Go to line/offset (Ctrl+G), Go to matching brace (Ctrl+B).
- **Edit menu:** Insert date/time; indent; Convert Case (UPPER, lower, Proper, Proper blend, Sentence, Sentence blend, iNVERT, ranDOm); Line Operations (duplicate, delete, remove duplicate / consecutive duplicate / empty / blank lines, join, move up/down, insert blank line above/below, sort lexicographic / ignoring case / integer / decimal / length ascending and descending, reverse, randomize); Comment/Uncomment (line and block); Blank Operations (trim trailing / leading / both, EOL to space, TAB↔space); Convert Selected Text (Base64, URL, HTML entities, hex).
- **Open (Ctrl+O):** multi-select, "All types" plus 59 language file types; encoding (BOM, UTF-8, UTF-16 without BOM, ANSI fallback) and line endings detected; binary files refused; 10 MiB per file; each file becomes an encrypted note. Languages grew from 20 to 59 (Go, Rust, Ruby, Kotlin, Swift, TOML, Dockerfile, LaTeX, VB.NET …).
- **2026-12-29 (later): unencrypted files.** Opened files stay linked (note payload `plainFile` {path, warnedAt}, encrypted); Save writes back to the file unencrypted after a one-time warning per file (ExportService.savePlainFile, IPC notes:save-plain-file); Save As links the note to the new file. New vaults default to export policy **Normal**; Strict still blocks both. Tabs show an orange open padlock; the Save button reads "Save to file".
- **2026-12-29: File → Recent Files** (last 10, vault index `recentFiles` {path, noteId}, encrypted; menu rebuilt on change and on lock/unlock, empty while locked; ImportService.openRecentFile asks disk vs encrypted copy when they differ; IPC files:open-recent / files:clear-recent).
- **Save As (Ctrl+Alt+S) to a plain file of any type** in any encoding and line ending, governed by a new **export policy** in Security Settings: **Strict (default) = turned off**; Normal = allowed after an in-app warning plus a native confirmation; refuses the vault folder; warns before characters are lost; every copy is recorded in an encrypted export log (`export-audit.snp`: date, note id, file type, encoding, size — no path, no text). Old settings files without the field load as Strict.
- Editor shortcuts (Ctrl+D, Ctrl+U, Ctrl+F, F3 …) are handled in the renderer before CodeMirror's own bindings; the menu shows them with `registerAccelerator: false`, so a key never runs twice. Ctrl+Alt combinations that type AltGr characters are left alone.

### Password change, recovery key, PIN lock screen and Ctrl+L (2026-12-29) ✅

- **Change master password** (Security → Change Master Password…, or the Security Settings dialog): needs the current password, counts wrong tries toward the same unlock slow-down. The whole vault is encrypted again under a **new vault key (DEK)**, not only re-wrapped: every encrypted file's header carries the wrapped key inside its authenticated data, so every file has to be rewritten anyway, and a new key makes stolen copies of the old files useless with the old password. The new vault is written to `vault.key-change`, then the folders are swapped (`vault` → `vault.previous`, new → `vault`) and the old folder, with its old-key backups, is deleted. If the change is interrupted, the next start keeps the old vault whenever it is whole (the change was never reported as done), otherwise uses a complete new folder; leftovers are removed. Notes, settings, session, export log and PIN file are all carried; an unknown encrypted file in the vault folder stops the change instead of being lost. A request gate keeps autosave, locking and the key change from overlapping.
- **Recovery key** (Security → Recovery Key…): 200 random bits shown once as 8 groups of 5 Crockford Base32 characters (O/0 and I/L/1 mix-ups are forgiven); the user must tick "I have saved my recovery key" to close. The vault key is sealed (libsodium sealed box) to a key pair derived from it; `recovery.snp` holds only that sealed copy, and the public key sits inside the encrypted index, so it cannot be swapped. Because it is public-key sealing, the **same recovery key survives password changes** (the new vault key is sealed to it again). Making a new one or removing it re-encrypts the vault with a new key, so the old recovery key stops working. On the lock screen, **"Forgot your password? Use your recovery key"** sets a new master password and unlocks (wrong keys are slowed down). Creating it needs the master password, so someone at an unlocked PC cannot make one for later.
- **PIN for the lock screen** (Security → PIN…): letters, digits and symbols, 4–64 characters, set with the master password. After an idle timeout, Lock Now / Ctrl+L, blur lock or Windows lock, the lock screen asks for the **PIN** ("Use the master password instead" is offered). `pin.snp` (encrypted with the vault key) holds only an Argon2id salt and a public key; at lock time the vault key is sealed to that key **in memory only** and the key itself is wiped as before. 5 wrong PINs, closing the app, or **Security → Lock and Require Master Password** discard the sealed copy, and only the master password works. So the PIN cannot be guessed from the files on disk.
- **Ctrl+L** locks from anywhere in the app (editor, dialogs); it is now handled in the editor window like the other shortcuts, so it also works with keys sent by on-screen keyboards or remote-desktop tools (those arrive without a key code; Ctrl+D and the other shortcuts now accept them too). The toolbar lock button shows "(Ctrl+L)".
- **Blank lock screen** (2026-12-29): after any lock (idle, Ctrl+L, Lock Now, blur, Windows lock, password-only lock) the window shows only black with one **Unlock** button; clicking it (or Enter) shows the PIN / password / recovery form, and Esc goes back to blank. A lock that came with an error shows the form so the error is seen. App start still opens on the password form. The lock suite checks the blank screen shows nothing of the vault, and Esc.
- After creating a new vault, a banner suggests making a recovery key.
- Older vaults open unchanged (the recovery field is optional). A vault that has a recovery key cannot be opened by version 0.2.0 or older.

### Developer info and Apache 2.0 license (2026-12-29) ✅

- Developer: Jose Rodriguez <jrpcone@gmail.com>, https://github.com/jorodriguezpr, https://microrepair.net.
- License changed from ISC to **Apache-2.0**: official `LICENSE` text (same file as SysMeAIEngine), new `NOTICE`, `package.json` license/author/homepage, installer copyright "Copyright © 2026 Jose Rodriguez"; LICENSE and NOTICE are packaged with the app.
- Every code file (77: `src`, `tests`, `scripts`, config files, CSS, HTML) starts with the developer + Apache 2.0 header and `SPDX-License-Identifier: Apache-2.0`; each file's line endings were kept.
- Help → About shows version, developer, email, GitHub, site, copyright and license, with "Visit website" / "Visit GitHub" buttons.

### Final verification results (all passing)

| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm test` | 63 / 63 tests pass (11 files; new on 12-29: text-codec, find-engine, text-operations, open-save-as, keys-pin) |
| Editor/crash-recovery Electron suite | Pass (now also Replace All, case, Ctrl+D, sort, duplicates, Convert to UTF-16 LE, EOL, Strict Save As) |
| Idle-lock Electron suite | Pass (now also Ctrl+L, PIN after Ctrl+L and after idle lock, wrong-PIN count, password-only lock, password change, recovery-key reset, PIN/recovery key not in any file) |
| Real Windows key press (SendKeys) | Ctrl+L locks, Ctrl+D duplicates the line |
| `npm run dist:win` | NSIS `SecuredNotePad-Setup-0.2.0-x64.exe` (119.7 MB) + `SecuredNotePad-0.2.0-portable-x64.exe` (108.1 MB), rebuilt 2026-12-29 07:25 as 0.2.0. **These packages do not yet contain the password/recovery/PIN update**; it was tested from the source build (`npm run build` + both Electron suites) and needs a version bump and `npm run dist:win`. |
| `npm run verify:package` | Pass (1,831 ASAR entries; Argon2 verified) |
| Silent install + installed-app suites + uninstall | Pass |
| Portable launch check | Pass |
| `npm audit` | 0 vulnerabilities |

Test processes and temporary vaults were cleaned up; no leftover Electron processes remain.

---

## 3. Release Artifacts

- `release/SecuredNotePad-Setup-0.2.0-x64.exe` — Windows installer
- `release/SecuredNotePad-0.2.0-portable-x64.exe` — portable executable
- `release/win-unpacked/SecuredNotePad.exe` — unpacked build
- `release/SecuredNotePad-Setup-0.2.0-x64.exe.blockmap` — update-diff metadata (blockmap usable only if auto-update is wired later)

**Note:** Packages are currently **unsigned** — no code-signing certificate is configured.

---

## 4. What Is Pending

### Planned from the design (not yet implemented)

1. **Note delete** — no delete command or IPC yet.
2. **Export workflows** — plaintext Save As with Strict/Normal policy and encrypted audit log is done (2026-12-29). Still missing: password-protected encrypted `.snp` export, PDF export, and a screen to view the export log.
3. **Large-file safeguards** — warning threshold, reduced highlighting or read-only mode for very large documents.
4. **Font selection / theme switching** — only the one classic light theme exists; font family/size choice is not exposed.
5. **Printing / print preview** — not implemented.

### Milestone 5 — Optional enhancements (deferred by design)

- Additional language modes and advanced Notepad++-style shortcuts.
- Multi-window support.
- Controlled print/PDF workflows.
- Public-key sharing of encrypted notes (wrapped-DEK sharing).
- Optional end-to-end encrypted synchronization.

### Release/infrastructure items

6. **Code signing** — Windows packages are unsigned; SmartScreen will warn until a certificate is configured.
7. **Auto-update** — update feed not wired (blockmap is produced but unused).
8. **CI run** — the GitHub Actions workflow is not in the public repository yet; its steps have only been run locally.
9. **Cross-platform validation** — Linux code paths remain but packaging/Linux UI validation was intentionally skipped (user requested Windows-only). Linux/macOS targets would need their own packaging config if ever desired.

### Known limitations (documented, by design)

- JavaScript immutable strings mean RAM key erasure is best-effort, not guaranteed.
- Content protection is platform-supported best effort; it cannot defeat an OS-level capture or photography.
- The lock screen protects the app's own windows only.
- Native CDP keyboard injection in tests cannot trigger Electron accelerator tables; menu/toolbar paths are used instead (accelerators work for real users). Renderer-handled editor shortcuts (Ctrl+H, Ctrl+D …) can be tested with key presses.
- **Running the Electron suites on an unattended PC:** the idle lock uses the larger of app idle time and Windows idle time. Playwright key presses do not reset Windows idle time, so if nobody has touched the PC for longer than the timeout (120 s) the app locks itself right after unlock and the suites fail at the second "New" click. Use the PC during the run, or keep Windows from going idle (a zero-pixel mouse move every 15 s was used on 2026-12-29). Do not add a test switch that weakens the idle lock.
- Deleting the old vault folder after a password change does not securely erase it: on an SSD the old encrypted files may still be readable by forensic tools. They are encrypted under the old vault key, which only the old password (or an old recovery key) opens.
- The PIN sealed copy lives in the app's memory while locked; someone able to read the process memory could try PINs against it offline. This is the same trust level as the unlocked app itself.
- "ANSI" means Windows-1252 (Western European), the code page of English/Spanish Windows systems.

---

## 5. Key Commands

```powershell
npm ci                      # install
npm run dev                 # development launch
npm run typecheck           # TypeScript
npm test                    # 27 backend tests
npm run test:e2e            # both Electron UI suites
npm run dist:win            # NSIS + portable (also regenerates icons/notices)
npm run verify:package      # ASAR/CSP/native-binding checks
npm run test:package:windows
```

---

## 6. Repository Map (summary)

- `src/main/` — Electron main process: `index.ts` (lifecycle, idle-lock wiring, menu click bridge), `windows.ts`, `menu.ts`, `ipc.ts` (validated channels), `ipcSecurity.ts`, `security.ts`, `lockWindows.ts`, `security/IdleLockService.ts`, `security/UnlockThrottleService.ts`.
- `src/main/vault/` — `CryptoService`, `KeyManager`, `VaultService`, `VaultFile`, `AtomicFileWriter`, `SessionService`, `SearchService`, `ImportService`, `SecuritySettingsService`.
- `src/preload/` — narrow typed API bridge (`SecuredNotePadApi`).
- `src/renderer/` — React UI: `App.tsx`, `EditorWorkspace.tsx`, `DesktopToolbar.tsx`, `editor/CodeEditor.tsx`, `editor/TabBar.tsx`, `editor/StatusBar.tsx`, `SearchPanel.tsx`, `SettingsDialog.tsx`, `styles/desktop.css`.
- `src/shared/` — constants, types, Zod schemas, language list.
- `tests/` — 6 Vitest files + 2 Electron smoke suites + install test script.
- `scripts/` — icon/notice/verify/install-test tooling.
- `DESIGN_AND_IMPLEMENTATION_PLAN.md` — full design with per-milestone status.
- `RESUME_STATUS.md` — previous handoff checkpoint (superseded by this report).
