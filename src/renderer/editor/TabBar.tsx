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

import { useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent } from 'react';
import type { EditorTabState } from './editorTypes';

export interface TabBarProps {
  tabs: EditorTabState[];
  activeNoteId: string | null;
  onActivate(noteId: string): void;
  onClose(noteId: string): void;
  onReorder(sourceNoteId: string, targetNoteId: string): void;
}

export default function TabBar({
  tabs,
  activeNoteId,
  onActivate,
  onClose,
  onReorder,
}: TabBarProps) {
  const [draggingNoteId, setDraggingNoteId] = useState<string | null>(null);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const focusedNoteId = tabs.some((tab) => tab.noteId === activeNoteId)
    ? activeNoteId
    : tabs[0]?.noteId ?? null;

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, noteId: string): void {
    const currentIndex = tabs.findIndex((tab) => tab.noteId === noteId);
    if (currentIndex < 0) {
      return;
    }

    let targetIndex: number | null = null;
    if (event.key === 'ArrowLeft') {
      targetIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'ArrowRight') {
      targetIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === 'Home') {
      targetIndex = 0;
    } else if (event.key === 'End') {
      targetIndex = tabs.length - 1;
    }

    if (targetIndex === null) {
      return;
    }

    const targetTab = tabs[targetIndex];
    if (!targetTab) {
      return;
    }

    event.preventDefault();
    onActivate(targetTab.noteId);
    tabRefs.current.get(targetTab.noteId)?.focus();
  }

  function handleDrop(event: DragEvent<HTMLDivElement>, targetNoteId: string): void {
    event.preventDefault();
    const sourceNoteId = event.dataTransfer.getData('text/plain') || draggingNoteId;
    if (sourceNoteId && sourceNoteId !== targetNoteId) {
      onReorder(sourceNoteId, targetNoteId);
    }
    setDraggingNoteId(null);
  }

  return (
    <div className="tab-bar" role="tablist" aria-label="Open notes">
      {tabs.map((tab) => {
        const selected = tab.noteId === activeNoteId;
        return (
          <div
            key={tab.noteId}
            className={`editor-tab${selected ? ' active' : ''}`}
            role="presentation"
            draggable
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', tab.noteId);
              setDraggingNoteId(tab.noteId);
            }}
            onDragEnd={() => setDraggingNoteId(null)}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
            }}
            onDrop={(event) => handleDrop(event, tab.noteId)}
          >
            <button
              ref={(element) => {
                if (element) {
                  tabRefs.current.set(tab.noteId, element);
                } else {
                  tabRefs.current.delete(tab.noteId);
                }
              }}
              id={`editor-tab-${tab.noteId}`}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={tab.noteId === focusedNoteId ? 0 : -1}
              className="editor-tab-activate"
              title={tab.title}
              onClick={() => onActivate(tab.noteId)}
              onKeyDown={(event) => handleKeyDown(event, tab.noteId)}
            >
              <span className="editor-tab-title">{tab.title}</span>
              {tab.plainFileName && (
                <span
                  className="editor-tab-plain"
                  role="img"
                  aria-label="Unencrypted file"
                  title={`Unencrypted file ${tab.plainFileName}: Save writes back to it`}
                >
                  <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
                    <path d="M5 7V5a3 3 0 0 1 5.8-1" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    <rect x="3" y="7" width="10" height="7.5" rx="1.5" fill="currentColor" />
                  </svg>
                </span>
              )}
              {tab.dirty && (
                <span className="editor-tab-dirty" aria-label="Unsaved changes" title="Unsaved changes">
                  ●
                </span>
              )}
              {tab.saving && (
                <span className="editor-tab-saving" role="status" aria-label="Saving">
                  Saving…
                </span>
              )}
            </button>
            <button
              type="button"
              className="editor-tab-close"
              aria-label={`Close ${tab.title}`}
              title={`Close ${tab.title}`}
              onClick={(event) => {
                event.stopPropagation();
                onClose(tab.noteId);
              }}
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
