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

// Language modes and the file types each one opens and saves, in one table.
// The first extension of each entry is the default when saving.

interface FileTypeDefinition {
  language: string;
  description: string;
  extensions: readonly string[];
  fileNames?: readonly string[];
}

export const FILE_TYPES = [
  { language: 'Plain Text', description: 'Normal text file', extensions: ['txt', 'text', 'log', 'nfo'] },
  { language: 'Batch', description: 'Batch file', extensions: ['bat', 'cmd', 'nt'] },
  { language: 'C', description: 'C source file', extensions: ['c', 'h'] },
  { language: 'C++', description: 'C++ source file', extensions: ['cpp', 'cc', 'cxx', 'hpp', 'hh', 'hxx', 'ino'] },
  { language: 'C#', description: 'C# source file', extensions: ['cs'] },
  { language: 'CMake', description: 'CMake file', extensions: ['cmake'], fileNames: ['cmakelists.txt'] },
  { language: 'CoffeeScript', description: 'CoffeeScript file', extensions: ['coffee'] },
  { language: 'CSS', description: 'Cascade Style Sheets file', extensions: ['css'] },
  { language: 'Dart', description: 'Dart file', extensions: ['dart'] },
  { language: 'Diff', description: 'Diff file', extensions: ['diff', 'patch'] },
  { language: 'Dockerfile', description: 'Dockerfile', extensions: ['dockerfile'], fileNames: ['dockerfile'] },
  { language: 'Erlang', description: 'Erlang file', extensions: ['erl', 'hrl'] },
  { language: 'F#', description: 'F# file', extensions: ['fs', 'fsx', 'fsi'] },
  { language: 'Fortran', description: 'Fortran file', extensions: ['f90', 'f', 'for', 'f77', 'f95'] },
  { language: 'Go', description: 'Go source file', extensions: ['go'] },
  { language: 'Groovy', description: 'Groovy file', extensions: ['groovy', 'gradle'] },
  { language: 'Haskell', description: 'Haskell file', extensions: ['hs'] },
  { language: 'HTML', description: 'Hyper Text Markup Language file', extensions: ['html', 'htm', 'shtml', 'xhtml'] },
  { language: 'INI', description: 'MS ini file', extensions: ['ini', 'inf', 'cfg', 'conf', 'reg'] },
  { language: 'Java', description: 'Java source file', extensions: ['java'] },
  { language: 'JavaScript', description: 'JavaScript file', extensions: ['js', 'jsx', 'mjs', 'cjs'] },
  { language: 'JSON', description: 'JSON file', extensions: ['json', 'jsonc', 'map'] },
  { language: 'Julia', description: 'Julia file', extensions: ['jl'] },
  { language: 'Kotlin', description: 'Kotlin file', extensions: ['kt', 'kts'] },
  { language: 'LaTeX', description: 'LaTeX file', extensions: ['tex', 'ltx', 'sty'] },
  { language: 'LESS', description: 'LESS file', extensions: ['less'] },
  { language: 'Lua', description: 'Lua source file', extensions: ['lua'] },
  { language: 'Markdown', description: 'Markdown file', extensions: ['md', 'markdown', 'mkd'] },
  { language: 'Nginx', description: 'Nginx configuration', extensions: [], fileNames: ['nginx.conf'] },
  { language: 'NSIS', description: 'Nullsoft Scriptable Install System script file', extensions: ['nsi', 'nsh'] },
  { language: 'Objective-C', description: 'Objective-C source file', extensions: ['m', 'mm'] },
  { language: 'OCaml', description: 'OCaml file', extensions: ['ml', 'mli'] },
  { language: 'Pascal', description: 'Pascal source file', extensions: ['pas', 'pp', 'p', 'inc', 'lpr'] },
  { language: 'Perl', description: 'Perl source file', extensions: ['pl', 'pm', 'plx'] },
  { language: 'PHP', description: 'PHP Hypertext Preprocessor file', extensions: ['php', 'php3', 'php4', 'php5', 'phps', 'phpt', 'phtml'] },
  { language: 'PowerShell', description: 'Windows PowerShell', extensions: ['ps1', 'psm1', 'psd1'] },
  { language: 'Properties', description: 'Properties file', extensions: ['properties'] },
  { language: 'Protocol Buffers', description: 'Protocol Buffers file', extensions: ['proto'] },
  { language: 'Python', description: 'Python file', extensions: ['py', 'pyw'] },
  { language: 'R', description: 'R programming language', extensions: ['r'] },
  { language: 'Ruby', description: 'Ruby file', extensions: ['rb', 'rbw', 'rake', 'gemspec'] },
  { language: 'Rust', description: 'Rust file', extensions: ['rs'] },
  { language: 'Sass', description: 'Sass file', extensions: ['sass'] },
  { language: 'Scala', description: 'Scala file', extensions: ['scala', 'sc'] },
  { language: 'Scheme', description: 'Scheme file', extensions: ['scm', 'ss'] },
  { language: 'SCSS', description: 'SCSS file', extensions: ['scss'] },
  { language: 'Shell', description: 'Unix script file', extensions: ['sh', 'bash', 'zsh', 'ksh'] },
  { language: 'SQL', description: 'Structured Query Language file', extensions: ['sql'] },
  { language: 'Swift', description: 'Swift file', extensions: ['swift'] },
  { language: 'Tcl', description: 'Tool Command Language file', extensions: ['tcl'] },
  { language: 'TOML', description: "Tom's Obvious Minimal Language file", extensions: ['toml'] },
  { language: 'TypeScript', description: 'TypeScript file', extensions: ['ts', 'tsx', 'mts', 'cts'] },
  { language: 'VB.NET', description: 'Visual Basic .NET file', extensions: ['vb'] },
  { language: 'VBScript', description: 'Visual Basic script file', extensions: ['vbs'] },
  { language: 'Verilog', description: 'Verilog file', extensions: ['v', 'sv', 'svh'] },
  { language: 'VHDL', description: 'VHSIC Hardware Description Language file', extensions: ['vhd', 'vhdl'] },
  { language: 'Vue', description: 'Vue component', extensions: ['vue'] },
  { language: 'XML', description: 'eXtensible Markup Language file', extensions: ['xml', 'xaml', 'xsl', 'xslt', 'xsd', 'svg', 'csproj', 'vcxproj', 'config', 'manifest', 'plist'] },
  { language: 'YAML', description: "YAML Ain't Markup Language", extensions: ['yaml', 'yml'] },
] as const satisfies readonly FileTypeDefinition[];

export type SupportedLanguage = typeof FILE_TYPES[number]['language'];

export const SUPPORTED_LANGUAGES = FILE_TYPES.map((type) => type.language) as [SupportedLanguage, ...SupportedLanguage[]];

// Syntax modes in the editor's language package, where the menu name differs.
export const EDITOR_MODE_NAMES: Partial<Record<SupportedLanguage, string>> = {
  'Diff': 'diff',
  'INI': 'Properties files',
  'Properties': 'Properties files',
  'Protocol Buffers': 'ProtoBuf',
  'Verilog': 'SystemVerilog',
};

const byExtension = new Map<string, SupportedLanguage>();
const byFileName = new Map<string, SupportedLanguage>();
for (const type of FILE_TYPES as readonly FileTypeDefinition[]) {
  for (const extension of type.extensions) {
    if (!byExtension.has(extension)) {
      byExtension.set(extension, type.language as SupportedLanguage);
    }
  }
  for (const fileName of type.fileNames ?? []) {
    byFileName.set(fileName, type.language as SupportedLanguage);
  }
}

export function languageForFileName(filePath: string): SupportedLanguage {
  const name = (filePath.split(/[\\/]/).pop() ?? '').toLowerCase();
  const special = byFileName.get(name);
  if (special) {
    return special;
  }
  const dot = name.lastIndexOf('.');
  const extension = dot >= 0 ? name.slice(dot + 1) : '';
  return byExtension.get(extension) ?? 'Plain Text';
}

export function defaultExtensionFor(language: string): string {
  const type = (FILE_TYPES as readonly FileTypeDefinition[]).find((candidate) => candidate.language === language);
  return type?.extensions[0] ?? 'txt';
}

export interface DialogFileFilter {
  name: string;
  extensions: string[];
}

// Filters for the open dialog: everything first, then every type.
export function openDialogFilters(): DialogFileFilter[] {
  const typed = (FILE_TYPES as readonly FileTypeDefinition[])
    .filter((type) => type.extensions.length > 0)
    .map((type) => ({
      name: `${type.description} (${type.extensions.map((extension) => `*.${extension}`).join(';')})`,
      extensions: [...type.extensions],
    }));
  return [{ name: 'All types (*.*)', extensions: ['*'] }, ...typed];
}

// Filters for the save dialog: the note's own type first, then all the others.
export function saveDialogFilters(language: string): DialogFileFilter[] {
  const all = openDialogFilters().slice(1);
  const ownType = (FILE_TYPES as readonly FileTypeDefinition[]).find((type) => type.language === language);
  const ownIndex = ownType ? all.findIndex((filter) => filter.extensions[0] === ownType.extensions[0]) : -1;
  const ordered = ownIndex > 0 ? [all[ownIndex]!, ...all.filter((_, index) => index !== ownIndex)] : all;
  return [...ordered, { name: 'All types (*.*)', extensions: ['*'] }];
}
