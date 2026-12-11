import type { DayKey, Habit, HabitLog } from '../data/types';
import { addDays, range, startOfWeek, weekday } from './dates';

/**
 * Règles d'équité :
 * - un jour non programmé ou un jour de repos n'est JAMAIS compté comme un échec ;
 * - une habitude « N fois par semaine » s'évalue à la semaine ;
 * - la journée en cours n'est jamais comptée comme ratée (elle n'est pas finie) ;
 * - la semaine en cours n'est jamais comptée comme ratée.
 */

export type LogMap = Map<DayKey, number>; // date -> valeur

export function logMap(logs: HabitLog[]): LogMap {
  const m: LogMap = new Map();
  for (const l of logs) m.set(l.date, l.value);
  return m;
}

export function isDone(h: Habit, value: number | undefined): boolean {
  return (value ?? 0) >= Math.max(1, h.target);
}

/** L'habitude est-elle attendue ce jour précis ? (faux pour les habitudes hebdomadaires libres) */
export function isScheduled(h: Habit, day: DayKey, restDates: Set<DayKey>): boolean {
  if (h.archived || day < h.startDate || restDates.has(day)) return false;
  if (h.schedule.kind === 'daily') return true;
  if (h.schedule.kind === 'days') return h.schedule.days.includes(weekday(day));
  return false;
}

export function isWeekly(h: Habit): h is Habit & { schedule: { kind: 'weekly'; times: number } } {
  return h.schedule.kind === 'weekly';
}

/** Nombre de jours réussis dans la semaine contenant `day`. */
export function weekCount(h: Habit, logs: LogMap, day: DayKey): number {
  const start = startOfWeek(day);
  let n = 0;
  for (let i = 0; i < 7; i++) if (isDone(h, logs.get(addDays(start, i)))) n++;
  return n;
}

/** L'habitude doit-elle apparaître dans « à faire » aujourd'hui ? */
export function isRelevantToday(h: Habit, logs: LogMap, day: DayKey, restDates: Set<DayKey>): boolean {
  if (h.archived || day < h.startDate) return false;
  if (isWeekly(h)) {
    if (restDates.has(day)) return false;
    // reste visible si l'objectif de la semaine n'est pas atteint, ou si on l'a fait aujourd'hui
    return weekCount(h, logs, day) < h.schedule.times || isDone(h, logs.get(day));
  }
  return isScheduled(h, day, restDates);
}

/** Série en cours (en jours pour les habitudes datées, en semaines pour les hebdomadaires). */
export function currentStreak(h: Habit, logs: LogMap, today: DayKey, restDates: Set<DayKey>): number {
  return streakEndingAt(h, logs, today, restDates, true);
}

function streakEndingAt(h: Habit, logs: LogMap, today: DayKey, restDates: Set<DayKey>, lenientToday: boolean): number {
  if (isWeekly(h)) {
    const target = h.schedule.times;
    let week = startOfWeek(today);
    let streak = 0;
    // semaine en cours : compte si atteinte, sinon ne casse rien
    if (weekCount(h, logs, week) >= target) streak++;
    else if (!lenientToday) return 0;
    week = addDays(week, -7);
    while (week >= startOfWeek(h.startDate)) {
      if (weekCount(h, logs, week) >= target) streak++;
      else if (!isRestWeek(week, restDates)) break;
      week = addDays(week, -7);
    }
    return streak;
  }
  let streak = 0;
  let day = today;
  // aujourd'hui non fait : on commence la recherche à hier, sans casser la série
  if (lenientToday && !isDone(h, logs.get(day))) day = addDays(day, -1);
  for (let guard = 0; day >= h.startDate && guard < 3660; guard++) {
    if (isScheduled(h, day, restDates)) {
      if (isDone(h, logs.get(day))) streak++;
      else break;
    }
    day = addDays(day, -1);
  }
  return streak;
}

function isRestWeek(weekStart: DayKey, restDates: Set<DayKey>): boolean {
  let rest = 0;
  for (let i = 0; i < 7; i++) if (restDates.has(addDays(weekStart, i))) rest++;
  return rest >= 4; // une semaine majoritairement en repos ne casse pas la série
}

/** Meilleure série jamais atteinte. */
export function bestStreak(h: Habit, logs: LogMap, today: DayKey, restDates: Set<DayKey>): number {
  if (isWeekly(h)) {
    let best = 0;
    let cur = 0;
    for (let w = startOfWeek(h.startDate); w <= startOfWeek(today); w = addDays(w, 7)) {
      if (weekCount(h, logs, w) >= h.schedule.times) best = Math.max(best, ++cur);
      else if (w !== startOfWeek(today) && !isRestWeek(w, restDates)) cur = 0;
    }
    return best;
  }
  let best = 0;
  let cur = 0;
  for (const day of range(h.startDate, today)) {
    if (!isScheduled(h, day, restDates)) continue;
    if (isDone(h, logs.get(day))) best = Math.max(best, ++cur);
    else if (day !== today) cur = 0;
  }
  return best;
}

export interface Rate {
  done: number;
  expected: number;
  rate: number | null; // null = pas encore de données pour cette période
}

/** Taux de réussite sur les `days` derniers jours (aujourd'hui inclus seulement s'il est réussi). */
export function completionRate(
  h: Habit,
  logs: LogMap,
  today: DayKey,
  days: number,
  restDates: Set<DayKey>,
): Rate {
  return rangeRate(h, logs, addDays(today, -(days - 1)), today, today, restDates);
}

/**
 * Taux de réussite entre `from` et `to` inclus (to ≤ today), avec les mêmes règles d'équité :
 * - habitudes datées : jours prévus uniquement ; aujourd'hui ne compte que s'il est réussi ;
 * - habitudes hebdomadaires : semaines entièrement comprises dans la période, plus la semaine
 *   en cours si la période la contient (on n'y compte que ce qui est déjà fait).
 */
export function rangeRate(h: Habit, logs: LogMap, from0: DayKey, to: DayKey, today: DayKey, restDates: Set<DayKey>): Rate {
  const from = from0 < h.startDate ? h.startDate : from0;
  if (from > to) return { done: 0, expected: 0, rate: null };
  let done = 0;
  let expected = 0;
  if (isWeekly(h)) {
    const target = h.schedule.times;
    const current = startOfWeek(today);
    const firstWeek = startOfWeek(from) === from ? from : addDays(startOfWeek(from), 7);
    for (let w = firstWeek; w < current && addDays(w, 6) <= to; w = addDays(w, 7)) {
      if (isRestWeek(w, restDates)) continue;
      done += Math.min(target, weekCount(h, logs, w));
      expected += target;
    }
    if (to >= current) {
      const n = Math.min(target, weekCount(h, logs, current));
      done += n;
      expected += n;
    }
  } else {
    for (const day of range(from, to)) {
      if (!isScheduled(h, day, restDates)) continue;
      const ok = isDone(h, logs.get(day));
      if (day === today && !ok) continue;
      expected++;
      if (ok) done++;
    }
  }
  return { done, expected, rate: expected ? done / expected : null };
}

export function frequencyLabel(h: Habit): string {
  const s = h.schedule;
  if (s.kind === 'daily') return 'Tous les jours';
  if (s.kind === 'weekly') return `${s.times} fois par semaine`;
  const names = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
  if (s.days.length === 5 && [0, 1, 2, 3, 4].every((d) => s.days.includes(d))) return 'En semaine';
  if (s.days.length === 2 && s.days.includes(5) && s.days.includes(6)) return 'Le week-end';
  return s.days.slice().sort().map((d) => names[d]).join(', ');
}

export function goalLabel(h: Habit): string {
  return h.type === 'count' ? `${h.target}${h.unit ? ' ' + h.unit : ''}` : '';
}
