import type { Challenge, ChallengeKind, DayKey, FocusSession, Habit, HabitLog, JournalEntry, Task } from '../data/types';
import { diffDays, formatDayMonth, range } from './dates';
import { isDone, isScheduled, isWeekly, logMap, type LogMap } from './habits';
import { entryHasWriting } from './journal';
import { thresholdDates } from './badges';
import { completions } from './stats';

export interface ChallengeData {
  tasks: Task[];
  habits: Habit[];
  logs: HabitLog[];
  journal: JournalEntry[];
  focus: FocusSession[];
  restDates: Set<DayKey>;
  today: DayKey;
}

export const KIND_INFO: Record<ChallengeKind, { name: string; text: string; unit: (n: number) => string; perDay: boolean }> = {
  tasks: { name: 'Tâches', text: 'Terminer un nombre de tâches', unit: (n) => (n > 1 ? 'tâches' : 'tâche'), perDay: false },
  focus: { name: 'Concentration', text: 'Cumuler du temps de concentration', unit: () => 'min', perDay: false },
  habit: { name: 'Habitude', text: 'Réussir une habitude un nombre de jours', unit: (n) => (n > 1 ? 'jours' : 'jour'), perDay: true },
  perfect: { name: 'Journées parfaites', text: 'Des jours où toutes les habitudes prévues sont réussies', unit: (n) => (n > 1 ? 'journées' : 'journée'), perDay: true },
  journal: { name: 'Journal', text: 'Écrire dans le journal un nombre de jours', unit: (n) => (n > 1 ? 'jours' : 'jour'), perDay: true },
  manual: { name: 'Défi libre', text: 'Ce que tu veux, coché à la main chaque jour', unit: (n) => (n > 1 ? 'jours' : 'jour'), perDay: true },
};

export interface ChallengeTemplate {
  kind: ChallengeKind;
  title: string;
  days: number;
  target?: number; // absent = calculé (ex. jours prévus de l'habitude)
  hint?: string;
}

export const CHALLENGE_TEMPLATES: ChallengeTemplate[] = [
  { kind: 'habit', title: '', days: 30, hint: '30 jours pour ancrer une habitude' },
  { kind: 'focus', title: '10 h de concentration en 2 semaines', days: 14, target: 600 },
  { kind: 'journal', title: '7 jours de journal', days: 7, target: 7 },
  { kind: 'tasks', title: '20 tâches en une semaine', days: 7, target: 20 },
  { kind: 'perfect', title: '5 journées parfaites en 7 jours', days: 7, target: 5 },
  { kind: 'manual', title: '', days: 7, target: 7, hint: 'Ex. pas de réseaux sociaux après 22 h, 10 000 pas…' },
];

export const challengeDays = (c: Pick<Challenge, 'start' | 'end'>) => diffDays(c.start, c.end) + 1;

/** XP d'un défi réussi : 5 par jour de durée, entre 10 et 100 (hors plafond quotidien). */
export const challengeXp = (c: Pick<Challenge, 'start' | 'end'>) => Math.max(10, Math.min(100, 5 * challengeDays(c)));

/** Nombre de jours où l'habitude est prévue sur la période (pour proposer un objectif juste). */
export function suggestedHabitTarget(h: Habit, start: DayKey, end: DayKey, rest: Set<DayKey>): number {
  const days = diffDays(start, end) + 1;
  if (isWeekly(h)) return Math.max(1, Math.round((days / 7) * h.schedule.times));
  const n = range(start, end).filter((d) => isScheduled({ ...h, archived: false }, d, rest)).length;
  return Math.max(1, n);
}

/** Contribution de chaque jour de la période (jusqu'à aujourd'hui). */
export function dailyAmounts(c: Challenge, data: ChallengeData): Map<DayKey, number> {
  const to = c.end < data.today ? c.end : data.today;
  const out = new Map<DayKey, number>();
  if (c.start > to) return out;
  const add = (d: DayKey, n: number) => {
    if (d < c.start || d > to || n <= 0) return;
    out.set(d, (out.get(d) ?? 0) + n);
  };
  switch (c.kind) {
    case 'tasks':
      for (const x of completions(data.tasks)) if (!c.categoryId || x.task.categoryId === c.categoryId) add(x.day, 1);
      break;
    case 'focus':
      for (const s of data.focus) add(s.date, s.minutes);
      break;
    case 'habit': {
      const h = data.habits.find((x) => x.id === c.habitId);
      if (h) for (const l of data.logs) if (l.habitId === h.id && isDone(h, l.value)) add(l.date, 1);
      break;
    }
    case 'journal':
      for (const e of data.journal) if (entryHasWriting(e)) add(e.date, 1);
      break;
    case 'manual':
      for (const d of new Set(c.checks)) add(d, 1);
      break;
    case 'perfect': {
      const dated = data.habits.filter((h) => !h.archived && !isWeekly(h));
      const maps = new Map<string, LogMap>();
      for (const h of dated) maps.set(h.id, logMap(data.logs.filter((l) => l.habitId === h.id)));
      for (const d of range(c.start, to)) {
        const due = dated.filter((h) => isScheduled(h, d, data.restDates));
        if (due.length && due.every((h) => isDone(h, maps.get(h.id)!.get(d)))) add(d, 1);
      }
      break;
    }
  }
  return out;
}

export type ChallengeState = 'upcoming' | 'active' | 'success' | 'missed' | 'abandoned';

export interface ChallengeProgress {
  value: number;
  target: number;
  ratio: number; // 0..1
  state: ChallengeState;
  reachedOn?: DayKey;
  daysLeft: number; // jours restants, aujourd'hui compris
  daily: Map<DayKey, number>;
  /** Encore possible ? (seulement pour les défis à un point par jour au maximum) */
  stillPossible: boolean;
}

export function challengeProgress(c: Challenge, data: ChallengeData): ChallengeProgress {
  const daily = dailyAmounts(c, data);
  const value = [...daily.values()].reduce((s, n) => s + n, 0);
  const reachedOn = thresholdDates([...daily].map(([date, amount]) => ({ date, amount })), [c.target])[0];
  const today = data.today;
  const daysLeft = today > c.end ? 0 : today < c.start ? challengeDays(c) : diffDays(today, c.end) + 1;
  let state: ChallengeState;
  if (reachedOn) state = 'success';
  else if (c.abandoned) state = 'abandoned';
  else if (today < c.start) state = 'upcoming';
  else if (today > c.end) state = 'missed';
  else state = 'active';
  // un défi « par jour » : aujourd'hui compte encore s'il n'est pas déjà fait
  const todayDone = (daily.get(today) ?? 0) > 0;
  const room = KIND_INFO[c.kind].perDay ? daysLeft - (todayDone ? 1 : 0) : Infinity;
  const stillPossible = state === 'success' || (state !== 'missed' && state !== 'abandoned' && value + room >= c.target);
  return { value, target: c.target, ratio: c.target ? Math.min(1, value / c.target) : 0, state, reachedOn, daysLeft, daily, stillPossible };
}

/** Texte de la valeur, ex. « 3 / 7 jours », « 4 h 10 / 10 h ». */
export function progressText(c: Challenge, value: number): string {
  if (c.kind === 'focus') return `${fmtMin(value)} / ${fmtMin(c.target)}`;
  return `${value} / ${c.target} ${KIND_INFO[c.kind].unit(c.target)}`;
}

export function targetText(c: Pick<Challenge, 'kind' | 'target'>): string {
  if (c.kind === 'focus') return fmtMin(c.target);
  return `${c.target} ${KIND_INFO[c.kind].unit(c.target)}`;
}

export function fmtMin(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

export function periodText(c: Pick<Challenge, 'start' | 'end'>): string {
  return `du ${formatDayMonth(c.start)} au ${formatDayMonth(c.end)}`;
}

/** Défis en cours d'abord (fin la plus proche), puis à venir. */
export function sortChallenges(list: { c: Challenge; p: ChallengeProgress }[]) {
  const rank: Record<ChallengeState, number> = { active: 0, upcoming: 1, success: 2, missed: 3, abandoned: 4 };
  return [...list].sort((a, b) => rank[a.p.state] - rank[b.p.state] || (a.c.end < b.c.end ? -1 : a.c.end > b.c.end ? 1 : 0));
}
