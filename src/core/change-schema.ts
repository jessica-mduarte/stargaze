import type { ChangeLocation } from './changes.js';
import { readChangeMetadata, type ChangeMetadata } from './metadata.js';
import {
  loadSchema,
  resolveSchemaName,
  type SchemaDefinition,
  type SchemaSource,
} from './schema.js';
import type { ReaderWarning } from './warnings.js';

export interface ChangeSchema {
  /** The schema name the change uses. */
  name: string;
  /** Where the name came from. */
  from: 'change' | 'config' | 'default';
  /** The definition, or null when it is unknown or invalid (artifact status is then unknown). */
  schema: SchemaDefinition | null;
  source: SchemaSource | null;
  metadata: ChangeMetadata;
  warnings: ReaderWarning[];
}

/**
 * Resolves a change's schema: `.openspec.yaml` → project config → `spec-driven`,
 * then loads it from the project, the user's schema folder, or the built-ins.
 */
export function resolveChangeSchema(
  change: ChangeLocation,
  root: string,
  configSchema: string | undefined,
  options: { userDir?: string } = {},
): ChangeSchema {
  const { metadata, warnings } = readChangeMetadata(change);
  const { name, from } = resolveSchemaName(metadata.schema, configSchema);
  const loaded = loadSchema(name, root, options);
  const all = [...warnings, ...loaded.warnings];
  if (!loaded.schema && loaded.warnings.length === 0) {
    all.push({
      path: `${change.path}/.openspec.yaml`,
      message: `Unknown schema "${name}": artifact status is unknown, documents are still viewable`,
    });
  }
  return { name, from, schema: loaded.schema, source: loaded.source, metadata, warnings: all };
}
