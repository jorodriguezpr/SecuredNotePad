# SecuredNotePad

A Notepad++-style text editor for Windows 11 where every note is always encrypted. It has a classic Windows desktop layout: native menus, a compact toolbar, editor tabs, optional document and search panels, and a status bar.

## Download

Get the latest version from the [Releases page](https://github.com/jorodriguezpr/SecuredNotePad/releases):

- `SecuredNotePad-Setup-<version>-x64.exe`: installer (recommended)
- `SecuredNotePad-<version>-portable-x64.exe`: portable, no install needed

The packages are not code-signed yet, so Windows SmartScreen may warn you the first time. Choose **More info**, then **Run anyway**.

## Features

### Security
- Notes, the vault index, settings and backups are always stored encrypted: Argon2id derives a key from your master password, and notes are encrypted with XChaCha20-Poly1305.
- Autosave keeps encrypted copies as you type and recovers your work after a crash.
- **Idle lock** (15 seconds to 60 minutes, default 2 minutes), **Ctrl+L** to lock now, and optional locking when the window loses focus or Windows locks.
- The lock affects only this app. The window stays open and shows a **Locked** banner with no note content. Click the banner 3 times to enter your PIN or password. Other programs and remote-desktop sessions keep working.
- **PIN** to unlock quickly while the app stays open. After 5 wrong PINs, or after the app is closed, the master password is required.
- **Recovery key** (shown once) to set a new password if you forget the old one.
- **Change master password** safely: the vault is encrypted again and swapped in all at once.
- Wrong guesses are slowed down, and tampered files are refused.
- Optional screen-capture protection while the app is locked.

### Editing
- Tabs, find/replace (normal, extended and regular-expression modes), Mark, Go to line, and search across all notes.
- Syntax colours for 59 languages, including Markdown, HTML, JavaScript, JSON, XML, Python, PHP, Java, PowerShell, Batch and shell scripts. Brackets are coloured by depth, and tags and brackets close automatically.
- Encoding menu (UTF-8, UTF-16, ANSI and 52 character sets) and end-of-line conversion (Windows, Unix, Mac).
- Edit-menu tools: case conversion, line sorting and operations, comment/uncomment, and Base64/URL/HTML/hex conversion.

### Files
- **Open (Ctrl+O)** any text file. The app keeps an encrypted copy in the vault, and **Save (Ctrl+S)** writes back to the original file, unencrypted, in its own encoding and line endings. The first save of each file asks for confirmation. Tabs for these files show an orange padlock.
- **Save As** writes an unencrypted file after a warning. **Security Settings → Unencrypted files: Strict** blocks all unencrypted saves.
- **File → Recent Files** lists the last 10 files. The list is stored encrypted and hidden while the app is locked.

## Building from source

Requirements: Windows 11, Node.js 24 (or a current LTS) and npm.

```powershell
npm ci
npm run dev          # run in development mode
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Windows packages:

```powershell
npm run prepare:release
npm run dist:win     # NSIS installer + portable executable in release/
npm run verify:package
npm run test:package:windows
```

The vault is stored in Electron's per-user application data folder, in a `vault` subfolder. A master password must be at least 12 characters. Make a recovery key afterwards (**Security → Recovery Key…**): without one, a forgotten password cannot be recovered.

## Developer

- Jose Rodriguez <jrpcone@gmail.com>
- GitHub: https://github.com/jorodriguezpr
- Site: https://microrepair.net

## License

Copyright 2026 Jose Rodriguez. Licensed under the [Apache License, Version 2.0](LICENSE); see also [NOTICE](NOTICE). Third-party components keep their own licenses, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
