/**
 * Food search that copes with how Indian food names are typed: "chapathi" and "chapati", "daal"
 * and "dal", "idly" and "idli", "biriyani" and "biryani" all find the same food. It runs on the
 * device over the bundled catalogue and the user's custom foods, so results come as you type and
 * work offline.
 *
 * Every query word must match a word of the food's name, brand or aliases: exactly, as the start
 * of a word ("chap" -> "chapati"), or with one typo for words of four letters or more.
 */
import type { FoodCategoryOrCustom } from '../schemas/food-database';

export interface SearchableFood {
  name: string;
  aliases: readonly string[];
  category: FoodCategoryOrCustom;
  brand?: string | null;
}

/** Lower case, accents removed, anything but letters and digits turned into spaces. */
export function normalizeFoodText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * A spelling-tolerant key for one word. Folds the common romanisation variants of Hindi and
 * other Indian languages: aspirated consonants (bh, dh, kh, th, ch, sh -> b, d, k, t, c, s), long
 * vowels (aa, ee, oo), w/v, z/j, q/k, a final y as i, and doubled letters.
 */
export function phoneticKey(word: string): string {
  return word
    .replace(/([bcdgjkpst])h/g, '$1')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k')
    .replace(/ee|ii/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/y$/, 'i')
    .replace(/(.)\1+/g, '$1');
}

function keysOf(text: string): string[] {
  const norm = normalizeFoodText(text);
  return norm ? norm.split(' ').map(phoneticKey) : [];
}

/** Edit distance (with swapped neighbours counting as one edit), stopping once it exceeds `max`. */
function withinEdits(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let prevPrev: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, (prevPrev[j - 2] ?? 0) + 1);
      }
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return false;
    prevPrev = prev;
    prev = cur;
  }
  return (prev[b.length] ?? max + 1) <= max;
}

/** How well one query word matches one food word: 3 exact, 2 prefix, 1 one typo, 0 not at all. */
function wordScore(query: string, word: string): number {
  if (query === word) return 3;
  if (word.startsWith(query)) return 2;
  if (query.length >= 4 && withinEdits(query, word, 1)) return 1;
  // A typo inside a prefix: "chapa" for "chapati".
  if (query.length >= 5 && word.length > query.length) {
    if (withinEdits(query, word.slice(0, query.length), 1)) return 1;
  }
  return 0;
}

interface Entry<T> {
  food: T;
  order: number;
  nameKeys: string[];
  /** Brand and alias words, matched a little lower than the name. */
  otherKeys: string[];
  phrases: string[];
}

export interface FoodSearchOptions {
  category?: FoodCategoryOrCustom | null;
  limit?: number;
}

export interface FoodIndex<T extends SearchableFood> {
  /** Best matches first. An empty query lists the category (or everything) in curated order. */
  search(query: string, options?: FoodSearchOptions): T[];
  /** Names and aliases that complete what was typed, for suggestion chips. */
  suggest(query: string, limit?: number): string[];
}

export function createFoodIndex<T extends SearchableFood>(foods: readonly T[]): FoodIndex<T> {
  const entries: Entry<T>[] = foods.map((food, order) => {
    const others = [...food.aliases, ...(food.brand ? [food.brand] : [])];
    return {
      food,
      order,
      nameKeys: keysOf(food.name),
      otherKeys: others.flatMap(keysOf),
      phrases: [food.name, ...others].map((p) => keysOf(p).join(' ')),
    };
  });

  const terms = new Map<string, string>();
  for (const food of foods) {
    for (const term of [food.name, ...food.aliases]) {
      if (term.length > 24) continue;
      const key = keysOf(term).join(' ');
      if (key && !terms.has(key)) terms.set(key, term.toLowerCase());
    }
  }

  function score(entry: Entry<T>, queryWords: string[][], phrase: string): number {
    let total = 0;
    for (const forms of queryWords) {
      let best = 0;
      for (const q of forms) {
        for (const w of entry.nameKeys) best = Math.max(best, wordScore(q, w) * 1.5);
        for (const w of entry.otherKeys) best = Math.max(best, wordScore(q, w));
      }
      if (best === 0) return 0;
      total += best;
    }
    // The whole query as a name or alias ("rice", "dal chawal"), or the start of the name.
    if (entry.phrases.some((p) => p === phrase)) total += 6;
    else if (entry.phrases[0]?.startsWith(phrase)) total += 3;
    return total;
  }

  return {
    search(query, options = {}) {
      const { category = null, limit = 50 } = options;
      const inCategory = (e: Entry<T>) => !category || e.food.category === category;
      const queryKeys = keysOf(query);
      if (queryKeys.length === 0) {
        return entries
          .filter(inCategory)
          .slice(0, limit)
          .map((e) => e.food);
      }
      const phrase = queryKeys.join(' ');
      // "eggs" should find "egg": also try each word without a plural s.
      const queryWords = normalizeFoodText(query)
        .split(' ')
        .map((w) => (w.length > 3 && w.endsWith('s') ? [w, w.slice(0, -1)] : [w]))
        .map((forms) => forms.map(phoneticKey));
      return entries
        .filter(inCategory)
        .map((e) => ({ e, s: score(e, queryWords, phrase) }))
        .filter((r) => r.s > 0)
        .sort((a, b) => b.s - a.s || a.e.order - b.e.order)
        .slice(0, limit)
        .map((r) => r.e.food);
    },
    suggest(query, limit = 6) {
      const phrase = keysOf(query).join(' ');
      if (!phrase) return [];
      const out: string[] = [];
      for (const [key, term] of terms) {
        if (key !== phrase && (key.startsWith(phrase) || key.includes(` ${phrase}`))) {
          out.push(term);
        }
      }
      return out.sort((a, b) => a.length - b.length || a.localeCompare(b)).slice(0, limit);
    },
  };
}
