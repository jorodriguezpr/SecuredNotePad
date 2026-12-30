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

import {
  copyLineDown,
  cursorMatchingBracket,
  deleteLine,
  indentLess,
  indentMore,
  insertBlankLine,
  moveLineDown,
  moveLineUp,
  toggleBlockComment,
  toggleComment,
} from '@codemirror/commands';
import { EditorSelection } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LINE_ENDINGS, encodingLabel, isEncodingId, lineEndingLabel, normalizeLineEndings } from '../shared/encodings';
import type { EncodingId, LineEnding } from '../shared/encodings';
import { languageForFileName, SUPPORTED_LANGUAGES } from '../shared/languages';
import { acceleratorFromKey, shortcutFor } from '../shared/shortcuts';
import type {
  EditorSession,
  NoteDocument,
  NoteSummary,
  SearchResult,
  VaultState,
} from '../shared/types';
import DesktopToolbar from './DesktopToolbar';
import CodeEditor from './editor/CodeEditor';
import { marksField, markCount, setMarks } from './editor/marks';
import StatusBar from './editor/StatusBar';
import TabBar from './editor/TabBar';
import type { EditorTabState } from './editor/editorTypes';
import * as ops from './editor/textOperations';
import FindReplaceDialog, { DEFAULT_FIND_STATE } from './FindReplaceDialog';
import type { FindAction, FindMessage, FindState, FindTab } from './FindReplaceDialog';
import FindResultsPanel from './FindResultsPanel';
import type { FindResultItem, FindResults } from './FindResultsPanel';
import GoToDialog from './GoToDialog';
import SaveAsDialog from './SaveAsDialog';
import SearchPanel from './SearchPanel';
import { buildRegExp, expandReplacement, findAll, findNext, replaceAll } from './search/findEngine';
import type { TextRange } from './search/findEngine';
import KeysDialog from './KeysDialog';
import type { KeysDialogMode } from './KeysDialog';
import SettingsDialog from './SettingsDialog';

const api = window.securedNotePad;
const AUTOSAVE_IDLE_MS = 750;
const AUTOSAVE_MAX_MS = 2_000;
const MAX_FIND_RESULTS = 5_000;

interface EditorWorkspaceProps {
  initialNotice?: string;
  onLocked(state: VaultState, error: string | null): void;
}

interface WorkspaceActions {
  createNote(): Promise<void>;
  openFiles(): Promise<void>;
  openRecent(index: number): Promise<void>;
  clearRecent(): Promise<void>;
  saveActive(): Promise<void>;
  saveAll(): Promise<void>;
  closeActive(): Promise<void>;
  lock(requirePassword?: boolean): Promise<void>;
  globalSearch(): void;
  nextTab(): void;
  previousTab(): void;
  toggleDocuments(): void;
  toggleWrap(): void;
  openSettings(): void;
  command(action: string): void;
}

function toTab(note: NoteDocument): EditorTabState {
  return { ...note, dirty: false, saving: false, revision: 0, selectionLength: 0 };
}

function messageFrom(error: unknown): string {
  return error instanceof Error ? error.message : 'The operation could not be completed.';
}

const LINE_OPERATIONS: Record<string, (lines: string[]) => string[]> = {
  'line-remove-duplicates': ops.removeDuplicateLines,
  'line-remove-consecutive-duplicates': ops.removeConsecutiveDuplicateLines,
  'line-remove-empty': ops.removeEmptyLines,
  'line-remove-blank': ops.removeBlankLines,
  'line-join': ops.joinLines,
  'line-reverse': ops.reverseLines,
  'line-random': (lines) => ops.randomizeLines(lines),
  'sort-lex-asc': (lines) => ops.sortLines(lines, 'lex', false),
  'sort-lex-desc': (lines) => ops.sortLines(lines, 'lex', true),
  'sort-ci-asc': (lines) => ops.sortLines(lines, 'ci', false),
  'sort-ci-desc': (lines) => ops.sortLines(lines, 'ci', true),
  'sort-int-asc': (lines) => ops.sortLines(lines, 'int', false),
  'sort-int-desc': (lines) => ops.sortLines(lines, 'int', true),
  'sort-dec-asc': (lines) => ops.sortLines(lines, 'dec', false),
  'sort-dec-desc': (lines) => ops.sortLines(lines, 'dec', true),
  'sort-length-asc': (lines) => ops.sortLines(lines, 'length', false),
  'sort-length-desc': (lines) => ops.sortLines(lines, 'length', true),
  'trim-trailing': ops.trimTrailing,
  'trim-leading': ops.trimLeading,
  'trim-both': ops.trimBoth,
  'blank-eol-to-space': ops.eolToSpace,
  'blank-trim-eol': ops.trimBothAndEolToSpace,
  'blank-tab-to-space': (lines) => ops.tabsToSpaces(lines),
  'blank-space-to-tab-all': (lines) => ops.spacesToTabs(lines, false),
  'blank-space-to-tab-leading': (lines) => ops.spacesToTabs(lines, true),
};

const SELECTION_OPERATIONS: Record<string, (text: string) => string> = {
  'case-upper': ops.toUpperCase,
  'case-lower': ops.toLowerCase,
  'case-proper': (text) => ops.toProperCase(text),
  'case-proper-blend': (text) => ops.toProperCase(text, true),
  'case-sentence': (text) => ops.toSentenceCase(text),
  'case-sentence-blend': (text) => ops.toSentenceCase(text, true),
  'case-invert': ops.invertCase,
  'case-random': (text) => ops.randomCase(text),
  'text-base64-encode': ops.base64Encode,
  'text-base64-decode': ops.base64Decode,
  'text-url-encode': ops.urlEncode,
  'text-url-decode': ops.urlDecode,
  'text-html-encode': ops.htmlEncode,
  'text-html-decode': ops.htmlDecode,
  'text-hex-encode': ops.hexEncode,
  'text-hex-decode': ops.hexDecode,
};

const EDITOR_COMMANDS: Record<string, (view: EditorView) => boolean> = {
  'line-duplicate': copyLineDown,
  'line-delete': deleteLine,
  'line-move-up': moveLineUp,
  'line-move-down': moveLineDown,
  'line-insert-below': insertBlankLine,
  'comment-toggle': toggleComment,
  'comment-block': toggleBlockComment,
  'indent-increase': indentMore,
  'indent-decrease': indentLess,
  'goto-brace': cursorMatchingBracket,
};

// The lines an Edit-menu line operation works on: the selected lines, or the whole note.
function lineRange(view: EditorView): TextRange {
  const { doc, selection } = view.state;
  const main = selection.main;
  if (main.empty) {
    return { from: 0, to: doc.length };
  }
  const first = doc.lineAt(main.from);
  let last = doc.lineAt(main.to);
  if (main.to === last.from && last.number > first.number) {
    last = doc.line(last.number - 1);
  }
  return { from: first.from, to: last.to };
}

function ordinal(count: number): string {
  return count === 1 ? '1 match' : `${count} matches`;
}

export default function EditorWorkspace({ initialNotice = '', onLocked }: EditorWorkspaceProps) {
  const [tabs, setTabs] = useState<EditorTabState[]>([]);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [recentNotes, setRecentNotes] = useState<NoteSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(initialNotice);
  const [saveMessage, setSaveMessage] = useState('');
  const [wrap, setWrap] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [keysDialog, setKeysDialog] = useState<KeysDialogMode | null>(null);
  const [sidebar, setSidebar] = useState<'documents' | 'search' | null>(null);
  const [findTab, setFindTab] = useState<FindTab | null>(null);
  const [findState, setFindState] = useState<FindState>(DEFAULT_FIND_STATE);
  const [findMessage, setFindMessage] = useState<FindMessage | null>(null);
  const [findFocusToken, setFindFocusToken] = useState(0);
  const [findResults, setFindResults] = useState<FindResults | null>(null);
  const [showGoTo, setShowGoTo] = useState(false);
  const [showSaveAs, setShowSaveAs] = useState(false);

  const tabsRef = useRef(tabs);
  const activeNoteIdRef = useRef(activeNoteId);
  const findStateRef = useRef(findState);
  const editorViews = useRef(new Map<string, EditorView>());
  const savePromises = useRef(new Map<string, Promise<void>>());
  const dirtySince = useRef(new Map<string, number>());
  const pendingReveal = useRef<{ noteId: string; line: number; column: number } | null>(null);
  const finalizingSession = useRef(false);
  const lockInProgress = useRef(false);
  tabsRef.current = tabs;
  activeNoteIdRef.current = activeNoteId;
  findStateRef.current = findState;

  const refreshMetadata = useCallback(async () => {
    const [allNotes, recent] = await Promise.all([api.listNotes(), api.listRecentNotes()]);
    setNotes(allNotes);
    setRecentNotes(recent);
  }, []);

  useEffect(() => {
    let mounted = true;
    async function restore(): Promise<void> {
      try {
        const session = await api.getSession();
        const restoredTabs: EditorTabState[] = [];
        if (session) {
          for (const noteId of session.openNoteIds) {
            try {
              const note = await api.openNote(noteId);
              const cursor = session.cursors[noteId];
              restoredTabs.push(toTab(cursor ? { ...note, cursor } : note));
            } catch {
              // A note may have been removed after its encrypted session was saved.
            }
          }
        }
        if (!mounted) {
          return;
        }
        setTabs(restoredTabs);
        setActiveNoteId(
          session?.activeNoteId && restoredTabs.some((tab) => tab.noteId === session.activeNoteId)
            ? session.activeNoteId
            : restoredTabs[0]?.noteId ?? null,
        );
        if (session && !session.cleanShutdown && restoredTabs.length > 0) {
          setNotice('Recovered the latest encrypted autosaves and open tabs from the previous session.');
        }
        await refreshMetadata();
      } catch (reason) {
        if (mounted) {
          setError(messageFrom(reason));
        }
      } finally {
        if (mounted) {
          setLoading(false);
          setSessionReady(true);
        }
      }
    }
    void restore();
    return () => { mounted = false; };
  }, [refreshMetadata]);

  const saveTab = useCallback(async (noteId: string): Promise<void> => {
    const running = savePromises.current.get(noteId);
    if (running) {
      return running;
    }
    const tab = tabsRef.current.find((candidate) => candidate.noteId === noteId);
    if (!tab) {
      return;
    }
    const revision = tab.revision;
    const operation = (async () => {
      setTabs((current) => current.map((candidate) => candidate.noteId === noteId
        ? { ...candidate, saving: true }
        : candidate));
      try {
        const summary = await api.saveNote({
          noteId,
          title: tab.title,
          body: tab.body,
          language: tab.language,
          encoding: tab.encoding,
          lineEnding: tab.lineEnding,
          cursor: tab.cursor,
        });
        setTabs((current) => current.map((candidate) => {
          if (candidate.noteId !== noteId) {
            return candidate;
          }
          if (candidate.revision === revision) {
            dirtySince.current.delete(noteId);
          }
          return {
            ...candidate,
            ...summary,
            saving: false,
            dirty: candidate.revision === revision ? false : candidate.dirty,
          };
        }));
        setSaveMessage(`Encrypted save completed at ${new Date().toLocaleTimeString()}`);
        await refreshMetadata();
      } catch (reason) {
        setTabs((current) => current.map((candidate) => candidate.noteId === noteId
          ? { ...candidate, saving: false }
          : candidate));
        setError(messageFrom(reason));
        throw reason;
      }
    })();
    savePromises.current.set(noteId, operation);
    try {
      await operation;
    } finally {
      if (savePromises.current.get(noteId) === operation) {
        savePromises.current.delete(noteId);
      }
    }
  }, [refreshMetadata]);

  const saveAllDirty = useCallback(async (): Promise<void> => {
    const noteIds = tabsRef.current
      .filter((tab) => tab.dirty || tab.saving)
      .map((tab) => tab.noteId);
    await Promise.all(noteIds.map((noteId) => saveTab(noteId)));
  }, [saveTab]);

  const persistSession = useCallback(async (cleanShutdown: boolean): Promise<void> => {
    const currentTabs = tabsRef.current;
    const session: EditorSession = {
      openNoteIds: currentTabs.map((tab) => tab.noteId),
      activeNoteId: activeNoteIdRef.current,
      cursors: Object.fromEntries(currentTabs.map((tab) => [tab.noteId, tab.cursor])),
      cleanShutdown,
    };
    await api.saveSession(session);
  }, []);

  useEffect(() => {
    const dirtyTab = tabs.find((tab) => tab.dirty);
    if (!sessionReady || !dirtyTab) {
      return;
    }
    const now = Date.now();
    const started = dirtySince.current.get(dirtyTab.noteId) ?? now;
    dirtySince.current.set(dirtyTab.noteId, started);
    const delay = Math.min(AUTOSAVE_IDLE_MS, Math.max(0, AUTOSAVE_MAX_MS - (now - started)));
    const timer = window.setTimeout(() => {
      void saveTab(dirtyTab.noteId).catch(() => undefined);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [tabs, sessionReady, saveTab]);

  const sessionSignature = JSON.stringify({
    openNoteIds: tabs.map((tab) => tab.noteId),
    activeNoteId,
    cursors: tabs.map((tab) => [tab.noteId, tab.cursor]),
  });
  useEffect(() => {
    if (!sessionReady || finalizingSession.current) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (!finalizingSession.current) {
        void persistSession(false).catch((reason: unknown) => setError(messageFrom(reason)));
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [sessionSignature, sessionReady, persistSession]);

  useEffect(() => api.onFlushAndClose(() => {
    finalizingSession.current = true;
    void (async () => {
      try {
        await saveAllDirty();
        await persistSession(true);
      } finally {
        api.finishClose();
      }
    })();
  }), [saveAllDirty, persistSession]);

  async function perform(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setBusy(false);
    }
  }

  function addDocument(note: NoteDocument): void {
    setTabs((current) => {
      const existing = current.find((tab) => tab.noteId === note.noteId);
      return existing ? current : [...current, toTab(note)];
    });
    setActiveNoteId(note.noteId);
  }

  async function createNote(): Promise<void> {
    await perform(async () => {
      addDocument(await api.createNote({ title: 'Untitled note' }));
      await refreshMetadata();
    });
  }

  async function openFiles(): Promise<void> {
    await perform(async () => {
      const result = await api.openFiles();
      for (const note of result.notes) {
        addDocument(note);
      }
      if (result.notes.length > 0) {
        await refreshMetadata();
        const last = result.notes[result.notes.length - 1]!;
        setSaveMessage(result.notes.length === 1
          ? `Opened ${last.title} (${encodingLabel(last.encoding)}, ${last.lineEnding}). Save writes back to this file (unencrypted); the vault keeps an encrypted copy`
          : `Opened ${result.notes.length} files. Save writes each back to its file (unencrypted); the vault keeps encrypted copies`);
      }
      if (result.errors.length > 0) {
        setError(`Some files were not opened. ${result.errors.join(' ')}`);
      }
    });
  }

  // File → Recent Files.
  async function openRecent(index: number): Promise<void> {
    await perform(async () => {
      const result = await api.openRecentFile(index, tabsRef.current.map((tab) => tab.noteId));
      if (result.activateNoteId) {
        setActiveNoteId(result.activateNoteId);
      }
      for (const note of result.notes) {
        addDocument(note);
      }
      if (result.notes.length > 0) {
        await refreshMetadata();
        const note = result.notes[0]!;
        setSaveMessage(note.plainFileName
          ? `Opened ${note.plainFileName} (${encodingLabel(note.encoding)}, ${note.lineEnding}) from Recent Files`
          : `Opened ${note.title} from Recent Files`);
      }
      if (result.errors.length > 0) {
        setError(result.errors.join(' '));
      }
    });
  }

  async function openNote(noteId: string): Promise<void> {
    const existing = tabsRef.current.find((tab) => tab.noteId === noteId);
    if (existing) {
      setActiveNoteId(noteId);
      return;
    }
    await perform(async () => {
      addDocument(await api.openNote(noteId));
      await refreshMetadata();
    });
  }

  async function closeTab(noteId: string): Promise<void> {
    await perform(async () => {
      const tab = tabsRef.current.find((candidate) => candidate.noteId === noteId);
      if (tab?.dirty || tab?.saving) {
        await saveTab(noteId);
      }
      const current = tabsRef.current;
      const index = current.findIndex((candidate) => candidate.noteId === noteId);
      const remaining = current.filter((candidate) => candidate.noteId !== noteId);
      setTabs(remaining);
      dirtySince.current.delete(noteId);
      if (activeNoteIdRef.current === noteId) {
        setActiveNoteId(remaining[Math.min(Math.max(index, 0), remaining.length - 1)]?.noteId ?? null);
      }
    });
  }

  // requirePassword: the next unlock needs the master password even when a PIN is set.
  async function lock(requirePassword = false): Promise<void> {
    if (lockInProgress.current) {
      return;
    }
    lockInProgress.current = true;
    finalizingSession.current = true;
    setBusy(true);
    let failure: string | null = null;
    try {
      await saveAllDirty();
      await persistSession(true);
    } catch (reason) {
      failure = messageFrom(reason);
    }
    try {
      setSessionReady(false);
      setTabs([]);
      setActiveNoteId(null);
      setNotes([]);
      setRecentNotes([]);
      setFindTab(null);
      setFindResults(null);
      setFindState(DEFAULT_FIND_STATE);
      setFindMessage(null);
      setShowGoTo(false);
      setShowSaveAs(false);
      setKeysDialog(null);
      setShowSettings(false);
      dirtySince.current.clear();
      const nextState = await api.lockVault(requirePassword);
      onLocked(nextState, failure);
    } catch (reason) {
      lockInProgress.current = false;
      finalizingSession.current = false;
      setError(messageFrom(reason));
      setBusy(false);
    }
  }

  function updateDocument(noteId: string, value: string): void {
    if (!dirtySince.current.has(noteId)) {
      dirtySince.current.set(noteId, Date.now());
    }
    setTabs((current) => current.map((tab) => tab.noteId === noteId
      ? { ...tab, body: value, dirty: true, revision: tab.revision + 1 }
      : tab));
  }

  function updateProperties(noteId: string, properties: Partial<Pick<EditorTabState, 'title' | 'language' | 'lineEnding' | 'encoding' | 'body'>>): void {
    if (!dirtySince.current.has(noteId)) {
      dirtySince.current.set(noteId, Date.now());
    }
    setTabs((current) => current.map((tab) => {
      if (tab.noteId !== noteId) {
        return tab;
      }
      const lineEnding = properties.lineEnding ?? tab.lineEnding;
      const baseBody = properties.body ?? tab.body;
      const body = properties.lineEnding || properties.body !== undefined
        ? normalizeLineEndings(baseBody, lineEnding)
        : baseBody;
      return { ...tab, ...properties, body, dirty: true, revision: tab.revision + 1 };
    }));
  }

  function updateCursor(noteId: string, cursor: { line: number; column: number }, selectionLength: number): void {
    setTabs((current) => current.map((tab) => tab.noteId === noteId
      ? { ...tab, cursor, selectionLength }
      : tab));
  }

  function revealView(noteId: string, line: number, column: number, length = 0): void {
    const view = editorViews.current.get(noteId);
    if (!view) {
      return;
    }
    const documentLine = view.state.doc.line(Math.max(1, Math.min(line, view.state.doc.lines)));
    const position = documentLine.from + Math.min(column, documentLine.length);
    view.dispatch({ selection: { anchor: position, head: Math.min(position + length, view.state.doc.length) }, scrollIntoView: true });
    view.focus();
  }

  function editorReady(noteId: string, view: EditorView): void {
    editorViews.current.set(noteId, view);
    const reveal = pendingReveal.current;
    if (reveal?.noteId === noteId) {
      pendingReveal.current = null;
      window.setTimeout(() => revealView(noteId, reveal.line, reveal.column), 0);
    }
  }

  async function openSearchResult(result: SearchResult): Promise<void> {
    await openNote(result.noteId);
    pendingReveal.current = { noteId: result.noteId, line: result.line, column: result.column };
    setActiveNoteId(result.noteId);
    window.setTimeout(() => revealView(result.noteId, result.line, result.column), 50);
  }

  function reorderTabs(sourceNoteId: string, targetNoteId: string): void {
    setTabs((current) => {
      const sourceIndex = current.findIndex((tab) => tab.noteId === sourceNoteId);
      const targetIndex = current.findIndex((tab) => tab.noteId === targetNoteId);
      if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) {
        return current;
      }
      const reordered = [...current];
      const [moved] = reordered.splice(sourceIndex, 1);
      if (moved) {
        reordered.splice(targetIndex, 0, moved);
      }
      return reordered;
    });
  }

  // ---------- Edit, Search and Encoding commands ----------

  function activeView(): EditorView | null {
    const noteId = activeNoteIdRef.current;
    return noteId ? editorViews.current.get(noteId) ?? null : null;
  }

  function activeTabState(): EditorTabState | null {
    return tabsRef.current.find((tab) => tab.noteId === activeNoteIdRef.current) ?? null;
  }

  function applyLines(operation: (lines: string[]) => string[]): void {
    const view = activeView();
    if (!view) return;
    const range = lineRange(view);
    const lineBreak = view.state.lineBreak;
    const original = view.state.sliceDoc(range.from, range.to);
    const replaced = operation(original.split(lineBreak)).join(lineBreak);
    if (replaced === original) {
      setSaveMessage('Nothing to change.');
      return;
    }
    const hadSelection = !view.state.selection.main.empty;
    view.dispatch({
      changes: { from: range.from, to: range.to, insert: replaced },
      selection: hadSelection
        ? EditorSelection.range(range.from, range.from + replaced.length)
        : EditorSelection.cursor(Math.min(view.state.selection.main.head, range.from + replaced.length)),
      scrollIntoView: true,
      userEvent: 'input',
    });
    view.focus();
  }

  function applySelection(operation: (text: string) => string): void {
    const view = activeView();
    if (!view) return;
    if (view.state.selection.ranges.every((range) => range.empty)) {
      setError('Select the text to convert first.');
      return;
    }
    try {
      const transaction = view.state.changeByRange((range) => {
        if (range.empty) return { range };
        const insert = operation(view.state.sliceDoc(range.from, range.to));
        return { changes: { from: range.from, to: range.to, insert }, range: EditorSelection.range(range.from, range.from + insert.length) };
      });
      view.dispatch(view.state.update(transaction, { scrollIntoView: true, userEvent: 'input' }));
      setError('');
      view.focus();
    } catch (reason) {
      setError(messageFrom(reason));
    }
  }

  function insertAtCursor(text: string): void {
    const view = activeView();
    if (!view) return;
    view.dispatch(view.state.replaceSelection(text), { scrollIntoView: true, userEvent: 'input' });
    view.focus();
  }

  function insertLineAbove(view: EditorView): void {
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const indent = /^[ \t]*/.exec(line.text)?.[0] ?? '';
    view.dispatch({
      changes: { from: line.from, insert: indent + view.state.lineBreak },
      selection: EditorSelection.cursor(line.from + indent.length),
      scrollIntoView: true,
      userEvent: 'input',
    });
    view.focus();
  }

  async function reinterpretEncoding(encoding: EncodingId): Promise<void> {
    const tab = activeTabState();
    if (!tab || tab.encoding === encoding) return;
    await perform(async () => {
      const text = await api.reinterpretText({ text: tab.body, from: tab.encoding, to: encoding });
      updateProperties(tab.noteId, { encoding, body: text });
      setSaveMessage(`Text read again as ${encodingLabel(encoding)}.`);
    });
  }

  async function convertEncoding(encoding: EncodingId): Promise<void> {
    const tab = activeTabState();
    if (!tab) return;
    await perform(async () => {
      const result = await api.convertText({ text: tab.body, encoding });
      if (result.unrepresentable > 0
        && !window.confirm(`${result.unrepresentable} character(s) cannot be stored in ${encodingLabel(encoding)} and will be replaced with "?". Convert anyway?`)) {
        return;
      }
      updateProperties(tab.noteId, result.unrepresentable > 0 ? { encoding, body: result.text } : { encoding });
      setSaveMessage(`Converted to ${encodingLabel(encoding)}.`);
    });
  }

  function changeLineEnding(lineEnding: LineEnding): void {
    const tab = activeTabState();
    if (tab && tab.lineEnding !== lineEnding) {
      updateProperties(tab.noteId, { lineEnding });
      setSaveMessage(`Line endings converted to ${lineEndingLabel(lineEnding)}.`);
    }
  }

  // ----- Find / Replace / Mark -----

  function openFind(tab: FindTab): void {
    const view = activeView();
    if (view) {
      const main = view.state.selection.main;
      const selected = view.state.sliceDoc(main.from, main.to);
      if (selected && !selected.includes('\n') && selected.length <= 500) {
        setFindState((current) => ({ ...current, query: selected }));
      }
    }
    setFindTab(tab);
    setFindMessage(null);
    setFindFocusToken((token) => token + 1);
  }

  function patternOrMessage(state: FindState): RegExp | null {
    try {
      return buildRegExp({ ...state, wholeWord: state.wholeWord && state.mode !== 'regex' });
    } catch (reason) {
      setFindMessage({ text: messageFrom(reason), kind: 'error' });
      if (!findTab) setError(messageFrom(reason));
      return null;
    }
  }

  function scopeRange(view: EditorView, state: FindState): TextRange | undefined {
    const main = view.state.selection.main;
    return state.inSelection && !main.empty ? { from: main.from, to: main.to } : undefined;
  }

  function findAndSelect(state: FindState, backward = state.backward): boolean {
    const view = activeView();
    if (!view) return false;
    const pattern = patternOrMessage(state);
    if (!pattern) return false;
    const main = view.state.selection.main;
    const text = view.state.doc.toString();
    const result = findNext(text, pattern, backward ? main.from : main.to, { backward, wrap: state.wrap });
    if (!result) {
      const text = `Find: Can't find the text "${state.query}"`;
      setFindMessage({ text, kind: 'error' });
      if (!findTab) setError(text);
      return false;
    }
    view.dispatch({ selection: EditorSelection.range(result.match.from, result.match.to), scrollIntoView: true });
    setFindMessage(result.wrapped
      ? { text: `Find: Found the ${backward ? 'last' : '1st'} occurrence from the ${backward ? 'bottom' : 'top'}. The end of the document has been reached.`, kind: 'success' }
      : null);
    setError('');
    if (!findTab) view.focus();
    return true;
  }

  function collectResults(state: FindState, scope: 'current' | 'open'): void {
    const pattern = patternOrMessage(state);
    if (!pattern) return;
    const views = scope === 'current'
      ? (() => { const view = activeView(); const tab = activeTabState(); return view && tab ? [{ tab, view }] : []; })()
      : tabsRef.current.flatMap((tab) => { const view = editorViews.current.get(tab.noteId); return view ? [{ tab, view }] : []; });
    const items: FindResultItem[] = [];
    let truncated = false;
    for (const { tab, view } of views) {
      const text = view.state.doc.toString();
      const range = scope === 'current' ? scopeRange(view, state) : undefined;
      for (const match of findAll(text, pattern, range)) {
        if (match.to === match.from) continue;
        if (items.length >= MAX_FIND_RESULTS) { truncated = true; break; }
        const line = view.state.doc.lineAt(match.from);
        items.push({
          noteId: tab.noteId,
          title: tab.title,
          line: line.number,
          column: match.from - line.from,
          from: match.from,
          to: match.to,
          preview: line.text.length > 240 ? `${line.text.slice(0, 240)}…` : line.text,
        });
      }
    }
    setFindResults({ query: state.query, scope: scope === 'current' ? 'current document' : 'all opened documents', items, truncated });
    setFindMessage({ text: `${items.length} hits found.`, kind: items.length > 0 ? 'success' : 'error' });
  }

  function countMatches(state: FindState): void {
    const view = activeView();
    if (!view) return;
    const pattern = patternOrMessage(state);
    if (!pattern) return;
    const count = findAll(view.state.doc.toString(), pattern, scopeRange(view, state)).filter((match) => match.to > match.from).length;
    setFindMessage({ text: `Count: ${ordinal(count)}.`, kind: count > 0 ? 'success' : 'error' });
  }

  function replaceOne(state: FindState): void {
    const view = activeView();
    if (!view) return;
    const pattern = patternOrMessage(state);
    if (!pattern) return;
    const main = view.state.selection.main;
    if (!main.empty) {
      const text = view.state.doc.toString();
      const exact = findAll(text, pattern, { from: main.from, to: main.to }).find((match) => match.from === main.from && match.to === main.to);
      if (exact) {
        const insert = expandReplacement(state.replacement, exact, state.mode);
        view.dispatch({
          changes: { from: exact.from, to: exact.to, insert },
          selection: EditorSelection.cursor(exact.from + insert.length),
          userEvent: 'input',
        });
      }
    }
    if (!findAndSelect(state, false)) {
      setFindMessage({ text: 'Replace: no more occurrences found.', kind: 'error' });
    }
  }

  function replaceEverywhere(state: FindState, scope: 'current' | 'open'): void {
    const pattern = patternOrMessage(state);
    if (!pattern) return;
    const views = scope === 'current'
      ? [activeView()].filter((view): view is EditorView => view !== null)
      : tabsRef.current.map((tab) => editorViews.current.get(tab.noteId)).filter((view): view is EditorView => view !== undefined);
    let total = 0;
    let documents = 0;
    for (const view of views) {
      const range = scope === 'current' ? scopeRange(view, state) : undefined;
      const result = replaceAll(view.state.doc.toString(), pattern, state.replacement, state.mode, range);
      if (result.count > 0) {
        view.dispatch({ changes: result.changes, userEvent: 'input' });
        total += result.count;
        documents += 1;
      }
    }
    setFindMessage({
      text: scope === 'current'
        ? `Replace All: ${total} occurrence${total === 1 ? ' was' : 's were'} replaced.`
        : `Replace All: ${total} occurrence${total === 1 ? ' was' : 's were'} replaced in ${documents} document${documents === 1 ? '' : 's'}.`,
      kind: total > 0 ? 'success' : 'error',
    });
  }

  function markAll(state: FindState): void {
    const view = activeView();
    if (!view) return;
    const pattern = patternOrMessage(state);
    if (!pattern) return;
    const found = findAll(view.state.doc.toString(), pattern, scopeRange(view, state)).filter((match) => match.to > match.from);
    const keep: TextRange[] = [];
    if (!state.purgeMarks) {
      view.state.field(marksField, false)?.between(0, view.state.doc.length, (from, to) => { keep.push({ from, to }); });
    }
    view.dispatch({ effects: setMarks.of([...keep, ...found.map((match) => ({ from: match.from, to: match.to }))]) });
    setFindMessage({ text: `Mark: ${ordinal(found.length)}.`, kind: found.length > 0 ? 'success' : 'error' });
  }

  function clearMarks(): void {
    const view = activeView();
    if (!view) return;
    const count = markCount(view);
    view.dispatch({ effects: setMarks.of([]) });
    setFindMessage({ text: count > 0 ? 'All marks cleared.' : 'There were no marks.', kind: 'info' });
  }

  function runFindAction(action: FindAction): void {
    const state = findStateRef.current;
    if (action === 'find-next') findAndSelect(state);
    if (action === 'count') countMatches(state);
    if (action === 'find-all') collectResults(state, 'current');
    if (action === 'find-all-open') collectResults(state, 'open');
    if (action === 'replace') replaceOne(state);
    if (action === 'replace-all') replaceEverywhere(state, 'current');
    if (action === 'replace-all-open') replaceEverywhere(state, 'open');
    if (action === 'mark-all') markAll(state);
    if (action === 'clear-marks') clearMarks();
  }

  function findAgain(backward: boolean): void {
    if (!findStateRef.current.query) {
      openFind('find');
      return;
    }
    findAndSelect(findStateRef.current, backward);
  }

  // Search → Select and Find Next/Previous: search for the selection or the word at the cursor.
  function selectAndFind(backward: boolean): void {
    const view = activeView();
    if (!view) return;
    const main = view.state.selection.main;
    const word = main.empty ? view.state.wordAt(main.head) : null;
    const from = word?.from ?? main.from;
    const to = word?.to ?? main.to;
    const query = view.state.sliceDoc(from, to);
    if (!query || query.includes('\n')) return;
    view.dispatch({ selection: EditorSelection.range(from, to) });
    const state: FindState = { ...findStateRef.current, query, mode: 'normal', matchCase: true, wholeWord: word !== null };
    setFindState(state);
    findStateRef.current = state;
    findAndSelect(state, backward);
  }

  function goTo(target: { kind: 'line' | 'offset'; value: number }): void {
    const view = activeView();
    setShowGoTo(false);
    if (!view) return;
    const position = target.kind === 'line'
      ? view.state.doc.line(Math.max(1, Math.min(target.value, view.state.doc.lines))).from
      : Math.max(0, Math.min(target.value, view.state.doc.length));
    view.dispatch({ selection: EditorSelection.cursor(position), scrollIntoView: true });
    view.focus();
  }

  // Save: always the encrypted vault copy; a note linked to an ordinary file is also written back to that file.
  async function saveDocument(noteId: string): Promise<void> {
    await saveTab(noteId);
    const tab = tabsRef.current.find((candidate) => candidate.noteId === noteId);
    if (!tab?.plainFileName) {
      return;
    }
    await perform(async () => {
      const result = await api.savePlainFile({ noteId, encoding: tab.encoding, lineEnding: tab.lineEnding });
      if (result) {
        setSaveMessage(`Saved ${result.fileName} (unencrypted, ${result.bytes} bytes, ${encodingLabel(tab.encoding)}) and the encrypted copy at ${new Date().toLocaleTimeString()}`
          + (result.unrepresentable > 0 ? `; ${result.unrepresentable} character(s) written as "?"` : ''));
      } else {
        setSaveMessage(`Only the encrypted copy was saved; ${tab.plainFileName} was not changed.`);
      }
    });
  }

  async function saveAsPlainFile(options: { encoding: EncodingId; lineEnding: LineEnding }): Promise<void> {
    const tab = activeTabState();
    setShowSaveAs(false);
    if (!tab) return;
    await perform(async () => {
      await saveTab(tab.noteId);
      const result = await api.exportPlaintext({ noteId: tab.noteId, encoding: options.encoding, lineEnding: options.lineEnding });
      if (result) {
        // From now on Save writes this note back to the new file.
        setTabs((current) => current.map((candidate) => candidate.noteId === tab.noteId
          ? { ...candidate, plainFileName: result.fileName, encoding: options.encoding, lineEnding: options.lineEnding }
          : candidate));
        setSaveMessage(`Saved an unencrypted file: ${result.fileName} (${result.bytes} bytes, ${encodingLabel(options.encoding)})`
          + (result.unrepresentable > 0 ? `; ${result.unrepresentable} character(s) written as "?"` : ''));
      }
    });
  }

  function runCommand(action: string): void {
    const view = activeView();
    if (action === 'save-as') { if (activeTabState()) setShowSaveAs(true); return; }
    if (action === 'find' || action === 'replace' || action === 'mark') { openFind(action); return; }
    if (action === 'find-next') { findAgain(false); return; }
    if (action === 'find-previous') { findAgain(true); return; }
    if (action === 'select-find-next') { selectAndFind(false); return; }
    if (action === 'select-find-previous') { selectAndFind(true); return; }
    if (action === 'clear-marks') { clearMarks(); return; }
    if (action === 'goto') { if (view) setShowGoTo(true); return; }
    if (action.startsWith('enc:')) {
      const encoding = action.slice(4);
      if (isEncodingId(encoding)) void reinterpretEncoding(encoding);
      return;
    }
    if (action.startsWith('conv:')) {
      const encoding = action.slice(5);
      if (isEncodingId(encoding)) void convertEncoding(encoding);
      return;
    }
    if (action.startsWith('eol:')) {
      const lineEnding = action.slice(4) as LineEnding;
      if ((LINE_ENDINGS as readonly string[]).includes(lineEnding)) changeLineEnding(lineEnding);
      return;
    }
    if (!view) return;
    if (action === 'insert-date-short' || action === 'insert-date-long') {
      insertAtCursor(ops.formatDateTime(new Date(), action === 'insert-date-long'));
      return;
    }
    if (action === 'line-insert-above') { insertLineAbove(view); return; }
    const editorCommand = EDITOR_COMMANDS[action];
    if (editorCommand) { editorCommand(view); view.focus(); return; }
    const lineOperation = LINE_OPERATIONS[action];
    if (lineOperation) { applyLines(lineOperation); return; }
    const selectionOperation = SELECTION_OPERATIONS[action];
    if (selectionOperation) applySelection(selectionOperation);
  }

  const activeTab = tabs.find((tab) => tab.noteId === activeNoteId) ?? null;
  const actionsRef = useRef<WorkspaceActions>({
    createNote: () => Promise.resolve(),
    openFiles: () => Promise.resolve(),
    openRecent: () => Promise.resolve(),
    clearRecent: () => Promise.resolve(),
    saveActive: () => Promise.resolve(),
    saveAll: () => Promise.resolve(),
    closeActive: () => Promise.resolve(),
    lock: () => Promise.resolve(),
    globalSearch: () => undefined,
    nextTab: () => undefined,
    previousTab: () => undefined,
    toggleDocuments: () => undefined,
    toggleWrap: () => undefined,
    openSettings: () => undefined,
    command: () => undefined,
  });
  actionsRef.current = {
    createNote,
    openFiles,
    openRecent,
    clearRecent: () => perform(async () => {
      await api.clearRecentFiles();
      setSaveMessage('Recent Files list cleared');
    }),
    saveActive: async () => { if (activeNoteIdRef.current) await saveDocument(activeNoteIdRef.current); },
    saveAll: saveAllDirty,
    closeActive: async () => { if (activeNoteIdRef.current) await closeTab(activeNoteIdRef.current); },
    lock,
    globalSearch: () => {
      setSidebar('search');
      window.setTimeout(() => document.getElementById('vault-search-input')?.focus(), 0);
    },
    nextTab: () => {
      const current = tabsRef.current;
      const index = current.findIndex((tab) => tab.noteId === activeNoteIdRef.current);
      if (current.length > 0) setActiveNoteId(current[(index + 1) % current.length]?.noteId ?? null);
    },
    previousTab: () => {
      const current = tabsRef.current;
      const index = current.findIndex((tab) => tab.noteId === activeNoteIdRef.current);
      if (current.length > 0) setActiveNoteId(current[(index - 1 + current.length) % current.length]?.noteId ?? null);
    },
    toggleDocuments: () => setSidebar((current) => current === 'documents' ? null : 'documents'),
    toggleWrap: () => setWrap((current) => !current),
    openSettings: () => setShowSettings(true),
    command: runCommand,
  };

  useEffect(() => api.onSecurityLock(() => {
    void actionsRef.current.lock();
  }), []);

  useEffect(() => api.onMenuAction((menuAction) => {
    const actions = actionsRef.current;
    if (menuAction === 'new') void actions.createNote();
    else if (menuAction === 'open') void actions.openFiles();
    else if (/^recent:\d$/.test(menuAction)) void actions.openRecent(Number(menuAction.slice(7)));
    else if (menuAction === 'recent-clear') void actions.clearRecent();
    else if (menuAction === 'save') void actions.saveActive();
    else if (menuAction === 'save-all') void actions.saveAll();
    else if (menuAction === 'close-tab') void actions.closeActive();
    else if (menuAction === 'find-vault') actions.globalSearch();
    else if (menuAction === 'toggle-document-list') actions.toggleDocuments();
    else if (menuAction === 'toggle-wrap') actions.toggleWrap();
    else if (menuAction === 'security-settings') actions.openSettings();
    else if (menuAction === 'lock') void actions.lock();
    else if (menuAction === 'lock-password') void actions.lock(true);
    else if (menuAction === 'change-password') setKeysDialog('password');
    else if (menuAction === 'pin') setKeysDialog('pin');
    else if (menuAction === 'recovery-key') setKeysDialog('recovery');
    else actions.command(menuAction);
  }), []);

  // Keep the menu's ticks (encoding, line ending, word wrap) and greyed-out items in step.
  useEffect(() => {
    api.updateMenuState({
      hasDocument: activeTab !== null,
      encoding: activeTab?.encoding ?? null,
      lineEnding: activeTab?.lineEnding ?? null,
      wrap,
      documentList: sidebar === 'documents',
    });
  }, [activeTab?.noteId, activeTab?.encoding, activeTab?.lineEnding, wrap, sidebar]);

  useEffect(() => {
    let lastReported = 0;
    const report = (): void => {
      const now = Date.now();
      if (now - lastReported >= 1000) {
        lastReported = now;
        api.reportActivity();
      }
    };
    const events = ['keydown', 'mousedown', 'wheel', 'touchstart'] as const;
    for (const eventName of events) {
      window.addEventListener(eventName, report, true);
    }
    api.reportActivity();
    return () => {
      for (const eventName of events) {
        window.removeEventListener(eventName, report, true);
      }
    };
  }, []);

  useEffect(() => {
    function shortcuts(event: KeyboardEvent): void {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Tab') {
        event.preventDefault();
        event.stopPropagation();
        const action = event.shiftKey ? actionsRef.current.previousTab : actionsRef.current.nextTab;
        action();
        return;
      }
      const accelerator = acceleratorFromKey(event);
      const shortcut = accelerator ? shortcutFor(accelerator) : undefined;
      if (!shortcut) {
        return;
      }
      // AltGr (Ctrl+Alt) types characters on many keyboards; let those through.
      if (event.ctrlKey && event.altKey && event.code !== '' && event.key.length === 1 && event.key.toUpperCase() !== event.code.replace(/^Key/, '')) {
        return;
      }
      const target = event.target instanceof HTMLElement ? event.target : null;
      const inForm = target !== null && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && !target.closest('.cm-editor');
      if (inForm && !shortcut.anywhere) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (shortcut.action === 'lock') {
        void actionsRef.current.lock();
        return;
      }
      actionsRef.current.command(shortcut.action);
    }
    window.addEventListener('keydown', shortcuts, true);
    return () => window.removeEventListener('keydown', shortcuts, true);
  }, []);

  if (loading) {
    return <main className="centered"><p>Restoring encrypted editor session…</p></main>;
  }

  const activeView_ = activeTab ? editorViews.current.get(activeTab.noteId) : undefined;

  return (
    <main className="workspace">
      <DesktopToolbar
        busy={busy}
        onNew={() => void createNote()}
        onOpen={() => void openFiles()}
        onSave={() => void actionsRef.current.saveActive()}
        onSaveAll={() => void perform(saveAllDirty)}
        onFind={() => openFind('find')}
        onReplace={() => openFind('replace')}
        onFindVault={() => actionsRef.current.globalSearch()}
        onDocuments={() => actionsRef.current.toggleDocuments()}
        onSecurity={() => setShowSettings(true)}
        onLock={() => void lock()}
      />
      {notice && <div className="recovery-banner">{notice}<button onClick={() => setNotice('')}>Dismiss</button></div>}
      <TabBar
        tabs={tabs}
        activeNoteId={activeNoteId}
        onActivate={setActiveNoteId}
        onClose={(noteId) => void closeTab(noteId)}
        onReorder={reorderTabs}
      />
      <div className={sidebar ? 'content editor-content with-sidebar' : 'content editor-content'}>
        {sidebar && (
          <aside className="notes-panel">
            {sidebar === 'search' ? (
              <SearchPanel
                search={api.searchNotes}
                onOpenResult={(result) => void openSearchResult(result)}
                onClose={() => setSidebar(null)}
              />
            ) : (
              <>
                <div className="panel-heading">
                  <h2>Document List</h2>
                  <button className="panel-close" aria-label="Close document list" onClick={() => setSidebar(null)}>×</button>
                </div>
                {notes.length === 0 && <p className="muted">No notes yet.</p>}
                <ul className="note-list">
                  {notes.map((note) => (
                    <li key={note.noteId}>
                      <button className={activeNoteId === note.noteId ? 'note-button active' : 'note-button'} onClick={() => void openNote(note.noteId)}>
                        {note.title}
                      </button>
                    </li>
                  ))}
                </ul>
                {recentNotes.length > 0 && (
                  <>
                    <h2>Recent</h2>
                    <ul className="note-list recent-list">
                      {recentNotes.slice(0, 5).map((note) => (
                        <li key={note.noteId}><button className="note-button" onClick={() => void openNote(note.noteId)}>{note.title}</button></li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
          </aside>
        )}
        <section className="editor-panel">
          {activeTab ? (
            <div className="editor-toolbar">
              <input
                aria-label="Note title"
                value={activeTab.title}
                onChange={(event) => {
                  // A known file extension in the title (deploy.ps1, index.html …) picks the language.
                  const title = event.target.value;
                  const detected = languageForFileName(title);
                  updateProperties(activeTab.noteId, detected !== 'Plain Text' && detected !== activeTab.language
                    ? { title, language: detected }
                    : { title });
                }}
                maxLength={255}
              />
              <select aria-label="Language" value={activeTab.language} onChange={(event) => updateProperties(activeTab.noteId, { language: event.target.value })}>
                {SUPPORTED_LANGUAGES.map((language) => <option key={language}>{language}</option>)}
              </select>
              <select aria-label="Line ending" value={activeTab.lineEnding} onChange={(event) => changeLineEnding(event.target.value as LineEnding)}>
                {LINE_ENDINGS.map((lineEnding) => <option key={lineEnding} value={lineEnding}>{lineEnding}</option>)}
              </select>
              <button onClick={() => setWrap((current) => !current)} className="secondary">{wrap ? 'Wrap on' : 'Wrap off'}</button>
              <button onClick={() => openFind('find')} className="secondary">Find / Replace</button>
              <button
                onClick={() => void saveDocument(activeTab.noteId)}
                disabled={!activeTab.title.trim()}
                title={activeTab.plainFileName ? `Saves ${activeTab.plainFileName} (unencrypted) and the encrypted copy in the vault` : 'Saves the note in the encrypted vault'}
              >
                {activeTab.plainFileName ? 'Save to file' : 'Save encrypted'}
              </button>
            </div>
          ) : (
            <div className="empty-editor">
              <h2>No note selected</h2>
              <p>Create, open or select a note. Autosaves and sessions are encrypted before reaching disk.</p>
              <button onClick={() => void createNote()}>Create encrypted note</button>
            </div>
          )}
          <div className="editors-stack">
            {tabs.map((tab) => (
              <div key={tab.noteId} className={tab.noteId === activeNoteId ? 'editor-host active' : 'editor-host'}>
                <CodeEditor
                  noteId={tab.noteId}
                  value={tab.body}
                  language={tab.language}
                  lineEnding={tab.lineEnding}
                  cursor={tab.cursor}
                  wrap={wrap}
                  onChange={updateDocument}
                  onCursorChange={updateCursor}
                  onReady={editorReady}
                  onDestroy={(noteId) => editorViews.current.delete(noteId)}
                />
              </div>
            ))}
          </div>
          {findResults && (
            <FindResultsPanel
              results={findResults}
              onOpen={(item) => {
                setActiveNoteId(item.noteId);
                window.setTimeout(() => revealView(item.noteId, item.line, item.column, item.to - item.from), 0);
              }}
              onClose={() => setFindResults(null)}
            />
          )}
          {error && <p className="error workspace-error" role="alert">{error}</p>}
          <StatusBar tab={activeTab} message={saveMessage} />
        </section>
      </div>
      {findTab && (
        <FindReplaceDialog
          tab={findTab}
          state={findState}
          message={findMessage}
          focusToken={findFocusToken}
          onTabChange={(tab) => { setFindTab(tab); setFindMessage(null); }}
          onChange={(state) => { setFindState(state); findStateRef.current = state; }}
          onAction={runFindAction}
          onClose={() => { setFindTab(null); activeView()?.focus(); }}
        />
      )}
      {showGoTo && activeView_ && activeTab && (
        <GoToDialog
          currentLine={activeTab.cursor.line}
          lineCount={activeView_.state.doc.lines}
          currentOffset={activeView_.state.selection.main.head}
          length={activeView_.state.doc.length}
          onGo={goTo}
          onClose={() => { setShowGoTo(false); activeView()?.focus(); }}
        />
      )}
      {showSaveAs && activeTab && (
        <SaveAsDialog
          title={activeTab.title}
          encoding={activeTab.encoding}
          lineEnding={activeTab.lineEnding}
          onSave={(options) => void saveAsPlainFile(options)}
          onOpenSettings={() => { setShowSaveAs(false); setShowSettings(true); }}
          onClose={() => setShowSaveAs(false)}
        />
      )}
      {showSettings && (
        <SettingsDialog
          onClose={() => setShowSettings(false)}
          onSaved={() => {
            setShowSettings(false);
            setSaveMessage('Security settings saved encrypted.');
          }}
          onOpenKeys={(mode) => { setShowSettings(false); setKeysDialog(mode); }}
        />
      )}
      {keysDialog && (
        <KeysDialog
          mode={keysDialog}
          onClose={() => setKeysDialog(null)}
          onDone={(message) => {
            setKeysDialog(null);
            setNotice(message);
          }}
        />
      )}
    </main>
  );
}
