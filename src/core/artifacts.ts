import { posix } from 'node:path';
import { anyFileMatches, isGlobPattern, isSupportedPattern } from './glob.js';
import type { SchemaDefinition } from './schema.js';
import type { ReaderWarning } from './warnings.js';

export type ArtifactState = 'done' | 'skipped' | 'ready' | 'blocked';

export interface ArtifactStatus {
  id: string;
  generates: string;
  status: ArtifactState;
  requires: string[];
  /** For `blocked`: the required artifacts that are neither done nor skipped. */
  missing: string[];
}

export interface ArtifactStatusResult {
  artifacts: ArtifactStatus[];
  warnings: ReaderWarning[];
}

/** OpenSpec's rule: an artifact belongs to the specs tree when its output path starts with `specs/`. */
export function isSpecsArtifact(generates: string): boolean {
  return posix.normalize(generates.replaceAll('\\', '/')).startsWith('specs/');
}

/**
 * Computes artifact status the way OpenSpec does, from file existence only:
 * - `done`: a file matches the artifact's output path or glob
 * - `skipped`: the change sets `skip_specs: true`, the output is under `specs/`, and no file exists
 * - `ready`: every required artifact is done or skipped
 * - `blocked`: otherwise, with the missing requirements listed
 */
export function computeArtifactStatus(
  schema: SchemaDefinition,
  changeDir: string,
  changePath: string,
  skipSpecs: boolean,
): ArtifactStatusResult {
  const warnings: ReaderWarning[] = [];
  const done = new Set<string>();
  const skipped = new Set<string>();

  for (const artifact of schema.artifacts) {
    if (isGlobPattern(artifact.generates) && !isSupportedPattern(artifact.generates)) {
      warnings.push({
        path: changePath,
        message: `Artifact "${artifact.id}" uses a pattern Stargaze does not support yet ("${artifact.generates}"); it is shown as not done`,
      });
    } else if (anyFileMatches(changeDir, artifact.generates)) {
      done.add(artifact.id);
      continue;
    }
    if (skipSpecs && isSpecsArtifact(artifact.generates)) skipped.add(artifact.id);
  }

  const satisfied = (id: string) => done.has(id) || skipped.has(id);
  const artifacts = schema.artifacts.map((artifact): ArtifactStatus => {
    const missing = artifact.requires.filter((id) => !satisfied(id));
    const status: ArtifactState = done.has(artifact.id)
      ? 'done'
      : skipped.has(artifact.id)
        ? 'skipped'
        : missing.length === 0
          ? 'ready'
          : 'blocked';
    return {
      id: artifact.id,
      generates: artifact.generates,
      status,
      requires: artifact.requires,
      missing: status === 'blocked' ? missing : [],
    };
  });
  return { artifacts, warnings };
}
