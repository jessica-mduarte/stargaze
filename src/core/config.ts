import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDocument } from 'yaml';
import { CONFIG_FILE_NAMES, OPENSPEC_DIR } from './root.js';
import type { ReaderWarning } from './warnings.js';

/** The parts of `openspec/config.yaml` that Stargaze uses. Other keys are ignored. */
export interface ProjectConfig {
  schema?: string;
  store?: string;
  /** The project context (steering), trimmed; absent when missing or blank. */
  context?: string;
}

export interface LoadedConfig {
  config: ProjectConfig;
  /** Path of the config file relative to the root, or null when the project has none. */
  path: string | null;
  warnings: ReaderWarning[];
}

/**
 * Reads the project config. Never throws for bad content: invalid YAML or wrong types
 * give a warning and the defaults, so the dashboard keeps working.
 */
export function loadProjectConfig(root: string): LoadedConfig {
  const name = CONFIG_FILE_NAMES.find((file) => existsSync(join(root, OPENSPEC_DIR, file)));
  if (!name) return { config: {}, path: null, warnings: [] };

  const path = `${OPENSPEC_DIR}/${name}`;
  const warn = (message: string): ReaderWarning => ({ path, message });

  let text: string;
  try {
    text = readFileSync(join(root, OPENSPEC_DIR, name), 'utf8');
  } catch (error) {
    return { config: {}, path, warnings: [warn(`Could not read file: ${errorMessage(error)}`)] };
  }

  const document = parseDocument(text);
  const [firstError] = document.errors;
  if (firstError) {
    const message = `Invalid YAML, using defaults: ${firstLine(firstError.message)}`;
    return { config: {}, path, warnings: [warn(message)] };
  }

  const data: unknown = document.toJS();
  if (data === null || data === undefined) return { config: {}, path, warnings: [] };
  if (typeof data !== 'object' || Array.isArray(data)) {
    return { config: {}, path, warnings: [warn('Expected a YAML mapping, using defaults')] };
  }

  const config: ProjectConfig = {};
  const warnings: ReaderWarning[] = [];
  for (const key of ['schema', 'store'] as const) {
    const value = (data as Record<string, unknown>)[key];
    if (value === undefined || value === null) continue;
    if (typeof value === 'string' && value.trim() !== '') {
      config[key] = value.trim();
    } else {
      warnings.push(warn(`"${key}" must be a non-empty text value; ignoring it`));
    }
  }
  const context = (data as Record<string, unknown>).context;
  if (typeof context === 'string') {
    if (context.trim() !== '') config.context = context.trim();
  } else if (context !== undefined && context !== null) {
    warnings.push(warn('"context" must be text; ignoring it'));
  }
  return { config, path, warnings };
}

function firstLine(text: string): string {
  return text.split(/\r?\n/, 1)[0] ?? text;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
