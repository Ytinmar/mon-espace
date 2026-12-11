import type { DayKey, Goal, Habit, HabitLog, Task, XpEvent } from '../data/types';
import { addDays, addMonths, diffDays, formatDayMonth, fromKey, range, startOfMonth, startOfWeek, toKey, weekday, WEEKDAYS } from './dates';
import { currentStreak, bestStreak, isDone, logMap, rangeRate, type LogMap } from './habits';
import { occurrencesOn } from './tasks';

// Toutes les statistiques sont calculées à partir des données réellement saisies.
// Rien n'est estimé ni inventé : quand il n'y a pas assez de données, on le dit.

export type StatsPeriod = 'week' | 'month' | 'quarter' | 'year';

export interface Bucket {
  from: DayKey;
  to: DayKey;
  label: string; // étiquette courte sous la barre
  title: string; // libellé complet (infobulle)
}

export interface PeriodDef {
  from: DayKey;
  to: DayKey;
  prevFrom: DayKey;
  prevTo: DayKey;
  days: number;
  buckets: Bucket[];
}

const MONTHS_ABBR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const WD_ABBR = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];

export function periodDef(period: StatsPeriod, today: DayKey): PeriodDef {
  const to = today;
  let from: DayKey;
  const buckets: Bucket[] = [];
  if (period === 'week' || period === 'month') {
    from = addDays(today, period === 'week' ? -6 : -29);
    for (const d of range(from, to)) {
      const wd = weekday(d);
      buckets.push({
        from: d,
        to: d,
        label: period === 'week' ? WD_ABBR[wd] : String(fromKey(d).getDate()),
        title: `${WD_ABBR[wd]} ${formatDayMonth(d)}`,
      });
    }
  } else if (period === 'quarter') {
    from = addDays(startOfWeek(today), -12 * 7);
    for (let w = from; w <= to; w = addDays(w, 7)) {
      const end = addDays(w, 6) > to ? to : addDays(w, 6);
      buckets.push({ from: w, to: end, label: formatDayMonth(w).replace(/\.$/, ''), title: `Semaine du ${formatDayMonth(w)}` });
    }
  } else {
    from = startOfMonth(addMonths(today, -11));
    for (let m = from; m <= to; m = addMonths(m, 1)) {
      const next = addDays(addMonths(m, 1), -1);
      const d = fromKey(m);
      buckets.push({ from: m, to: next > to ? to : next, label: MONTHS_ABBR[d.getMonth()], title: `${cap(MONTHS[d.getMonth()])} ${d.getFullYear()}` });
    }
  }
  const days = diffDays(from, to) + 1;
  const prevTo = addDays(from, -1);
  const prevFrom = period === 'year' ? addMonths(from, -12) : addDays(from, -days);
  return { from, to, prevFrom, prevTo, days, buckets };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Une tâche terminée, datée du jour où elle compte. */
export interface Completion {
  day: DayKey;
  task: Task;
  at?: number; // heure exacte (tâches non récurrentes seulement)
}

/** Toutes les tâches terminées : tâches simples (date de la coche) et occurrences de tâches récurrentes. */
export function completions(tasks: Task[]): Completion[] {
  const out: Completion[] = [];
  for (const t of tasks) {
    if (t.kind !== 'task') continue;
    if (t.repeat) for (const d of t.doneDates) out.push({ day: d, task: t });
    else if (t.status === 'done' && t.doneAt) out.push({ day: toKey(new Date(t.doneAt)), task: t, at: t.doneAt });
  }
  return out;
}

export interface DayActivity {
  tasks: number;
  habits: number;
}

/** Activité réelle par jour : tâches terminées et habitudes réussies. */
export function activityByDay(comps: Completion[], habits: Habit[], logs: HabitLog[]): Map<DayKey, DayActivity> {
  const map = new Map<DayKey, DayActivity>();
  const get = (d: DayKey) => {
    let a = map.get(d);
    if (!a) map.set(d, (a = { tasks: 0, habits: 0 }));
    return a;
  };
  for (const c of comps) get(c.day).tasks++;
  const byId = new Map(habits.map((h) => [h.id, h]));
  for (const l of logs) {
    const h = byId.get(l.habitId);
    if (h && isDone(h, l.value)) get(l.date).habits++;
  }
  return map;
}

export interface PeriodSummary {
  tasksDone: number;
  habitsDone: number;
  activeDays: number;
  days: number;
  habitRate: number | null;
  habitExpected: number;
  planned: number; // occurrences de tâches prévues (hors abandonnées)
  plannedDone: number;
  abandoned: number;
  xp: number;
  milestones: number;
  goalsAchieved: number;
}

export interface StatsInput {
  tasks: Task[];
  habits: Habit[]; // archivées comprises
  logs: HabitLog[];
  xp: XpEvent[];
  goals: Goal[];
  restDates: Set<DayKey>;
  today: DayKey;
}

export function logsByHabit(logs: HabitLog[]): Map<string, LogMap> {
  const groups = new Map<string, HabitLog[]>();
  for (const l of logs) {
    const g = groups.get(l.habitId);
    if (g) g.push(l);
    else groups.set(l.habitId, [l]);
  }
  return new Map([...groups].map(([id, ls]) => [id, logMap(ls)]));
}

export function summarize(input: StatsInput, from: DayKey, to: DayKey, activity: Map<DayKey, DayActivity>, logs: Map<string, LogMap>): PeriodSummary {
  const { today } = input;
  const inRange = (d: DayKey) => d >= from && d <= to;
  let tasksDone = 0;
  let habitsDone = 0;
  let activeDays = 0;
  for (const d of range(from, to)) {
    const a = activity.get(d);
    if (!a) continue;
    tasksDone += a.tasks;
    habitsDone += a.habits;
    if (a.tasks + a.habits > 0) activeDays++;
  }
  let hd = 0;
  let he = 0;
  for (const h of input.habits) {
    if (h.archived) continue;
    const r = rangeRate(h, logs.get(h.id) ?? new Map(), from, to, today, input.restDates);
    hd += r.done;
    he += r.expected;
  }
  // Tâches prévues un jour donné : faites / pas faites / abandonnées. Aujourd'hui ne compte que si c'est fait.
  let planned = 0;
  let plannedDone = 0;
  let abandoned = 0;
  for (const d of range(from, to)) {
    for (const o of occurrencesOn(input.tasks, d)) {
      if (o.task.kind !== 'task') continue;
      if (o.abandoned) {
        abandoned++;
        continue;
      }
      if (d === today && !o.done) continue;
      planned++;
      if (o.done) plannedDone++;
    }
  }
  const xp = input.xp.filter((e) => inRange(e.date)).reduce((s, e) => s + e.amount, 0);
  let milestones = 0;
  let goalsAchieved = 0;
  for (const g of input.goals) {
    for (const m of g.milestones) if (m.done && m.doneAt && inRange(toKey(new Date(m.doneAt)))) milestones++;
    if (g.status === 'achieved' && g.achievedAt && inRange(toKey(new Date(g.achievedAt)))) goalsAchieved++;
  }
  return {
    tasksDone,
    habitsDone,
    activeDays,
    days: diffDays(from, to) + 1,
    habitRate: he ? hd / he : null,
    habitExpected: he,
    planned,
    plannedDone,
    abandoned,
    xp,
    milestones,
    goalsAchieved,
  };
}

/** Moyenne d'activité (tâches + habitudes) par jour de la semaine, sur la période. */
export function weekdayAverages(activity: Map<DayKey, DayActivity>, from: DayKey, to: DayKey): { total: number[]; count: number[]; avg: number[] } {
  const total = [0, 0, 0, 0, 0, 0, 0];
  const count = [0, 0, 0, 0, 0, 0, 0];
  for (const d of range(from, to)) {
    const wd = weekday(d);
    count[wd]++;
    const a = activity.get(d);
    if (a) total[wd] += a.tasks + a.habits;
  }
  return { total, count, avg: total.map((t, i) => (count[i] ? t / count[i] : 0)) };
}

export const MOMENTS = ['Matin', 'Après-midi', 'Soirée', 'Nuit'] as const;
/** 5 h–12 h, 12 h–18 h, 18 h–23 h, 23 h–5 h. */
export function momentOf(ts: number): number {
  const h = new Date(ts).getHours();
  if (h >= 5 && h < 12) return 0;
  if (h >= 12 && h < 18) return 1;
  if (h >= 18 && h < 23) return 2;
  return 3;
}

export function momentCounts(comps: Completion[], from: DayKey, to: DayKey): number[] {
  const out = [0, 0, 0, 0];
  for (const c of comps) if (c.at && c.day >= from && c.day <= to) out[momentOf(c.at)]++;
  return out;
}

/** Temps planifié par catégorie : événements passés ou du jour + tâches terminées (durée prévue). */
export function timeByCategory(input: StatsInput, comps: Completion[], from: DayKey, to: DayKey): Map<string, number> {
  const m = new Map<string, number>();
  const add = (cat: string | undefined, min: number) => m.set(cat ?? '', (m.get(cat ?? '') ?? 0) + min);
  for (const d of range(from, to)) {
    for (const o of occurrencesOn(input.tasks, d)) if (o.task.kind === 'event' && !o.abandoned) add(o.task.categoryId, o.task.duration);
  }
  for (const c of comps) if (c.day >= from && c.day <= to) add(c.task.categoryId, c.task.duration);
  return m;
}

export interface HabitStat {
  habit: Habit;
  rate: number | null;
  done: number;
  expected: number;
  streak: number;
  best: number;
}

export function habitStats(input: StatsInput, logs: Map<string, LogMap>, from: DayKey, to: DayKey): HabitStat[] {
  return input.habits
    .filter((h) => !h.archived)
    .map((h) => {
      const l = logs.get(h.id) ?? new Map();
      const r = rangeRate(h, l, from, to, input.today, input.restDates);
      return {
        habit: h,
        rate: r.rate,
        done: r.done,
        expected: r.expected,
        streak: currentStreak(h, l, input.today, input.restDates),
        best: bestStreak(h, l, input.today, input.restDates),
      };
    })
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || b.expected - a.expected);
}

export interface Insight {
  tone: 'good' | 'info' | 'tip';
  text: string;
}

/** Quelques constats simples, seulement quand les données sont suffisantes pour être fiables. */
export function insights(p: {
  cur: PeriodSummary;
  prev: PeriodSummary;
  prevHasData: boolean;
  weekdays: ReturnType<typeof weekdayAverages>;
  moments: number[];
  habits: HabitStat[];
  tasks: Task[];
  period: StatsPeriod;
}): Insight[] {
  const out: Insight[] = [];
  const { cur, prev } = p;
  if (p.prevHasData && prev.tasksDone >= 3 && cur.tasksDone !== prev.tasksDone) {
    const diff = Math.round(((cur.tasksDone - prev.tasksDone) / prev.tasksDone) * 100);
    if (Math.abs(diff) >= 10) {
      out.push(
        diff > 0
          ? { tone: 'good', text: `${diff} % de tâches terminées en plus que sur la période précédente.` }
          : { tone: 'info', text: `${-diff} % de tâches terminées en moins que sur la période précédente.` },
      );
    }
  }
  if (p.period !== 'week') {
    const totalActivity = p.weekdays.total.reduce((a, b) => a + b, 0);
    if (totalActivity >= 10) {
      const best = p.weekdays.avg.indexOf(Math.max(...p.weekdays.avg));
      out.push({ tone: 'info', text: `Ton jour le plus actif : le ${WEEKDAYS[best].toLowerCase()} (${fmt1(p.weekdays.avg[best])} actions en moyenne).` });
    }
  }
  const momentTotal = p.moments.reduce((a, b) => a + b, 0);
  if (momentTotal >= 5) {
    const i = p.moments.indexOf(Math.max(...p.moments));
    const share = Math.round((p.moments[i] / momentTotal) * 100);
    if (share >= 40) {
      const when = ['le matin', "l'après-midi", 'en soirée', 'la nuit'][i];
      out.push({ tone: 'info', text: `Tu coches la plupart de tes tâches ${when} (${share} %).` });
    }
  }
  const reliable = p.habits.filter((h) => h.rate !== null && h.expected >= 5);
  const top = reliable[0];
  if (top && top.rate! >= 0.7) out.push({ tone: 'good', text: `Habitude la plus régulière : « ${top.habit.name} » (${pct(top.rate!)}).` });
  const low = reliable.length > 1 ? reliable[reliable.length - 1] : undefined;
  if (low && low.rate! < 0.5) {
    out.push({ tone: 'tip', text: `« ${low.habit.name} » est plus difficile à tenir (${pct(low.rate!)}). Un objectif plus petit ou moins de jours par semaine peut aider.` });
  }
  const postponed = p.tasks.filter((t) => t.kind === 'task' && t.status === 'todo' && !t.repeat && t.postponedCount >= 3).sort((a, b) => b.postponedCount - a.postponedCount)[0];
  if (postponed) {
    out.push({ tone: 'tip', text: `« ${postponed.title} » a été reportée ${postponed.postponedCount} fois. La découper en sous-tâches peut la rendre plus facile à commencer.` });
  }
  return out;
}

export const pct = (v: number) => `${Math.round(v * 100)} %`;
const fmt1 = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',');

/** Activité d'une plage de jours, regroupée par case du graphique. */
export function bucketValues(buckets: Bucket[], activity: Map<DayKey, DayActivity>): DayActivity[] {
  return buckets.map((b) => {
    const v = { tasks: 0, habits: 0 };
    for (const d of range(b.from, b.to)) {
      const a = activity.get(d);
      if (a) {
        v.tasks += a.tasks;
        v.habits += a.habits;
      }
    }
    return v;
  });
}

/** Graduation « ronde » de l'axe vertical. */
export function niceMax(v: number): number {
  if (v <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 4, 6, 8, 10]) if (m * pow >= v) return m * pow;
  return 10 * pow;
}
