import { describe, expect, it } from 'vitest';
import type { Habit, HabitLog, Task } from '../data/types';
import { addDays, addMonths, startOfWeek, toKey, weekday, fromKey } from './dates';
import { bestStreak, completionRate, currentStreak, isRelevantToday, logMap } from './habits';
import { freeSlots } from './slots';
import { occursOn, overdueTasks } from './tasks';
import { capped, levelFromXp, xpForLevel } from './xp';

const NO_REST = new Set<string>();

function habit(p: Partial<Habit>): Habit {
  return {
    id: 'h', name: 'H', color: '#000', type: 'check', target: 1, schedule: { kind: 'daily' },
    startDate: '2026-11-01', archived: false, order: 0, createdAt: 0, updatedAt: 0, ...p,
  };
}
const logs = (dates: string[], value = 1): HabitLog[] =>
  dates.map((date) => ({ id: date, habitId: 'h', date, value, updatedAt: 0 }));

function task(p: Partial<Task>): Task {
  return {
    id: 't', kind: 'task', title: 'T', duration: 30, priority: 0, subtasks: [], status: 'todo',
    doneDates: [], skipDates: [], postponedCount: 0, createdAt: 0, updatedAt: 0, ...p,
  };
}

describe('dates', () => {
  it('lundi = 0', () => {
    expect(weekday('2026-12-07')).toBe(0); // lundi
    expect(weekday('2026-12-13')).toBe(6); // dimanche
    expect(startOfWeek('2026-12-13')).toBe('2026-12-07');
  });
  it('traverse les mois et le changement d’heure', () => {
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(toKey(fromKey('2026-10-25'))).toBe('2026-10-25');
  });
  it('ajoute des mois en restant dans le mois', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
  });
});

describe('récurrences', () => {
  it('hebdomadaire sur jours choisis', () => {
    const t = task({ date: '2026-12-07', repeat: { freq: 'weekly', interval: 1, byDay: [0, 2] } });
    expect(occursOn(t, '2026-12-07')).toBe(true);
    expect(occursOn(t, '2026-12-09')).toBe(true);
    expect(occursOn(t, '2026-12-08')).toBe(false);
    expect(occursOn(t, '2026-12-14')).toBe(true);
    expect(occursOn(t, '2026-12-06')).toBe(false); // avant le début
  });
  it('toutes les 2 semaines', () => {
    const t = task({ date: '2026-12-09', repeat: { freq: 'weekly', interval: 2, byDay: [2] } });
    expect(occursOn(t, '2026-12-09')).toBe(true);
    expect(occursOn(t, '2026-12-16')).toBe(false);
    expect(occursOn(t, '2026-12-23')).toBe(true);
  });
  it('mensuelle le 31 → dernier jour des mois courts', () => {
    const t = task({ date: '2026-01-31', repeat: { freq: 'monthly', interval: 1 } });
    expect(occursOn(t, '2026-02-28')).toBe(true);
    expect(occursOn(t, '2026-03-31')).toBe(true);
    expect(occursOn(t, '2026-03-30')).toBe(false);
  });
  it('date de fin', () => {
    const t = task({ date: '2026-12-01', repeat: { freq: 'daily', interval: 1, until: '2026-12-03' } });
    expect(occursOn(t, '2026-12-03')).toBe(true);
    expect(occursOn(t, '2026-12-04')).toBe(false);
  });
  it('tâches en retard', () => {
    const ts = [task({ id: 'a', date: '2026-12-01' }), task({ id: 'b', date: '2026-12-11' }), task({ id: 'c', date: '2026-12-01', status: 'done' })];
    expect(overdueTasks(ts, '2026-12-11').map((t) => t.id)).toEqual(['a']);
  });
});

describe('habitudes : équité', () => {
  const today = '2026-12-11'; // vendredi

  it('aujourd’hui non fait ne casse pas la série', () => {
    const h = habit({});
    const m = logMap(logs(['2026-12-08', '2026-12-09', '2026-12-10']));
    expect(currentStreak(h, m, today, NO_REST)).toBe(3);
  });

  it('un jour non programmé n’est jamais un échec', () => {
    // lundi, mercredi, vendredi
    const h = habit({ schedule: { kind: 'days', days: [0, 2, 4] } });
    const m = logMap(logs(['2026-12-07', '2026-12-09', '2026-12-11']));
    expect(currentStreak(h, m, today, NO_REST)).toBe(3);
    const r = completionRate(h, m, today, 7, NO_REST);
    expect(r.expected).toBe(3);
    expect(r.rate).toBe(1);
  });

  it('les jours de repos ne cassent pas la série et ne comptent pas', () => {
    const h = habit({});
    const m = logMap(logs(['2026-12-08', '2026-12-10']));
    const rest = new Set(['2026-12-09']);
    expect(currentStreak(h, m, today, rest)).toBe(2);
    expect(completionRate(h, m, today, 4, rest)).toMatchObject({ done: 2, expected: 2 });
  });

  it('un vrai oubli casse la série', () => {
    const h = habit({});
    const m = logMap(logs(['2026-12-08', '2026-12-10']));
    expect(currentStreak(h, m, today, NO_REST)).toBe(1);
    expect(bestStreak(h, m, today, NO_REST)).toBe(1);
  });

  it('objectif chiffré : réussi seulement si la cible est atteinte', () => {
    const h = habit({ type: 'count', target: 2000, unit: 'ml' });
    const m = logMap([...logs(['2026-12-10'], 2000), ...logs(['2026-12-09'], 1500)]);
    expect(currentStreak(h, m, today, NO_REST)).toBe(1);
  });

  it('3 fois par semaine : évalué à la semaine, semaine en cours jamais pénalisée', () => {
    const h = habit({ schedule: { kind: 'weekly', times: 3 } });
    // semaine du 30/11 : 3 fois ; semaine en cours : 1 fois
    const m = logMap(logs(['2026-11-30', '2026-12-02', '2026-12-04', '2026-12-08']));
    expect(currentStreak(h, m, today, NO_REST)).toBe(1);
    const r = completionRate(h, m, today, 14, NO_REST);
    expect(r).toMatchObject({ done: 4, expected: 4, rate: 1 });
    expect(isRelevantToday(h, m, today, NO_REST)).toBe(true);
  });

  it('hebdomadaire atteinte : disparaît de « à faire »', () => {
    const h = habit({ schedule: { kind: 'weekly', times: 2 } });
    const m = logMap(logs(['2026-12-08', '2026-12-09']));
    expect(isRelevantToday(h, m, today, NO_REST)).toBe(false);
  });

  it('avant la date de début : aucune attente', () => {
    const h = habit({ startDate: '2026-12-11' });
    expect(completionRate(h, new Map(), today, 30, NO_REST).rate).toBeNull();
  });
});

describe('créneaux libres', () => {
  it('trouve les trous entre les événements', () => {
    const busy = [{ start: 9 * 60, end: 10 * 60 }, { start: 12 * 60, end: 14 * 60 }];
    const s = freeSlots(busy, '08:00', '18:00', 30);
    expect(s.map((x) => `${x.start}-${x.end}`)).toEqual(['08:00-09:00', '10:00-12:00', '14:00-18:00']);
  });
  it('ignore le passé et les créneaux trop courts', () => {
    const busy = [{ start: 10 * 60 + 50, end: 12 * 60 }];
    // 10:05 arrondi à 10:15 → 35 min avant 10:50 : trop court ; 12:00-13:00 : OK
    const s = freeSlots(busy, '08:00', '13:00', 60, 10 * 60 + 5);
    expect(s.map((x) => x.start)).toEqual(['12:00']);
  });
});

describe('XP et niveaux', () => {
  it('courbe de niveaux', () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(100);
    expect(levelFromXp(0).level).toBe(1);
    expect(levelFromXp(99).level).toBe(1);
    expect(levelFromXp(100).level).toBe(2);
    expect(levelFromXp(350)).toMatchObject({ level: 3, current: 50, needed: 300 });
  });
  it('plafond quotidien', () => {
    expect(capped(20, 240)).toBe(10);
    expect(capped(20, 260)).toBe(0);
  });
});
