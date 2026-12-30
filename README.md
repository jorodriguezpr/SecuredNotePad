# SecuredNotePad

An independent, security-first Notepad++-style desktop application for Windows 11. The UI follows a classic Windows desktop layout with native menus, a compact toolbar, light editor tabs, optional document/search panels and a status bar. This repository currently implements **Milestone 1: Foundation and security core**, **Milestone 2: Editor MVP** and **Milestone 3: Idle lock and unlock**.

## Implemented in Milestone 1

- Electron, TypeScript and React project with separate main, preload and renderer builds.
- Hardened `BrowserWindow`: sandbox, context isolation, no Node integration, denied navigation/windows/permissions and production DevTools disabled.
- Typed, allowlisted IPC for vault and note operations.
- Argon2id password-based KEK derivation.
- Random per-vault DEK wrapped by the KEK.
- XChaCha20-Poly1305 authenticated encryption with a fresh nonce per save.
- Versioned, validated `snp1` note and vault-index files.
- Main-process-only key storage with best-effort zeroization on lock.
- Atomic same-directory temporary-file replacement and three encrypted backups.
- Minimal UI for vault creation/unlock/lock and encrypted note create/save/open.
- Tests for encryption round trips, wrong passwords, tampering, authenticated metadata, interrupted replacement, backups and plaintext leakage.

## Implemented in Milestone 2

- Multi-tab CodeMirror 6 editing with per-tab undo history, close and drag/drop reorder.
- Syntax colours for 59 languages (Markdown with coloured code fences, HTML, JavaScript, JSON, XML, Python, PHP, Java, PowerShell, Batch, Shell …) in a Notepad++-like light style: tags, attributes, keywords, strings, comments and numbers in distinct colours; brackets coloured by nesting depth (not inside strings or comments) with a stronger matching-bracket highlight. Typing a file name with a known extension in the title (deploy.ps1, index.html) picks the language. Auto-closing brackets/tags, indentation, folding and completion come from CodeMirror.
- Current-note find/replace with case and regex options through CodeMirror.
- Case-sensitive or regex search across all decrypted notes, in memory only and capped at 200 results.
- Plaintext import through a main-process file dialog, limited to 10 MiB and immediately stored as an encrypted note.
- Language, LF/CRLF, wrapping, line/column, selection and encrypted-save status controls.
- Idle-debounced autosave after 750 ms with a maximum two-second delay during continuous typing.
- Revision-aware saves so an older autosave cannot clear newer edits.
- Encrypted open-tab, active-tab, cursor and recent-note persistence.
- Clean-close flushing and crash recovery from the latest encrypted autosaves and session.
- Keyboard shortcuts for new, import, save, save-all, close, lock, find, global search and tab navigation.

## Implemented in Milestone 3

- Main-process idle detection using both system idle time and renderer activity.
- Configurable 15-second to 60-minute timeout, defaulting to 120 seconds.
- Automatic flush and encrypted save before locking.
- Locked view inside the app window only: the window keeps its size and shows the app's look with a "Locked" banner (no note content); 3 clicks on the banner open the PIN/password form, Esc goes back. No kiosk, no always-on-top: other programs and remote desktop sessions keep working. Optional screen-capture protection of this window while locked.
- Renderer editor, search and session state clearing on lock; main-process key zeroization.
- Forced lock and renderer reset after five seconds if the normal lock request is not acknowledged.
- Manual Ctrl+L lock, optional window-blur lock and OS-session lock integration.
- Exponential failed-unlock backoff: 1, 2, 4, 8, 16 and then 30 seconds.
- Encrypted security settings with validation and authenticated-tamper rejection.
- Unlock restoration of notes, tabs, cursor state and window protection mode.
- Isolated Electron tests for idle blanking, throttling, manual lock, OS lock, blur lock and recovery.

## Implemented in Milestone 4 (Windows packaging and desktop UI)

- Windows-only hardening and packaging: NSIS installer and portable executable.
- Native Windows application menu: File, Edit, Search, View, Security and Help with working accelerators.
- Classic Notepad++-style desktop look: compact toolbar, light theme, editor tabs, optional document list and "Find in Vault" panel, and a classic status bar.
- IPC sender validation, renderer-crash locking and additional window hardening (webview denied, dialog safety, insecure content blocked).
- Package verification: ASAR contents, CSP, no dev dependencies, unpacked native Argon2 binary.
- Third-party license notices generated from production dependencies; `npm audit` reports zero vulnerabilities with minimized dependency overrides.
- Windows packages are built and checked locally with `npm run release:windows` and `npm run test:package:windows` (a GitHub Actions workflow will be added later).
- Silent NSIS install → installed-app security suites → uninstall validation completed locally.

Windows packages are currently unsigned because no code-signing certificate is configured.

## Password, recovery key and PIN

- **Change master password** (Security menu or Security Settings): the vault is encrypted again under a new key, written to a separate folder and swapped in, so an interruption never leaves a half-changed vault.
- **Recovery key:** shown once as 8 groups of 5 characters. "Forgot your password?" on the lock screen sets a new password with it. It keeps working after password changes; making a new one or removing it makes the old one stop working.
- **PIN:** after the screen locks (idle timeout, Ctrl+L, blur or Windows lock) the PIN opens the vault again while the app stays open. Closing the app, 5 wrong PINs or **Lock and Require Master Password** mean the master password is needed. The PIN cannot be guessed from the files on disk.
- **Ctrl+L** locks immediately from anywhere in the app.
- **Blank lock screen:** after any lock the window is plain black with only an **Unlock** button. Click it (or press Enter) to see the PIN or password form; Esc on the form goes back to the blank screen. When the app starts, the password form shows right away.

## Notepad++-style editing features

- **Encoding menu:** ANSI, UTF-8, UTF-8-BOM, UTF-16 BE/LE BOM and 52 character sets (Arabic, Baltic, Celtic, Cyrillic, Central European, Chinese, Eastern European, Greek, Hebrew, Japanese, Korean, North European, Thai, Turkish, Western European, Vietnamese). Picking an encoding reads the bytes again in it; "Convert to …" keeps the text and changes the encoding used for plain-file copies.
- **EOL Conversion:** Windows (CR LF), Unix (LF), Macintosh (CR).
- **Find / Replace / Mark** (Ctrl+F, Ctrl+H, Ctrl+M): Normal, Extended and Regular-expression modes, whole word, match case, wrap around, backward, in selection, ". matches newline"; Count, Find All (current or all open notes), Replace All (current or all open notes), Mark All; F3 / Shift+F3, Ctrl+F3, Go to (Ctrl+G), matching brace (Ctrl+B).
- **Edit menu:** date/time, indent, case conversion, line operations and sorting, comment/uncomment, blank operations, and Base64/URL/HTML/hex conversion of the selection.
- **Open (Ctrl+O):** any number of files of 59 types; encoding and line endings are detected. Each file gets an encrypted copy in the vault and stays linked to its file (orange open-padlock on the tab): **Save (Ctrl+S) writes it back to the same file, unencrypted**, in its own encoding and line endings. The first save of each file asks for confirmation; after that it is quiet.
- **File → Recent Files:** the last 10 files opened or saved with Save As (newest first, full paths, Alt+1…0), plus Clear Recent Files List. The list lives in the encrypted vault index and is hidden while the app is locked. A file whose tab is open is brought forward; otherwise it is read again into its own note (no duplicates), and if the file and the encrypted copy differ the app asks which one to open.
- **Save As (Ctrl+Alt+S):** writes an unencrypted file of any type, encoding and line ending, after a warning; the note then stays linked to that file, so Save writes there. Allowed when Security Settings → Unencrypted files is **Normal** (the default for new vaults since 2026-12-29); **Strict** blocks Save As and the write-back of opened files. Every unencrypted save is recorded in an encrypted export log (no path, no text). The linked file's path is stored only inside the encrypted note.

Packaging notes and UI conventions live in `DESIGN_AND_IMPLEMENTATION_PLAN.md`.

## Requirements

- Node.js 24 or a compatible current LTS release.
- npm.
- Windows 11 (release target). The TypeScript/Electron codebase remains cross-platform in principle, but packaging and release validation are Windows-only.

## Install and run

```powershell
npm ci
npm run dev
```

The vault is stored below Electron's per-user application data directory in a `vault` subdirectory. Creating a vault requires a password of at least 12 characters. Make a recovery key afterwards (Security → Recovery Key…): without one, a forgotten password cannot be recovered.

## Validate

```powershell
npm run typecheck
npm test
npm run test:e2e
npm run build
```

`npm run build` writes main, preload and renderer artifacts to `out/`. Start the built application with:

```powershell
npm start
```

## Security model

The master password derives a KEK using Argon2id. The KEK wraps a random DEK; the DEK encrypts note and vault-index payloads using XChaCha20-Poly1305. Format, KDF, wrapped-key, timestamp and operation-context metadata are authenticated as associated data. Wrong passwords and modified ciphertext fail closed.

Only ciphertext is written for notes, the vault index and backups. Decrypted note content is available to the renderer only while the vault is unlocked. Keys never cross IPC and are zeroized on manual lock or application exit. JavaScript immutable strings and host compromise remain limitations described in the design document.

## Tests

- `tests/crypto.test.ts`: fresh nonces, associated-data enforcement, DEK unwrap, wrong-password and ciphertext/metadata tamper rejection.
- `tests/vault.test.ts`: complete create/save/lock/unlock/reopen flow, note integrity and encrypted backup/plaintext scans.
- `tests/atomic-writer.test.ts`: interrupted replacement preservation and backup rotation.
- `tests/session-search.test.ts`: encrypted sessions/recovery markers, recent notes, legacy vault compatibility, language metadata and index-free search.
- `tests/idle-lock.test.ts`: idle timing, activity reset, forced fallback, blur/OS policies, disposal and unlock throttling.
- `tests/security-settings.test.ts`: encrypted policy persistence, validation and tamper rejection.
- `tests/text-codec.test.ts`: encoding detection, every menu encoding round trip, BOMs, legacy code pages, lossy-character counts, Encode in vs Convert to, line endings.
- `tests/find-engine.test.ts`: Normal/Extended/Regex search, whole word, wrap and direction, in-selection ranges, replacement groups, zero-length regex replacements.
- `tests/text-operations.test.ts`: case conversion, line operations and sorting, blank operations and text conversions.
- `tests/open-save-as.test.ts`: opening ANSI/UTF-16 files and refusing binaries, Normal default / Strict policy, opened files saved back unencrypted with one warning per file, Save As linking, confirmation flow, chosen encoding/EOL, lossy-character warning, vault-folder refusal and the encrypted export log.
- `tests/keys-pin.test.ts`: recovery-key text format, password change with a new vault key, recovery-key reset (and survival across password changes), replacing/removing the recovery key, PIN unlock and the 5-try limit, PIN through a password change, unknown-file refusal, recovery from an interrupted key change, the request gate and the Ctrl+L shortcut.
- `tests/electron-editor-smoke.cjs`: isolated Electron UI flow covering tabs, editing, autosave, search, clean restart, simulated crash, recovery and ciphertext checks.
- `tests/electron-lock-smoke.cjs`: idle blanking (this window only, no kiosk) and content protection, unlock throttling, manual/OS/blur locking, encrypted settings restoration, Ctrl+L, PIN unlock after manual and idle locks, password-only lock, password change and recovery-key reset.

Run the Electron suites separately with `npm run test:e2e:editor` or `npm run test:e2e:lock` after building. The smoke tests use and remove temporary user-data directories; they do not open the real user vault.

## Packaging (Windows)

```powershell
npm run icons        # assets/icon.png from assets/icon.svg
npm run notices      # THIRD_PARTY_NOTICES.md from production dependencies
npm run prepare:release
npm run dist:win     # NSIS installer + portable executable
npm run verify:package
npm run test:package:windows
```

Release artifacts are written to `release/`:

- `SecuredNotePad-Setup-0.2.0-x64.exe`
- `SecuredNotePad-0.2.0-portable-x64.exe`
- `win-unpacked/SecuredNotePad.exe`

`npm audit` reports zero vulnerabilities. Windows packages are currently unsigned because no code-signing certificate is configured.

## Developer

- Jose Rodriguez <jrpcone@gmail.com>
- GitHub: https://github.com/jorodriguezpr
- Site: https://microrepair.net

The developer details also appear in Help → About SecuredNotePad and at the top of every source file.

## License

Copyright 2026 Jose Rodriguez. Licensed under the [Apache License, Version 2.0](LICENSE); see also [NOTICE](NOTICE). Third-party components keep their own licenses, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The LICENSE and NOTICE files are packaged with the application.
