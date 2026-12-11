import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { OPENSPEC_DIR } from './root.js';
import type { ReaderWarning } from './warnings.js';

/*
 * Reads main specs and delta specs with the same rules as OpenSpec 2.3
 * (src/core/parsers/markdown-parser.ts and requirement-blocks.ts), so requirement
 * counts match `openspec list --specs`. Headings inside fenced code are ignored.
 */

export interface ScenarioSummary {
  name: string;
  line: number;
}

export interface RequirementSummary {
  name: string;
  line: number;
  scenarios: ScenarioSummary[];
}

export interface MainSpec {
  /** Capability path, such as `user-auth` or `identity/sessions`. */
  id: string;
  /** Path of the spec file relative to the project root. */
  path: string;
  purpose: string;
  /** 0 when the spec has no Purpose or no Requirements section, as in OpenSpec. */
  requirementCount: number;
  requirements: RequirementSummary[];
  warnings: ReaderWarning[];
}

export interface DeltaSpec {
  /** Capability path the delta applies to. */
  id: string;
  /** Path of the delta file relative to the project root. */
  path: string;
  added: RequirementSummary[];
  modified: RequirementSummary[];
  removed: string[];
  renamed: { from: string; to: string }[];
}

const REQUIREMENT_HEADER = /^###\s*Requirement:\s*(.+)\s*$/i;
const HEADING = /^(#{1,6})\s+(.+)$/;

// ---------------------------------------------------------------- shared helpers

function toLines(content: string): string[] {
  return content.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
}

/** Same rule as OpenSpec: lines inside a ``` or ~~~ fence (including the fence lines) are code. */
export function codeFenceMask(lines: string[]): boolean[] {
  const mask = new Array<boolean>(lines.length).fill(false);
  let open: { marker: string; length: number } | null = null;
  lines.forEach((line, index) => {
    if (!open) {
      const match = /^\s*(`{3,}|~{3,})(.*)/.exec(line);
      if (match && !(match[1]![0] === '`' && match[2]!.includes('`'))) {
        open = { marker: match[1]![0]!, length: match[1]!.length };
        mask[index] = true;
      }
      return;
    }
    mask[index] = true;
    const close = /^\s*(`{3,}|~{3,})\s*$/.exec(line);
    if (close && close[1]![0] === open.marker && close[1]!.length >= open.length) open = null;
  });
  return mask;
}

function stripClosingHashes(title: string): string {
  return title.replace(/[ \t]+#+[ \t]*$/, '').trim();
}

function stripPrefix(title: string, prefix: 'Requirement' | 'Scenario'): string {
  return stripClosingHashes(title.replace(new RegExp(`^${prefix}:\\s*`, 'i'), ''));
}

// ---------------------------------------------------------------- main specs

interface Section {
  level: number;
  title: string;
  line: number;
  start: number;
  end: number;
  children: Section[];
}

function parseSections(lines: string[], mask: boolean[]): Section[] {
  const roots: Section[] = [];
  const stack: Section[] = [];
  const headings: { index: number; level: number; title: string }[] = [];
  lines.forEach((line, index) => {
    const match = mask[index] ? null : HEADING.exec(line);
    if (match)
      headings.push({ index, level: match[1]!.length, title: stripClosingHashes(match[2]!) });
  });
  headings.forEach((heading, n) => {
    const next = headings.slice(n + 1).find((h) => h.level <= heading.level);
    const section: Section = {
      level: heading.level,
      title: heading.title,
      line: heading.index + 1,
      start: heading.index + 1,
      end: next ? next.index : lines.length,
      children: [],
    };
    while (stack.length > 0 && stack[stack.length - 1]!.level >= section.level) stack.pop();
    (stack.length > 0 ? stack[stack.length - 1]!.children : roots).push(section);
    stack.push(section);
  });
  return roots;
}

function findSection(sections: Section[], title: string): Section | undefined {
  for (const section of sections) {
    if (section.title.toLowerCase() === title.toLowerCase()) return section;
    const child = findSection(section.children, title);
    if (child) return child;
  }
  return undefined;
}

function sectionText(lines: string[], section: Section): string {
  return lines.slice(section.start, section.end).join('\n').trim();
}

/** Parses a main spec file's content. */
export function parseMainSpec(content: string): {
  purpose: string;
  requirements: RequirementSummary[];
  requirementCount: number;
  problem: string | null;
} {
  const lines = toLines(content);
  const sections = parseSections(lines, codeFenceMask(lines));
  const purposeSection = findSection(sections, 'Purpose');
  const purpose = purposeSection ? sectionText(lines, purposeSection) : '';
  const requirementsSection = findSection(sections, 'Requirements');

  const requirements = (requirementsSection?.children ?? []).map((child) => ({
    name: stripPrefix(child.title, 'Requirement'),
    line: child.line,
    scenarios: child.children
      .filter((scenario) => sectionText(lines, scenario).length > 0)
      .map((scenario) => ({ name: stripPrefix(scenario.title, 'Scenario'), line: scenario.line })),
  }));

  const problem = !purpose
    ? 'Spec has no Purpose section; OpenSpec counts 0 requirements'
    : !requirementsSection
      ? 'Spec has no Requirements section; OpenSpec counts 0 requirements'
      : null;
  return { purpose, requirements, requirementCount: problem ? 0 : requirements.length, problem };
}

// ---------------------------------------------------------------- delta specs

function frontmatterEnd(lines: string[]): number {
  if (lines[0]?.trimEnd() !== '---') return 0;
  let sawKey = false;
  let sawComment = false;
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^#{2,6}(?:\s|$)/.test(line) || REQUIREMENT_HEADER.test(line)) return 0;
    if (line.trimEnd() === '---') return sawKey || !sawComment ? i + 1 : 0;
    if (sawKey || !line.trim()) continue;
    if (line.trimStart().startsWith('#')) {
      sawComment = true;
      continue;
    }
    if (!/^[A-Za-z0-9_-]+\s*:/.test(line)) return 0;
    sawKey = true;
  }
  return 0;
}

interface Body {
  lines: string[];
  mask: boolean[];
  firstLine: number;
}

function deltaSections(lines: string[], mask: boolean[]): Map<string, Body[]> {
  const headers: { title: string; index: number }[] = [];
  lines.forEach((line, index) => {
    const match = mask[index] ? null : /^(##)\s+(.+)$/.exec(line);
    if (match) headers.push({ title: stripClosingHashes(match[2]!).toLowerCase(), index });
  });
  const sections = new Map<string, Body[]>();
  headers.forEach((header, n) => {
    const end = headers[n + 1]?.index ?? lines.length;
    const body = {
      lines: lines.slice(header.index + 1, end),
      mask: mask.slice(header.index + 1, end),
      firstLine: header.index + 2,
    };
    sections.set(header.title, [...(sections.get(header.title) ?? []), body]);
  });
  return sections;
}

function requirementBlocks(body: Body): RequirementSummary[] {
  const blocks: RequirementSummary[] = [];
  let current: RequirementSummary | undefined;
  body.lines.forEach((line, i) => {
    if (body.mask[i]) return;
    const requirement = REQUIREMENT_HEADER.exec(line);
    if (requirement) {
      current = {
        name: stripClosingHashes(requirement[1]!),
        line: body.firstLine + i,
        scenarios: [],
      };
      blocks.push(current);
      return;
    }
    const scenario = /^####\s+(.+)$/.exec(line);
    if (scenario && current) {
      current.scenarios.push({
        name: stripPrefix(scenario[1]!, 'Scenario'),
        line: body.firstLine + i,
      });
    }
  });
  return blocks;
}

function removedNames(body: Body): string[] {
  const names: string[] = [];
  body.lines.forEach((line, i) => {
    if (body.mask[i]) return;
    const match =
      REQUIREMENT_HEADER.exec(line) ?? /^\s*[-*+]\s*`?###\s*Requirement:\s*(.+?)`?\s*$/.exec(line);
    if (match) names.push(stripClosingHashes(match[1]!));
  });
  return names;
}

function renamedPairs(body: Body): { from: string; to: string }[] {
  const pairs: { from: string; to: string }[] = [];
  let pending: string | undefined;
  body.lines.forEach((line, i) => {
    if (body.mask[i]) return;
    const from = /^\s*[-*+]?\s*FROM:\s*`?###\s*Requirement:\s*(.+?)`?\s*$/.exec(line);
    const to = /^\s*[-*+]?\s*TO:\s*`?###\s*Requirement:\s*(.+?)`?\s*$/.exec(line);
    if (from) pending = stripClosingHashes(from[1]!);
    else if (to && pending !== undefined) {
      pairs.push({ from: pending, to: stripClosingHashes(to[1]!) });
      pending = undefined;
    }
  });
  return pairs;
}

/** Parses a delta spec's content into its four operations. */
export function parseDeltaSpec(content: string): Omit<DeltaSpec, 'id' | 'path'> {
  const lines = toLines(content);
  lines.fill('', 0, frontmatterEnd(lines));
  const sections = deltaSections(lines, codeFenceMask(lines));
  const bodies = (title: string) => sections.get(title) ?? [];
  return {
    added: bodies('added requirements').flatMap(requirementBlocks),
    modified: bodies('modified requirements').flatMap(requirementBlocks),
    removed: bodies('removed requirements').flatMap(removedNames),
    renamed: bodies('renamed requirements').flatMap(renamedPairs),
  };
}

// ---------------------------------------------------------------- reading from disk

/**
 * Every `spec.md` below `specsDir` in a sub-folder, as OpenSpec discovers them: names
 * starting with a dot are skipped, and the capability id is the folder path. Links
 * that lead outside `specsDir` are ignored.
 */
export function discoverSpecFiles(specsDir: string): { id: string; file: string }[] {
  let realRoot: string;
  try {
    realRoot = realpathSync(specsDir);
  } catch {
    return [];
  }
  const found: { id: string; file: string }[] = [];
  const walk = (dir: string, segments: string[]) => {
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      if (name.startsWith('.')) continue;
      const path = join(dir, name);
      const stats = statSync(path, { throwIfNoEntry: false });
      if (!stats || !isInside(path, realRoot)) continue;
      if (stats.isDirectory()) walk(path, [...segments, name]);
      else if (name === 'spec.md' && segments.length > 0 && stats.isFile()) {
        found.push({ id: segments.join('/'), file: path });
      }
    }
  };
  walk(specsDir, []);
  return found.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function isInside(path: string, realRoot: string): boolean {
  try {
    const real = realpathSync(path);
    return real === realRoot || real.startsWith(realRoot + sep);
  } catch {
    return false;
  }
}

/** Reads every main spec under `openspec/specs/`. */
export function readMainSpecs(root: string): MainSpec[] {
  return discoverSpecFiles(join(root, OPENSPEC_DIR, 'specs')).map(({ id, file }) => {
    const path = `${OPENSPEC_DIR}/specs/${id}/spec.md`;
    try {
      const { purpose, requirements, requirementCount, problem } = parseMainSpec(
        readFileSync(file, 'utf8'),
      );
      return {
        id,
        path,
        purpose,
        requirementCount,
        requirements,
        warnings: problem ? [{ path, message: problem }] : [],
      };
    } catch (error) {
      return {
        id,
        path,
        purpose: '',
        requirementCount: 0,
        requirements: [],
        warnings: [{ path, message: `Could not read spec: ${(error as Error).message}` }],
      };
    }
  });
}

/** Reads the delta specs of one change (its `specs/<capability>/spec.md` files). */
export function readDeltaSpecs(
  changeDir: string,
  changePath: string,
): { deltas: DeltaSpec[]; warnings: ReaderWarning[] } {
  const warnings: ReaderWarning[] = [];
  const deltas: DeltaSpec[] = [];
  for (const { id, file } of discoverSpecFiles(join(changeDir, 'specs'))) {
    const path = `${changePath}/specs/${id}/spec.md`;
    try {
      deltas.push({ id, path, ...parseDeltaSpec(readFileSync(file, 'utf8')) });
    } catch (error) {
      warnings.push({ path, message: `Could not read delta spec: ${(error as Error).message}` });
    }
  }
  return { deltas, warnings };
}
