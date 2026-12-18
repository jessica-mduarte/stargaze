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
  {
    // Badge fills and inks belong to states: pick them in web/src/theme/states.tsx.
    pattern: new RegExp(`\\b(?:${COLOR_UTILITIES})-(?:badge|ink)-[a-z]+\\b`, 'g'),
    reason: 'state color outside the state registry (web/src/theme/states.tsx)',
  },
  {
    // Icons come from web/src/theme/icons.tsx; only the logo draws its own SVG.
    pattern: /<svg\b/g,
    reason: 'icon outside the icon set (web/src/theme/icons.tsx)',
  },
];

/** Files allowed to draw their own SVG: the logo is not an icon. */
const OWN_SVG = ['web/src/components/logo.tsx'];

export function findColorViolations(source: string, relativePath = ''): ColorViolation[] {
  const ownSvg = OWN_SVG.includes(relativePath.replaceAll('\\', '/'));
  const violations: ColorViolation[] = [];
  source.split(/\r?\n/).forEach((text, index) => {
    for (const { pattern, reason } of RULES) {
      if (ownSvg && pattern.source === '<svg\\b') continue;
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
