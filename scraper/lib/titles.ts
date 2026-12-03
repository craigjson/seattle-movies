// Title cleanup and matching keys. Deterministic string rules only.

/** Format markers found in titles, in the order they are checked. */
const FORMAT_RULES: Array<[RegExp, string]> = [
  [/\b(?:on|in)\s+(?:glorious\s+)?70\s?mm\b|\(70\s?mm\)|\bthe\s+70\s?mm\s+print\b|\b70\s?mm\b/i, '70mm'],
  [/\b(?:on|in)\s+(?:glorious\s+)?35\s?mm\b|\(35\s?mm\)|\bthe\s+35\s?mm\s+print\b|\b35\s?mm\b/i, '35mm'],
  [/\b(?:on|in)\s+16\s?mm\b|\(16\s?mm\)|\b16\s?mm\b/i, '16mm'],
  [/\bin\s+IMAX\b|\(IMAX\)|\bIMAX\b(?!\s*[a-z])/i, 'IMAX'],
  [/\bin\s+3-?D\b|\(3-?D\)|\b3-?D\b/i, '3D'],
  [/\b2-?D\b/i, '2D'],
  [/\bnew\s+4K\s+restoration\b|\b4K\s+restoration\b/i, '4K restoration'],
  [/\b(?:with\s+)?(?:english\s+)?subtitles?\b|\bsubtitled\b/i, 'subtitled'],
];

/** Pull format markers out of a title. Returns the cleaned title and the formats found. */
export function extractFormats(raw: string): { title: string; formats: string[] } {
  let title = raw;
  const formats: string[] = [];
  for (const [re, fmt] of FORMAT_RULES) {
    if (re.test(title)) {
      formats.push(fmt);
      title = title.replace(re, ' ');
    }
  }
  title = title
    .replace(/\(\s*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*[-–—:|,]\s*$/, '')
    .replace(/^\s*[-–—:|,]\s*/, '')
    .trim();
  return { title: title || raw.trim(), formats };
}

const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'nor', 'of', 'on', 'or', 'the', 'to', 'vs', 'via', 'with']);

/** Title Case, but only for SHOUTED or all-lowercase titles; mixed case is trusted as written. */
export function titleCase(s: string): string {
  const letters = s.replace(/[^A-Za-z]/g, '');
  if (!letters) return s;
  const allUpper = letters === letters.toUpperCase();
  const allLower = letters === letters.toLowerCase();
  if (!allUpper && !allLower) return s;
  const words = s.toLowerCase().split(/(\s+)/);
  let wordIdx = 0;
  const last = words.filter((w) => w.trim()).length - 1;
  return words.map((w, j) => {
    if (!w.trim()) return w;
    const i = wordIdx++;
    // Roman numerals stay upper.
    if (/^(?=[ivxlc]+[.,:!?]?$)m*(c[md]|d?c{0,3})(x[cl]|l?x{0,3})(i[xv]|v?i{0,3})[.,:!?]?$/.test(w) && w.length > 1) {
      return w.toUpperCase();
    }
    const bare = w.replace(/[^a-z]/g, '');
    const prev = words.slice(0, j).join('').trim();
    const afterColon = /[:—–-]$/.test(prev);
    if (i !== 0 && i !== last && !afterColon && SMALL.has(bare)) return w;
    // Capitalize the first letter and letters after hyphens, slashes and opening brackets/quotes
    // (not after apostrophes: "Bluebeard's", not "Bluebeard'S").
    return w.replace(/(^|[-–/("]|^')([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
  }).join('');
}

/** Strip trailing "(2026, US, English)"-style metadata parentheticals. */
export function stripYearParenthetical(s: string): string {
  return s.replace(/\s*\([^()]*\b(?:19|20)\d{2}\b[^()]*\)\s*$/, '').trim();
}

/** Known abbreviations / variant spellings → canonical title. Keyed by normTitle. */
const ALIASES: Record<string, string> = {
  'hunger games sotr': 'The Hunger Games: Sunrise on the Reaping',
  'blue whales returnofgiants': 'Blue Whales: Return of the Giants',
  'blue whales returnofgiants 2d': 'Blue Whales: Return of the Giants',
};

/** Matching key: lowercase ASCII, & → and, no punctuation, no leading article. */
export function normTitle(s: string): string {
  return s
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^(the|a|an) /, '')
    .replace(/\s+/g, ' ');
}

const QA_RE = /\s*(?:[-–—:+,]\s*)?(?:with\s+|\+\s*)?(?:a\s+)?(?:post-?(?:film|screening)\s+|live\s+)?(?:filmmaker\s+|director\s+)?Q\s*&\s*A\b(?:\s+with\s+.+)?\s*$/i;

/** Full cleanup pipeline used by every source. */
export function cleanTitle(raw: string): { title: string; normTitle: string; formats: string[]; tags: string[] } {
  let base = raw.replace(/\s+/g, ' ').trim();
  const tags: string[] = [];
  if (QA_RE.test(base)) {
    tags.push('Q&A');
    base = base.replace(QA_RE, '').trim();
  }
  base = stripYearParenthetical(base);
  const { title: noFmt, formats } = extractFormats(base);
  let title = stripYearParenthetical(titleCase(noFmt));
  const alias = ALIASES[normTitle(title)];
  if (alias) title = alias;
  return { title, normTitle: normTitle(title), formats, tags };
}
