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

// Code colors in a classic Notepad++-like light style, and brackets coloured by nesting depth.

import { HighlightStyle, language, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { RangeSetBuilder } from '@codemirror/state';
import type { EditorState, Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view';
import type { DecorationSet, ViewUpdate } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

export const codeHighlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.operatorKeyword, t.definitionKeyword, t.modifier], color: '#0000ff', fontWeight: 'bold' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: '#008000', fontStyle: 'italic' },
  { tag: [t.string, t.special(t.string), t.character], color: '#a31515' },
  { tag: [t.number, t.integer, t.float], color: '#ff8000' },
  { tag: [t.bool, t.null, t.atom, t.self], color: '#0000ff' },
  { tag: [t.regexp], color: '#811f3f' },
  { tag: [t.escape], color: '#ee0000' },
  // HTML / XML tags and attributes.
  { tag: [t.tagName], color: '#0000ff' },
  { tag: [t.angleBracket], color: '#0000ff' },
  { tag: [t.attributeName], color: '#e50000' },
  { tag: [t.attributeValue], color: '#8000ff' },
  { tag: [t.processingInstruction, t.meta, t.documentMeta, t.annotation], color: '#af00db' },
  // Names.
  { tag: [t.typeName, t.className, t.namespace], color: '#267f99' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: '#795e26' },
  { tag: [t.definition(t.variableName), t.definition(t.propertyName)], color: '#001080' },
  { tag: [t.propertyName], color: '#0451a5' },
  { tag: [t.special(t.variableName), t.local(t.variableName)], color: '#b000b0' },
  { tag: [t.labelName], color: '#808000', fontWeight: 'bold' },
  { tag: [t.operator, t.derefOperator, t.arithmeticOperator, t.logicOperator, t.compareOperator], color: '#444444' },
  { tag: [t.punctuation, t.separator], color: '#444444' },
  // Markdown.
  { tag: [t.heading], color: '#000080', fontWeight: 'bold' },
  { tag: [t.heading1], color: '#000080', fontWeight: 'bold', fontSize: '1.25em' },
  { tag: [t.heading2], color: '#000080', fontWeight: 'bold', fontSize: '1.15em' },
  { tag: [t.strong], fontWeight: 'bold' },
  { tag: [t.emphasis], fontStyle: 'italic' },
  { tag: [t.strikethrough], textDecoration: 'line-through' },
  { tag: [t.link, t.url], color: '#0645ad', textDecoration: 'underline' },
  { tag: [t.monospace], color: '#a31515', backgroundColor: '#f3f4f6' },
  { tag: [t.quote], color: '#6a737d', fontStyle: 'italic' },
  { tag: [t.list], color: '#0000ff' },
  { tag: [t.contentSeparator], color: '#808080' },
  { tag: [t.inserted], color: '#008000', backgroundColor: '#e6ffec' },
  { tag: [t.deleted], color: '#b31d28', backgroundColor: '#ffebe9' },
  { tag: [t.changed], color: '#b08800' },
  { tag: [t.invalid], color: '#ff0000', textDecoration: 'underline wavy' },
]);

// --- Brackets coloured by nesting depth ---

const BRACKET_COLORS = ['#0431fa', '#319331', '#7b3814', '#af00db'];
const OPEN = '([{';
const CLOSE = ')]}';
// Larger documents skip the depth colours to keep typing fast.
const MAX_RAINBOW_LENGTH = 300_000;
const SKIPPED_NODE = /comment|string|regexp|character|attributevalue/i;

const depthMarks = BRACKET_COLORS.map((_, index) => Decoration.mark({ class: `cm-snp-bracket-${index}` }));

// Ranges (from, to) inside strings and comments, where brackets are text.
function textRanges(state: EditorState, end: number): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  syntaxTree(state).iterate({
    from: 0,
    to: end,
    enter(node) {
      if (SKIPPED_NODE.test(node.name)) {
        ranges.push([node.from, node.to]);
        return false;
      }
      return undefined;
    },
  });
  return ranges;
}

export function bracketDecorations(state: EditorState, visible: ReadonlyArray<{ from: number; to: number }>): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  // Plain Text (no language) keeps plain brackets.
  if (!state.facet(language) || state.doc.length > MAX_RAINBOW_LENGTH || visible.length === 0) {
    return builder.finish();
  }
  const end = visible[visible.length - 1]!.to;
  const skip = textRanges(state, end);
  const text = state.doc.sliceString(0, end);
  let depth = 0;
  let skipIndex = 0;
  let visibleIndex = 0;
  for (let position = 0; position < text.length; position += 1) {
    const char = text[position]!;
    const open = OPEN.includes(char);
    if (!open && !CLOSE.includes(char)) {
      continue;
    }
    while (skipIndex < skip.length && skip[skipIndex]![1] <= position) {
      skipIndex += 1;
    }
    if (skipIndex < skip.length && skip[skipIndex]![0] <= position) {
      continue;
    }
    if (!open) {
      depth = Math.max(0, depth - 1);
    }
    while (visibleIndex < visible.length && visible[visibleIndex]!.to <= position) {
      visibleIndex += 1;
    }
    if (visibleIndex < visible.length && visible[visibleIndex]!.from <= position) {
      builder.add(position, position + 1, depthMarks[depth % depthMarks.length]!);
    }
    if (open) {
      depth += 1;
    }
  }
  return builder.finish();
}

const rainbowBrackets = ViewPlugin.fromClass(class {
  decorations: DecorationSet;

  constructor(view: EditorView) {
    this.decorations = bracketDecorations(view.state, view.visibleRanges);
  }

  update(update: ViewUpdate): void {
    if (update.docChanged || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)
      || update.startState.facet(language) !== update.state.facet(language)) {
      this.decorations = bracketDecorations(update.state, update.view.visibleRanges);
    }
  }
}, { decorations: (plugin) => plugin.decorations });

const bracketTheme = EditorView.theme({
  // The syntax colour's own span sits inside the bracket mark, so colour it too.
  ...Object.fromEntries(BRACKET_COLORS.map((color, index) => [
    `.cm-snp-bracket-${index}, .cm-snp-bracket-${index} span`,
    { color: `${color} !important`, fontWeight: 'bold' },
  ])),
  '&.cm-focused .cm-matchingBracket': { backgroundColor: '#c8e1ff', outline: '1px solid #5b9bd5' },
  '&.cm-focused .cm-nonmatchingBracket': { backgroundColor: '#ffd0d0', outline: '1px solid #e06666' },
});

export function codeColors(): Extension {
  return [syntaxHighlighting(codeHighlightStyle), rainbowBrackets, bracketTheme];
}
