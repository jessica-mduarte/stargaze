import type { SpecImpact } from '../api/types';

export type ImpactSize = 'none' | 'small' | 'medium' | 'large';

/** Size of a change's effect on the specs, from the number of requirements it touches. */
export function impactSize(impact: SpecImpact): ImpactSize {
  const touched = impact.added + impact.modified + impact.removed + impact.renamed;
  if (touched === 0) return 'none';
  if (touched <= 3) return 'small';
  if (touched <= 9) return 'medium';
  return 'large';
}
