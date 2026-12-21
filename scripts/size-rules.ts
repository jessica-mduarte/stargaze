// Rules for `npm run size`: the approved weight of Stargaze lives in scripts/size-budget.json.

export interface SizeBudget {
  runtimeDependencies: string[];
  webJavaScriptGzipBytes: number;
  fontsAndIconsBytes: number;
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

/**
 * Finds places in built files that would load something from another host: a stylesheet
 * `url(...)` or `@import`, a `src` or `<link href>`, or a `fetch(...)`. Plain text such as
 * XML namespaces, license comments and documentation links is not a request and is allowed.
 */
export function findOutsideRequests(text: string): string[] {
  const host = String.raw`(?:https?:)?//(?!localhost[:/]|127\.0\.0\.1[:/])`;
  const patterns = [
    new RegExp(String.raw`url\(\s*['"]?${host}[^)'"\s]*`, 'g'),
    new RegExp(String.raw`@import\s+(?:url\()?['"]?${host}[^)'";\s]*`, 'g'),
    new RegExp(String.raw`\bsrc\s*=\s*['"]${host}[^'"]*`, 'g'),
    new RegExp(String.raw`<link\b[^>]*\bhref\s*=\s*['"]${host}[^'"]*`, 'g'),
    new RegExp(String.raw`\bfetch\(\s*['"\x60]${host}[^'"\x60]*`, 'g'),
  ];
  return patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[0]));
}

export function checkFontsAndIcons(bytes: number, limitBytes: number): string[] {
  if (bytes <= limitBytes) return [];
  return [`fonts and icons are ${formatKb(bytes)}, over the ${formatKb(limitBytes)} budget`];
}
