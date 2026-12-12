import { describe, expect, it } from 'vitest';
import type { Challenge, FocusSession, Habit, HabitLog, JournalEntry, Task, XpEvent } from '../data/types';
import { computeBadges, perfectWeeks, streakDates, thresholdDates, type BadgeInput } from './badges';
import { challengeProgress, challengeXp, suggestedHabitTarget, type ChallengeData } from './challenges';
import { addDays, fromKey } from './dates';
import { logMap } from './habits';
import { emptyEntry } from './journal';

const TODAY = '2026-12-10'; // un jeudi

const task = (p: Partial<Task>): Task => ({
  id: Math.random().toString(36),
  kind: 'task',
  title: 't',
  duration: 30,
  priority: 0,
  subtasks: [],
  status: 'todo',
  doneDates: [],
  skipDates: [],
  postponedCount: 0,
  createdAt: 1,
  updatedAt: 1,
  ...p,
});
const habit = (p: Partial<Habit>): Habit => ({
  id: Math.random().toString(36),
  name: 'h',
  color: '#000',
  type: 'check',
  target: 1,
  schedule: { kind: 'daily' },
  startDate: '2026-11-01',
  archived: false,
  order: 0,
  createdAt: 1,
  updatedAt: 1,
  ...p,
});
const log = (h: Habit, date: string, value = 1): HabitLog => ({ id: `${h.id}:${date}`, habitId: h.id, date, value, updatedAt: 1 });
const session = (p: Partial<FocusSession>): FocusSession => ({ id: Math.random().toString(36), date: TODAY, start: 0, end: 0, plannedMin: 25, minutes: 25, completed: true, ...p });
const at = (day: string, hour: number) => fromKey(day).getTime() + (hour - 12) * 3_600_000; // fromKey = midi

const input = (p: Partial<BadgeInput>): BadgeInput => ({
  tasks: [],
  habits: [],
  logs: [],
  xp: [],
  goals: [],
  journal: [],
  reviews: [],
  focus: [],
  projects: [],
  notes: [],
  restDates: new Set(),
  today: TODAY,
  ...p,
});

describe('seuils', () => {
  it('donne la date où le cumul franchit chaque seuil', () => {
    const ev = [
      { date: '2026-12-03', amount: 30 },
      { date: '2026-12-01', amount: 40 },
      { date: '2026-12-05', amount: 50 },
    ];
    expect(thresholdDates(ev, [60, 100, 500])).toEqual(['2026-12-03', '2026-12-05', undefined]);
  });
});

describe('badges', () => {
  it('compte les tâches terminées (simples et récurrentes) avec la bonne date', () => {
    const tasks = [
      ...Array.from({ length: 9 }, (_, i) => task({ status: 'done', doneAt: at(addDays('2026-12-01', i % 3), 10) })),
      task({ repeat: { freq: 'daily', interval: 1 }, date: '2026-12-01', doneDates: ['2026-12-08'] }),
    ];
    const r = computeBadges(input({ tasks }));
    const t = r.tracks.find((x) => x.track.id === 'tasks')!;
    expect(t.value).toBe(10);
    expect(t.reached.map((x) => [x.tier, x.date])).toEqual([
      [1, '2026-12-01'],
      [10, '2026-12-08'],
    ]);
    expect(t.next).toBe(50);
    expect(r.earned[0].id).toBe('tasks:10');
  });

  it('décocher retire le badge (calculé, jamais figé)', () => {
    const done = computeBadges(input({ tasks: [task({ status: 'done', doneAt: at(TODAY, 9) })] }));
    expect(done.earned.map((e) => e.id)).toContain('tasks:1');
    const undone = computeBadges(input({ tasks: [task({ status: 'todo' })] }));
    expect(undone.earned.map((e) => e.id)).not.toContain('tasks:1');
  });

  it('séries : les jours non prévus et de repos ne cassent rien, les habitudes archivées comptent', () => {
    // lundi, mercredi, vendredi seulement
    const h = habit({ schedule: { kind: 'days', days: [0, 2, 4] }, startDate: '2026-11-30', archived: true });
    const days = ['2026-11-30', '2026-12-02', '2026-12-04', '2026-12-09']; // lundi 7 = repos
    const logs = new Map([[h.id, logMap(days.map((d) => log(h, d)))]]);
    const r = streakDates([h], logs, TODAY, new Set(['2026-12-07']), [3, 4]);
    expect(r.best).toBe(4);
    expect(r.dates).toEqual(['2026-12-04', '2026-12-09']);
  });

  it('une habitude non atteinte (objectif chiffré) ne compte pas', () => {
    const h = habit({ type: 'count', target: 8 });
    const r = computeBadges(input({ habits: [h], logs: Array.from({ length: 10 }, (_, i) => log(h, addDays('2026-11-20', i), i < 9 ? 8 : 3)) }));
    expect(r.tracks.find((x) => x.track.id === 'habits')!.value).toBe(9);
  });

  it('semaine parfaite : semaine complète seulement, avec au moins 3 réussites attendues', () => {
    const h = habit({ startDate: '2026-11-30' });
    const week = Array.from({ length: 7 }, (_, i) => log(h, addDays('2026-11-30', i)));
    const logs = new Map([[h.id, logMap(week)]]);
    expect(perfectWeeks([h], logs, TODAY, new Set())).toEqual(['2026-12-06']);
    // un jour manqué : pas parfaite ; mais un jour de repos ne compte pas comme manqué
    const missing = new Map([[h.id, logMap(week.filter((l) => l.date !== '2026-12-03'))]]);
    expect(perfectWeeks([h], missing, TODAY, new Set())).toEqual([]);
    expect(perfectWeeks([h], missing, TODAY, new Set(['2026-12-03']))).toEqual(['2026-12-06']);
    // la semaine en cours n'est jamais évaluée
    expect(perfectWeeks([h], logs, '2026-12-06', new Set())).toEqual([]);
  });

  it('concentration, jardin et grande séance', () => {
    const focus = [
      session({ date: '2026-12-01', minutes: 25 }),
      session({ date: '2026-12-02', minutes: 40, mode: 'chrono', plant: 'fir' }),
      session({ date: '2026-12-03', minutes: 130, mode: 'chrono', withered: true, completed: false }),
      session({ date: '2026-12-04', minutes: 125, mode: 'chrono' }),
    ];
    const r = computeBadges(input({ focus }));
    const f = r.tracks.find((x) => x.track.id === 'focus')!;
    expect(f.value).toBe(320);
    expect(f.reached.map((x) => x.date)).toEqual(['2026-12-02', '2026-12-04']); // 1 h et 5 h
    expect(r.tracks.find((x) => x.track.id === 'garden')!.value).toBe(3); // la plante fanée ne compte pas
    expect(r.specials.find((s) => s.special.id === 'long-focus')!.date).toBe('2026-12-04');
    expect(r.specials.find((s) => s.special.id === 'full-garden')!.value).toBe(2);
  });

  it('retour après une pause et touche-à-tout', () => {
    const h = habit({});
    const journal: JournalEntry[] = [{ ...emptyEntry('2026-12-09'), summary: 'Bonne journée' }];
    const r = computeBadges(
      input({
        habits: [h],
        logs: [log(h, '2026-11-20'), log(h, '2026-12-09')],
        tasks: [task({ status: 'done', doneAt: at('2026-12-09', 7) })],
        focus: [session({ date: '2026-12-09' })],
        journal,
      }),
    );
    expect(r.specials.find((s) => s.special.id === 'comeback')!.date).toBe('2026-12-09');
    expect(r.specials.find((s) => s.special.id === 'all-rounder')!.date).toBe('2026-12-09');
    expect(r.specials.find((s) => s.special.id === 'early')!.value).toBe(1);
  });

  it('niveau : date du passage de seuil', () => {
    const xp: XpEvent[] = [
      { key: 'a', date: '2026-12-01', amount: 900, label: '', createdAt: 1 },
      { key: 'b', date: '2026-12-02', amount: 200, label: '', createdAt: 1 },
    ];
    const r = computeBadges(input({ xp }));
    const l = r.tracks.find((x) => x.track.id === 'level')!;
    expect(l.value).toBe(5); // niveau 5 = 1000 XP
    expect(l.reached).toEqual([{ tier: 5, index: 0, date: '2026-12-02' }]);
  });
});

describe('défis', () => {
  const base = (p: Partial<Challenge>): Challenge => ({ id: 'c', title: 'x', kind: 'manual', target: 5, start: '2026-12-07', end: '2026-12-13', checks: [], color: '#000', abandoned: false, createdAt: 1, updatedAt: 1, ...p });
  const data = (p: Partial<ChallengeData>): ChallengeData => ({ tasks: [], habits: [], logs: [], journal: [], focus: [], restDates: new Set(), today: TODAY, ...p });

  it('défi libre : jours cochés dans la période seulement', () => {
    const c = base({ checks: ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-10'] });
    const p = challengeProgress(c, data({}));
    expect(p.value).toBe(3);
    expect(p.state).toBe('active');
    expect(p.daysLeft).toBe(4);
    expect(p.stillPossible).toBe(true); // 3 + 3 jours restants (aujourd'hui déjà coché) ≥ 5
  });

  it('réussi à la date où la cible est atteinte', () => {
    const c = base({ checks: ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'], target: 3 });
    const p = challengeProgress(c, data({}));
    expect(p.state).toBe('success');
    expect(p.reachedOn).toBe('2026-12-09');
  });

  it('plus atteignable / manqué / à venir', () => {
    expect(challengeProgress(base({ target: 7 }), data({})).stillPossible).toBe(false);
    expect(challengeProgress(base({ end: '2026-12-09' }), data({})).state).toBe('missed');
    expect(challengeProgress(base({ start: '2026-12-11', end: '2026-12-17' }), data({})).state).toBe('upcoming');
  });

  it('tâches d’une catégorie et minutes de concentration', () => {
    const tasks = [task({ status: 'done', doneAt: at('2026-12-08', 10), categoryId: 'a' }), task({ status: 'done', doneAt: at('2026-12-08', 11), categoryId: 'b' })];
    expect(challengeProgress(base({ kind: 'tasks', categoryId: 'a', target: 2 }), data({ tasks })).value).toBe(1);
    expect(challengeProgress(base({ kind: 'tasks', target: 2 }), data({ tasks })).state).toBe('success');
    const focus = [session({ date: '2026-12-06', minutes: 50 }), session({ date: '2026-12-08', minutes: 50 })];
    expect(challengeProgress(base({ kind: 'focus', target: 60 }), data({ focus })).value).toBe(50);
  });

  it('journées parfaites : un jour sans habitude prévue ne compte pas', () => {
    const h = habit({ schedule: { kind: 'days', days: [0, 1] } }); // lundi, mardi
    const p = challengeProgress(base({ kind: 'perfect', target: 2 }), data({ habits: [h], logs: [log(h, '2026-12-07'), log(h, '2026-12-08')] }));
    expect(p.value).toBe(2);
  });

  it('objectif proposé = jours prévus de l’habitude ; XP selon la durée', () => {
    const h = habit({ schedule: { kind: 'days', days: [0, 2, 4] } });
    expect(suggestedHabitTarget(h, '2026-12-07', '2026-12-13', new Set())).toBe(3);
    expect(suggestedHabitTarget(habit({ schedule: { kind: 'weekly', times: 3 } }), '2026-12-07', '2027-01-03', new Set())).toBe(12);
    expect(challengeXp({ start: '2026-12-07', end: '2026-12-13' })).toBe(35);
    expect(challengeXp({ start: '2026-12-01', end: '2026-12-30' })).toBe(100);
  });
});
