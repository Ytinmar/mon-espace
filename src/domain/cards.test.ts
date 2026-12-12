import { describe, expect, it } from 'vitest';
import type { Card, Deck } from '../data/types';
import { deckStats, dueToday, intervalLabel, nextInterval, parseCards, review } from './cards';

const T = '2026-12-12';
const card = (p: Partial<Card> = {}): Card => ({ id: Math.random().toString(36), deckId: 'd', front: 'Q', back: 'R', due: T, interval: 0, ease: 2.5, reps: 0, lapses: 0, createdAt: 1, updatedAt: 1, ...p });
const deck: Deck = { id: 'd', name: 'Droit', color: '#000', newPerDay: 2, createdAt: 1, updatedAt: 1 };

describe('répétition espacée', () => {
  it('nouvelle fiche : à revoir → dans la séance, bien → demain, facile → 4 j', () => {
    expect(nextInterval(card(), 'again').interval).toBe(0);
    expect(nextInterval(card(), 'good').interval).toBe(1);
    expect(nextInterval(card(), 'easy').interval).toBe(4);
  });
  it('les écarts grandissent quand on sait', () => {
    let c = card();
    const days: number[] = [];
    let day = T;
    for (let i = 0; i < 5; i++) {
      c = review(c, 'good', day);
      days.push(c.interval);
      day = c.due;
    }
    expect(days).toEqual([1, 3, 8, 20, 50]);
  });
  it('oubli : la fiche revient tout de suite, la facilité baisse', () => {
    const c = review(card({ interval: 20, reps: 4, due: T }), 'again', T);
    expect(c).toMatchObject({ interval: 0, due: T, lapses: 1, ease: 2.3 });
    expect(review(c, 'good', T).interval).toBe(1);
  });
  it('à faire aujourd’hui : retards d’abord, nouvelles dans la limite du jour', () => {
    const cards = [card({ reps: 2, interval: 3, due: '2026-12-10' }), card({ reps: 2, interval: 3, due: '2026-12-20' }), card(), card(), card(), card({ reps: 1, interval: 1, firstReview: T, due: '2026-12-13' })];
    const d = dueToday(deck, cards, T);
    expect(d.review.length).toBe(1);
    expect(d.fresh.length).toBe(1); // limite 2, une déjà commencée aujourd'hui
    expect(deckStats(deck, cards, T)).toMatchObject({ total: 6, fresh: 3, dueNow: 2 });
  });
  it('libellés', () => {
    expect(intervalLabel(0)).toBe('Maintenant');
    expect(intervalLabel(3)).toBe('3 j');
    expect(intervalLabel(60)).toBe('2 mois');
  });
});

describe('import', () => {
  it('JSON au format demandé à Claude', () => {
    const r = parseCards('{"paquet": "Droit civil – ch. 3", "fiches": [{"question": "Qu\'est-ce qu\'un contrat ?", "reponse": "Un accord de volontés."}, {"question": "Vide"}]}');
    expect(r).toEqual({ name: 'Droit civil – ch. 3', cards: [{ front: "Qu'est-ce qu'un contrat ?", back: 'Un accord de volontés.' }], skipped: 1 });
  });
  it('JSON collé depuis une réponse avec ```json, autres noms de champs', () => {
    const r = parseCards('Voici tes fiches :\n```json\n[{"front": "A", "back": "B"}, {"recto": "C", "verso": "D"}]\n```\nBon courage');
    expect(r.cards).toEqual([{ front: 'A', back: 'B' }, { front: 'C', back: 'D' }]);
  });
  it('CSV avec en-tête, guillemets, virgules et retour à la ligne dans une réponse', () => {
    const r = parseCards('question,réponse\n"Date du Code civil ?",1804\n"Sources du droit ?","La loi, la coutume,\nla jurisprudence"');
    expect(r.cards).toEqual([
      { front: 'Date du Code civil ?', back: '1804' },
      { front: 'Sources du droit ?', back: 'La loi, la coutume,\nla jurisprudence' },
    ]);
  });
  it('une fiche par ligne « question ; réponse » (les virgules restent dans le texte)', () => {
    const r = parseCards("Capitale de l'Italie, en un mot ; Rome\nAuteur du Contrat social ; Rousseau\nligne sans séparateur");
    expect(r.cards).toEqual([{ front: "Capitale de l'Italie, en un mot", back: 'Rome' }, { front: 'Auteur du Contrat social', back: 'Rousseau' }]);
    expect(r.skipped).toBe(1);
  });
  it('tabulations (copié depuis un tableur)', () => {
    expect(parseCards('A\tB\nC\tD').cards.length).toBe(2);
  });
});
