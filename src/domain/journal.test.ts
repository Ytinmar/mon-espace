import { describe, expect, it } from 'vitest';
import type { Habit, Review } from '../data/types';
import { buildSnapshot, emptyEntry, entryHasWriting, isEntryEmpty, linesOf, matches, periodOf, periodTitle, previousReview, reviewId, suggestedPeriods, toMarkdown } from './journal';

const TODAY = '2026-12-10'; // jeudi

describe('journal', () => {
  it('entrée vide / avec écriture', () => {
    const e = emptyEntry(TODAY);
    expect(isEntryEmpty(e)).toBe(true);
    expect(isEntryEmpty({ ...e, mood: 4 })).toBe(false);
    expect(entryHasWriting({ ...e, mood: 4 })).toBe(false);
    expect(entryHasWriting({ ...e, wins: 'Fini mon devoir' })).toBe(true);
  });
  it('lignes : puces et numéros retirés, lignes vides ignorées', () => {
    expect(linesOf('- Sport\n\n• Lire 20 pages\n1. Appeler maman\n  ranger  ')).toEqual(['Sport', 'Lire 20 pages', 'Appeler maman', 'ranger']);
  });
  it('recherche sans accents ni majuscules', () => {
    const e = { ...emptyEntry(TODAY), notes: 'Très bonne séance à la piscine' };
    expect(matches(e, 'SEANCE')).toBe(true);
    expect(matches(e, 'course')).toBe(false);
  });
});

describe('bilans', () => {
  it('périodes et titres', () => {
    expect(periodOf('week', TODAY)).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(periodOf('month', TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodTitle('week', '2026-12-07', '2026-12-13')).toBe('Semaine du 7 au 13 déc.');
    expect(periodTitle('week', '2026-12-28', '2027-01-03')).toBe('Semaine du 28 déc. au 3 janv.');
    expect(periodTitle('week', '2026-06-01', '2026-06-07')).toBe('Semaine du 1er au 7 juin');
    expect(periodTitle('month', '2026-12-01', '2026-12-31')).toBe('Décembre 2026');
  });
  it('suggestions : périodes passées seulement si activité et pas encore faites', () => {
    const none = suggestedPeriods(TODAY, [], () => false).map((p) => p.label);
    expect(none).toEqual(['Cette semaine', 'Ce mois-ci']);
    const all = suggestedPeriods(TODAY, [], () => true);
    expect(all.map((p) => p.label)).toEqual(['Semaine dernière', 'Mois dernier', 'Cette semaine', 'Ce mois-ci']);
    expect(all[0]).toMatchObject({ from: '2026-11-30', to: '2026-12-06' });
    expect(all[1]).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
    const done = [{ id: reviewId('week', '2026-11-30') } as Review];
    expect(suggestedPeriods(TODAY, done, () => true).map((p) => p.label)).not.toContain('Semaine dernière');
  });
  it('bilan précédent du même type', () => {
    const r = (kind: 'week' | 'month', from: string) => ({ kind, from }) as Review;
    const list = [r('week', '2026-11-23'), r('week', '2026-11-30'), r('month', '2026-11-01')];
    expect(previousReview(list, { kind: 'week', from: '2026-12-07' })?.from).toBe('2026-11-30');
    expect(previousReview(list, { kind: 'month', from: '2026-11-01' })).toBeUndefined();
  });
  it('instantané : chiffres réels, période en cours coupée à aujourd’hui, humeur moyenne', () => {
    const h: Habit = { id: 'h', name: 'Lire', color: '#000', type: 'check', target: 1, schedule: { kind: 'daily' }, startDate: '2026-12-01', archived: false, order: 0, createdAt: 0, updatedAt: 0 };
    const logs = ['2026-12-07', '2026-12-08', '2026-12-09'].map((date) => ({ id: date, habitId: 'h', date, value: 1, updatedAt: 0 }));
    const entries = [
      { ...emptyEntry('2026-12-07'), mood: 4, energy: 2, wins: 'ok' },
      { ...emptyEntry('2026-12-08'), mood: 2 },
      { ...emptyEntry('2026-11-30'), mood: 1 }, // hors période
    ];
    const s = buildSnapshot({ tasks: [], habits: [h], logs, xp: [], goals: [], restDates: new Set(), today: TODAY }, entries, [], '2026-12-07', '2026-12-13');
    expect(s.days).toBe(4); // 7 → 10 décembre
    expect(s.habitRate).toBe(1); // aujourd'hui non fait : ne compte pas
    expect(s.habits).toEqual([{ name: 'Lire', color: '#000', rate: 1, done: 3, expected: 3 }]);
    expect(s.moodAvg).toBe(3);
    expect(s.energyAvg).toBe(2);
    expect(s.journalDays).toBe(2);
  });
  it('export Markdown', () => {
    const md = toMarkdown([{ ...emptyEntry(TODAY), mood: 5, wins: '- Sport\n- Lecture', notes: 'Belle journée' }, emptyEntry('2026-12-09')], []);
    expect(md).toContain('### Jeudi 10 décembre');
    expect(md).toContain('Journée excellente');
    expect(md).toContain('- Sport\n- Lecture');
    expect(md).not.toContain('9 décembre'); // entrée vide ignorée
  });
});
