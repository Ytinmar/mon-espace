import type { Card } from '../data/types';

// Examen blanc : questions tirées des fiches, QCM (mauvais choix pris dans les autres fiches) ou réponse libre.

export interface QuizQuestion {
  card: Card;
  /** QCM : 4 réponses mélangées (dont la bonne) ; absent = réponse libre */
  options?: string[];
}

/** Mélange (Fisher-Yates) avec un générateur de hasard remplaçable pour les tests. */
export function shuffle<T>(list: T[], rnd: () => number = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const key = (s: string) => s.trim().toLowerCase();

/**
 * Prépare l'examen blanc : `count` fiches au hasard parmi `cards`.
 * En QCM, les 3 mauvais choix viennent des réponses des autres fiches (du même paquet d'abord, puis de `pool`).
 * Une question sans assez de mauvais choix différents passe en réponse libre.
 */
export function buildQuiz(cards: Card[], count: number, mode: 'mcq' | 'free', pool: Card[] = cards, rnd: () => number = Math.random): QuizQuestion[] {
  const picked = shuffle(cards, rnd).slice(0, count > 0 ? count : cards.length);
  return picked.map((card) => {
    if (mode === 'free') return { card };
    const seen = new Set([key(card.back)]);
    const wrong: string[] = [];
    const sameDeck = shuffle(cards.filter((c) => c.deckId === card.deckId && c.id !== card.id), rnd);
    const others = shuffle(pool.filter((c) => c.deckId !== card.deckId), rnd);
    for (const c of [...sameDeck, ...others]) {
      if (wrong.length >= 3) break;
      if (seen.has(key(c.back))) continue;
      seen.add(key(c.back));
      wrong.push(c.back);
    }
    if (wrong.length < 3) return { card };
    return { card, options: shuffle([card.back, ...wrong], rnd) };
  });
}

/** Score sur 20, arrondi au dixième. */
export const scoreOn20 = (correct: number, total: number) => (total ? Math.round((correct / total) * 200) / 10 : 0);
