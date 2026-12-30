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

import type { ReactNode } from 'react';

interface DesktopToolbarProps {
  busy: boolean;
  onNew(): void;
  onOpen(): void;
  onSave(): void;
  onSaveAll(): void;
  onFind(): void;
  onReplace(): void;
  onFindVault(): void;
  onDocuments(): void;
  onSecurity(): void;
  onLock(): void;
}

const icons: Record<string, ReactNode> = {
  new: <><path d="M5 2h8l4 4v14H5z"/><path d="M13 2v5h5M9 12h6M12 9v6"/></>,
  import: <><path d="M4 3h10l4 4v13H4z"/><path d="M14 3v5h5M12 17V9m-3 3 3-3 3 3"/></>,
  save: <><path d="M4 3h14v17H4z"/><path d="M7 3v6h8V3M8 20v-7h8v7"/></>,
  find: <><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5M7 10h6"/></>,
  replace: <><path d="M4 7h10l-3-3M14 7l-3 3M20 17H10l3-3M10 17l3 3"/></>,
  findVault: <><path d="M4 4h13v13H4z"/><circle cx="18" cy="18" r="3"/><path d="m20 20 2 2M7 9h7M7 13h4"/></>,
  documents: <><path d="M5 3h12v18H5zM8 7h6M8 11h6M8 15h6"/></>,
  security: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2M12 2v2M12 20v2M2 12h2M20 12h2"/></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>,
};

interface ToolButtonProps {
  label: string;
  icon: string;
  onClick(): void;
  disabled?: boolean | undefined;
  shortcut?: string | undefined;
}

function ToolButton({ label, icon, onClick, disabled, shortcut }: ToolButtonProps) {
  return (
    <button type="button" className="tool-button" aria-label={label} title={shortcut ? `${label} (${shortcut})` : label} onClick={onClick} disabled={disabled}>
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {icons[icon]}
      </svg>
    </button>
  );
}

export default function DesktopToolbar(props: DesktopToolbarProps) {
  return (
    <div className="desktop-toolbar" role="toolbar" aria-label="Document toolbar">
      <ToolButton label="New" icon="new" onClick={props.onNew} disabled={props.busy} />
      <ToolButton label="Open" icon="import" onClick={props.onOpen} disabled={props.busy} />
      <ToolButton label="Save" icon="save" onClick={props.onSave} />
      <ToolButton label="Save all" icon="save" onClick={props.onSaveAll} disabled={props.busy} />
      <span className="toolbar-separator" />
      <ToolButton label="Find" icon="find" onClick={props.onFind} />
      <ToolButton label="Replace" icon="replace" onClick={props.onReplace} />
      <ToolButton label="Find in Vault" icon="findVault" onClick={props.onFindVault} />
      <ToolButton label="Document List" icon="documents" onClick={props.onDocuments} />
      <span className="toolbar-separator" />
      <ToolButton label="Security" icon="security" onClick={props.onSecurity} disabled={props.busy} />
      <ToolButton label="Lock now" icon="lock" shortcut="Ctrl+L" onClick={props.onLock} disabled={props.busy} />
      <span className="secure-status">Encrypted vault unlocked</span>
    </div>
  );
}
