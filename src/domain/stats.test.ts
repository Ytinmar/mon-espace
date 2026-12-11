import { describe, expect, it } from 'vitest';
import type { Habit, HabitLog, Task } from '../data/types';
import { fromKey } from './dates';
import { rangeRate, logMap } from './habits';
import { activityByDay, completions, logsByHabit, momentOf, niceMax, periodDef, summarize, weekdayAverages, type StatsInput } from './stats';

const NO_REST = new Set<string>();
const TODAY = '2026-12-10'; // jeudi

function habit(p: Partial<Habit>): Habit {
  return {
    id: 'h', name: 'H', color: '#000', type: 'check', target: 1, schedule: { kind: 'daily' },
    startDate: '2026-11-01', archived: false, order: 0, createdAt: 0, updatedAt: 0, ...p,
  };
}
const logs = (dates: string[], habitId = 'h', value = 1): HabitLog[] =>
  dates.map((date) => ({ id: habitId + date, habitId, date, value, updatedAt: 0 }));
function task(p: Partial<Task>): Task {
  return {
    id: 't', kind: 'task', title: 'T', duration: 30, priority: 0, subtasks: [], status: 'todo',
    doneDates: [], skipDates: [], postponedCount: 0, createdAt: 0, updatedAt: 0, ...p,
  };
}
const at = (day: string, hour: number) => {
  const d = fromKey(day);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
};

describe('périodes', () => {
  it('semaine : 7 jours glissants, période précédente de même durée', () => {
    const p = periodDef('week', TODAY);
    expect(p.from).toBe('2026-12-04');
    expect(p.buckets).toHaveLength(7);
    expect(p.prevTo).toBe('2026-12-03');
    expect(p.prevFrom).toBe('2026-11-27');
  });
  it('trimestre : 13 semaines du lundi, la dernière coupée à aujourd’hui', () => {
    const p = periodDef('quarter', TODAY);
    expect(p.buckets).toHaveLength(13);
    expect(p.buckets[12]).toMatchObject({ from: '2026-12-07', to: TODAY });
  });
  it('année : 12 mois calendaires', () => {
    const p = periodDef('year', TODAY);
    expect(p.from).toBe('2026-01-01');
    expect(p.buckets).toHaveLength(12);
    expect(p.prevFrom).toBe('2025-01-01');
  });
});

describe('taux sur une période passée', () => {
  it('habitude quotidienne : jours prévus uniquement', () => {
    const h = habit({});
    const l = logMap(logs(['2026-11-02', '2026-11-03']));
    expect(rangeRate(h, l, '2026-11-02', '2026-11-05', TODAY, NO_REST)).toMatchObject({ done: 2, expected: 4 });
  });
  it('hebdomadaire : seules les semaines complètes de la période comptent', () => {
    const h = habit({ schedule: { kind: 'weekly', times: 2 } });
    const l = logMap(logs(['2026-11-03', '2026-11-05', '2026-11-11']));
    // du mer. 4 nov au dim. 15 nov : seule la semaine du 9 est complète (1/2)
    expect(rangeRate(h, l, '2026-11-04', '2026-11-15', TODAY, NO_REST)).toMatchObject({ done: 1, expected: 2 });
  });
});

describe('résumé', () => {
  const tasks = [
    task({ id: 'a', date: '2026-12-08', status: 'done', doneAt: at('2026-12-08', 9) }),
    task({ id: 'b', date: '2026-12-09' }), // prévue, pas faite
    task({ id: 'c', date: TODAY }), // aujourd'hui pas faite : ne compte pas
    task({ id: 'd', date: '2026-12-09', status: 'abandoned' }),
    task({ id: 'e', date: '2026-12-07', repeat: { freq: 'daily', interval: 1 }, doneDates: ['2026-12-07', TODAY] }),
    task({ id: 'f', status: 'done', doneAt: at('2026-12-09', 20) }), // sans date (« à planifier »)
    task({ id: 'g', kind: 'event', date: '2026-12-08', duration: 90 }),
  ];
  const habits = [habit({})];
  const hl = logs(['2026-12-08', '2026-12-09']);
  const input: StatsInput = { tasks, habits, logs: hl, xp: [{ key: 'x', date: '2026-12-08', amount: 15, label: '', createdAt: 0 }], goals: [], restDates: NO_REST, today: TODAY };
  const comps = completions(tasks);
  const act = activityByDay(comps, habits, hl);

  it('compte les tâches terminées, y compris récurrentes et sans date', () => {
    expect(comps.map((c) => c.task.id).sort()).toEqual(['a', 'e', 'e', 'f']);
    const s = summarize(input, '2026-12-07', TODAY, act, logsByHabit(hl));
    expect(s.tasksDone).toBe(4);
    expect(s.habitsDone).toBe(2);
    expect(s.xp).toBe(15);
    expect(s.activeDays).toBe(4); // 7 (récurrente), 8, 9, 10
  });
  it('taux de réalisation : abandonnées à part, aujourd’hui seulement si fait', () => {
    const s = summarize(input, '2026-12-07', TODAY, act, logsByHabit(hl));
    // prévues : a(fait), b(non), e×4 jours (7 fait, 8 non, 9 non, 10 fait) ; c ignorée ; d abandonnée
    expect(s.abandoned).toBe(1);
    expect(s.planned).toBe(6);
    expect(s.plannedDone).toBe(3);
  });
  it('habitudes : aujourd’hui non fait ne pénalise pas', () => {
    const s = summarize(input, '2026-12-07', TODAY, act, logsByHabit(hl));
    expect(s.habitRate).toBeCloseTo(2 / 3);
  });
  it('moyennes par jour de la semaine', () => {
    const w = weekdayAverages(act, '2026-12-07', TODAY);
    expect(w.total[0]).toBe(1); // lundi : récurrente
    expect(w.total[1]).toBe(2); // mardi : a + habitude
  });
});

describe('divers', () => {
  it('moments de la journée', () => {
    expect(momentOf(at(TODAY, 9))).toBe(0);
    expect(momentOf(at(TODAY, 14))).toBe(1);
    expect(momentOf(at(TODAY, 21))).toBe(2);
    expect(momentOf(at(TODAY, 2))).toBe(3);
  });
  it('graduation de l’axe : nombres pairs, au-dessus du maximum', () => {
    expect(niceMax(3)).toBe(4);
    expect(niceMax(7)).toBe(8);
    expect(niceMax(13)).toBe(20);
    expect(niceMax(45)).toBe(60);
  });
});
