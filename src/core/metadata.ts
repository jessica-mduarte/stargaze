import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDocument } from 'yaml';
import type { ChangeLocation } from './changes.js';
import type { ReaderWarning } from './warnings.js';

/** The parts of a change's `.openspec.yaml` that Stargaze uses. Other keys are ignored, as in OpenSpec. */
export interface ChangeMetadata {
  schema?: string;
  created?: string;
  skipSpecs?: boolean;
}

export interface LoadedMetadata {
  metadata: ChangeMetadata;
  /** False when the change has no `.openspec.yaml`. */
  present: boolean;
  warnings: ReaderWarning[];
}

export const METADATA_FILE = '.openspec.yaml';

/** Reads `.openspec.yaml`; bad content gives a warning and empty metadata, never an error. */
export function readChangeMetadata(change: ChangeLocation): LoadedMetadata {
  const path = `${change.path}/${METADATA_FILE}`;
  const warn = (message: string): ReaderWarning => ({ path, message });

  let text: string;
  try {
    text = readFileSync(join(change.dir, METADATA_FILE), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { metadata: {}, present: false, warnings: [] };
    }
    return {
      metadata: {},
      present: true,
      warnings: [warn(`Could not read file: ${(error as Error).message}`)],
    };
  }

  const document = parseDocument(text);
  const [firstError] = document.errors;
  if (firstError) {
    const detail = firstError.message.split(/\r?\n/, 1)[0];
    return {
      metadata: {},
      present: true,
      warnings: [warn(`Invalid YAML, using the default schema: ${detail}`)],
    };
  }

  const data: unknown = document.toJS();
  if (data === null || data === undefined) return { metadata: {}, present: true, warnings: [] };
  if (typeof data !== 'object' || Array.isArray(data)) {
    return {
      metadata: {},
      present: true,
      warnings: [warn('Expected a YAML mapping, using the default schema')],
    };
  }

  const record = data as Record<string, unknown>;
  const metadata: ChangeMetadata = {};
  const warnings: ReaderWarning[] = [];

  for (const key of ['schema', 'created'] as const) {
    const value = record[key];
    if (value === undefined || value === null) continue;
    if (typeof value === 'string' && value.trim() !== '') metadata[key] = value.trim();
    else warnings.push(warn(`"${key}" must be a non-empty text value; ignoring it`));
  }

  const skipSpecs = record['skip_specs'];
  if (typeof skipSpecs === 'boolean') metadata.skipSpecs = skipSpecs;
  else if (skipSpecs !== undefined && skipSpecs !== null) {
    warnings.push(warn('"skip_specs" must be true or false; ignoring it'));
  }

  return { metadata, present: true, warnings };
}
