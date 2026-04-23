/**
 * Customer name similarity utilities.
 *
 * Designed to catch likely-duplicate company / individual names entered in
 * Turkish-language workflows where the same business is often written with
 * different combinations of legal qualifiers ("Ltd. Şti.", "A.Ş."), trade
 * descriptors ("Ticaret", "Sanayi", "Mühendislik", "Hizmetleri",
 * "Teknoloji"), and accented characters (ç, ğ, ı, ö, ş, ü, â, î, û).
 *
 * The helper exposes a single `findSimilarCustomers` entry point that takes
 * a target name and an array of candidate customers and returns the most
 * likely duplicates ranked by similarity. Threshold and suffix list are
 * configurable so the same primitive can power a future "did you mean"
 * UI feature.
 */

export interface CustomerLike {
  id: number | string;
  name: string | null | undefined;
  [key: string]: any;
}

export interface SimilarityMatch<T extends CustomerLike> {
  customer: T;
  score: number;
  reason: "exact" | "exact-normalized" | "substring" | "fuzzy";
}

export interface SimilarityOptions {
  /**
   * Minimum normalized Levenshtein similarity (0..1) for a fuzzy match to
   * be reported. Defaults to 0.85 which empirically catches typos and
   * minor word-order changes without flooding the user with false positives.
   */
  threshold?: number;
  /** Maximum number of matches to return (defaults to 5). */
  limit?: number;
  /** Extra suffixes/descriptors to strip in addition to the built-in list. */
  extraSuffixes?: string[];
}

/**
 * Turkish + common Latin accent folding. Performed before suffix stripping
 * so that "Şti" / "sti" / "ŞTİ" all collapse to the same token.
 */
const ACCENT_MAP: Record<string, string> = {
  ç: "c", Ç: "c",
  ğ: "g", Ğ: "g",
  ı: "i", İ: "i",
  ö: "o", Ö: "o",
  ş: "s", Ş: "s",
  ü: "u", Ü: "u",
  â: "a", Â: "a",
  î: "i", Î: "i",
  û: "u", Û: "u",
  é: "e", É: "e",
  á: "a", Á: "a",
  ñ: "n", Ñ: "n",
};

export function foldAccents(input: string): string {
  let out = "";
  for (const ch of input) {
    out += ACCENT_MAP[ch] ?? ch;
  }
  // Catch any remaining diacritics via NFD decomposition.
  return out.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/**
 * Words that carry no identifying information for a Turkish business name.
 * All entries are stored already accent-folded and lower-cased so they can
 * be matched against the post-folding token stream cheaply.
 */
const DEFAULT_SUFFIXES = [
  // Turkish legal / corporate forms
  "ltd", "limited", "sti", "ste", "as",
  "anonim", "sirket", "sirketi",
  "kollektif", "komandit", "kooperatif", "kooperatifi",
  // Turkish trade descriptors
  "ticaret", "tic", "ticareti",
  "sanayi", "san", "sanayii",
  "muhendislik", "muh",
  "hizmet", "hizmetler", "hizmetleri", "hiz",
  "teknoloji", "tek", "teknolojileri",
  "insaat", "ins",
  "otomotiv", "oto",
  "gida", "gidalari",
  "tekstil", "tekstili",
  "nakliyat", "nakliye", "lojistik",
  "ithalat", "ihracat", "dis", "disticaret",
  "grup", "grubu", "holding",
  "endustri", "endustriyel",
  "uretim", "imalat",
  "danismanlik", "egitim", "yazilim",
  // Common English / European legal forms
  "inc", "llc", "gmbh", "co", "company", "corp", "corporation",
  "plc", "sa", "sas", "srl", "ag", "bv", "nv", "oy", "ab",
  "pty",
  // Common connectors that carry no identifying signal in either Turkish or English.
  "ve", "and", "of",
];

// Punctuation handled in two stages: first drop intra-word marks (dots,
// apostrophes, ampersands) without inserting a space so abbreviations like
// "A.Ş." collapse to "AŞ" before being lowercased, then replace any remaining
// non-alphanumeric character with whitespace.
const INTRA_WORD_PUNCT_RE = /[.'’`&]+/g;
const PUNCT_RE = /[^a-z0-9 ]+/g;
const WHITESPACE_RE = /\s+/g;

/**
 * Returns a canonical form of a customer name suitable for comparison.
 *
 * Steps:
 *   1. Accent-fold (Turkish + general diacritics).
 *   2. Lowercase and strip punctuation.
 *   3. Tokenize and drop suffix/descriptor tokens.
 *   4. Collapse whitespace.
 *
 * The result is empty-safe — callers may compare with `===` or pass into
 * Levenshtein without further normalization.
 */
export function normalizeCustomerName(
  name: string,
  extraSuffixes: string[] = [],
): string {
  if (!name) return "";
  const folded = foldAccents(name).toLowerCase();
  const collapsed = folded.replace(INTRA_WORD_PUNCT_RE, "");
  const cleaned = collapsed.replace(PUNCT_RE, " ").replace(WHITESPACE_RE, " ").trim();
  if (!cleaned) return "";
  const stop = new Set([...DEFAULT_SUFFIXES, ...extraSuffixes.map(s => foldAccents(s).toLowerCase())]);
  const kept = cleaned.split(" ").filter(tok => tok && !stop.has(tok));
  return kept.join(" ").trim();
}

/** Classic iterative Levenshtein with O(min(a,b)) memory. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  // Ensure b is the shorter of the two for memory efficiency.
  if (a.length < b.length) {
    const tmp = a; a = b; b = tmp;
  }
  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        curr[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + cost,
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

/** Normalized similarity in [0, 1]. */
export function similarityScore(a: string, b: string): number {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  const dist = levenshtein(a, b);
  const max = Math.max(a.length, b.length);
  return max === 0 ? 1 : 1 - dist / max;
}

/**
 * Rank candidates by likelihood of being a duplicate of `target`.
 *
 * The function combines three signals, returning the strongest reason:
 *   - Raw exact match (case-sensitive equality on trimmed input).
 *   - Exact match after normalization.
 *   - Substring match in either direction on normalized form.
 *   - Fuzzy match via Levenshtein at >= `threshold` similarity.
 */
export function findSimilarCustomers<T extends CustomerLike>(
  target: string,
  customers: T[],
  options: SimilarityOptions = {},
): SimilarityMatch<T>[] {
  const threshold = options.threshold ?? 0.85;
  const limit = options.limit ?? 5;
  const extras = options.extraSuffixes ?? [];

  const targetTrim = (target || "").trim();
  if (!targetTrim) return [];
  const targetLower = targetTrim.toLowerCase();
  const targetN = normalizeCustomerName(targetTrim, extras);

  const matches: SimilarityMatch<T>[] = [];
  for (const c of customers) {
    const name = (c.name || "").trim();
    if (!name) continue;
    const nameLower = name.toLowerCase();
    const nameN = normalizeCustomerName(name, extras);

    let score = 0;
    let reason: SimilarityMatch<T>["reason"] | null = null;

    if (nameLower === targetLower) {
      score = 1; reason = "exact";
    } else if (targetN && nameN && nameN === targetN) {
      score = 0.99; reason = "exact-normalized";
    } else if (
      targetN && nameN &&
      (nameN.includes(targetN) || targetN.includes(nameN))
    ) {
      const minLen = Math.min(targetN.length, nameN.length);
      const maxLen = Math.max(targetN.length, nameN.length);
      score = Math.max(0.9, minLen / maxLen);
      reason = "substring";
    } else {
      const s = similarityScore(targetN || targetLower, nameN || nameLower);
      if (s >= threshold) {
        score = s;
        reason = "fuzzy";
      }
    }

    if (reason) matches.push({ customer: c, score, reason });
  }

  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, limit);
}
