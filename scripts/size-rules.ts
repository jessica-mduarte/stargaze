// Rules for `npm run size`: the approved weight of Stargaze lives in size-budget.json.

export interface SizeBudget {
  runtimeDependencies: string[];
  webJavaScriptGzipBytes: number;
}

/** Runtime dependencies must match the approved list exactly, so every addition is visible in review. */
export function checkDependencies(installed: string[], approved: string[]): string[] {
  const problems: string[] = [];
  for (const name of installed) {
    if (!approved.includes(name)) {
      problems.push(`runtime dependency "${name}" is not approved in size-budget.json`);
    }
  }
  for (const name of approved) {
    if (!installed.includes(name)) {
      problems.push(`"${name}" is approved in size-budget.json but is not a runtime dependency`);
    }
  }
  return problems;
}

export function checkWebJavaScript(gzipBytes: number, limitBytes: number): string[] {
  if (gzipBytes <= limitBytes) return [];
  return [`web JavaScript is ${formatKb(gzipBytes)} gzip, over the ${formatKb(limitBytes)} budget`];
}

export function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}
