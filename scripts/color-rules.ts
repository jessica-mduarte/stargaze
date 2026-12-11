// Rules for `npm run lint:colors`: every color must come from web/src/theme/.

export interface ColorViolation {
  line: number;
  match: string;
  reason: string;
}

const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white';
const COLOR_UTILITIES =
  'bg|text|border|border-[trblxy]|ring|ring-offset|outline|fill|stroke|from|via|to|divide|decoration|accent|caret|placeholder|shadow';

const RULES: { pattern: RegExp; reason: string }[] = [
  {
    pattern: /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g,
    reason: 'hex color',
  },
  {
    pattern: /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/g,
    reason: 'color function',
  },
  {
    pattern: new RegExp(`\\b(?:${COLOR_UTILITIES})-(?:${PALETTE})(?:-\\d{2,3})?\\b`, 'g'),
    reason: 'Tailwind palette class',
  },
];

export function findColorViolations(source: string): ColorViolation[] {
  const violations: ColorViolation[] = [];
  source.split(/\r?\n/).forEach((text, index) => {
    for (const { pattern, reason } of RULES) {
      for (const found of text.matchAll(pattern)) {
        violations.push({ line: index + 1, match: found[0], reason });
      }
    }
  });
  return violations;
}

export function isThemeFile(relativePath: string): boolean {
  return relativePath.replaceAll('\\', '/').startsWith('web/src/theme/');
}
