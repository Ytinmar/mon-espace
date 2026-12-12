import type { DayKey, FocusSession, Goal, Habit, HabitLog, JournalEntry, Note, Project, Review, Task, XpEvent } from '../data/types';
import { addDays, diffDays, range, startOfWeek, toKey } from './dates';
import { isDone, isScheduled, isWeekly, logMap, rangeRate, type LogMap } from './habits';
import { entryHasWriting, isReviewEmpty } from './journal';
import { PLANTS, sessionStage } from './plants';
import { completions } from './stats';
import { levelFromXp, xpForLevel } from './xp';

/**
 * Badges : entièrement calculés à partir des données réelles.
 * - un badge suit les mêmes règles que l'XP : décocher ou supprimer ce qui l'a fait gagner le retire ;
 * - les jours non prévus et les jours de repos ne cassent jamais une série ;
 * - la date d'obtention est celle où le seuil a réellement été franchi.
 */

export interface BadgeInput {
  tasks: Task[];
  habits: Habit[]; // archivées comprises
  logs: HabitLog[];
  xp: XpEvent[];
  goals: Goal[];
  journal: JournalEntry[];
  reviews: Review[];
  focus: FocusSession[];
  projects: Project[];
  notes: Note[];
  restDates: Set<DayKey>;
  today: DayKey;
}

/** Paliers : bronze, argent, or, platine, émeraude, saphir, améthyste. */
export const TIERS = [
  { name: 'Bronze', color: '#b07a45' },
  { name: 'Argent', color: '#8a96a3' },
  { name: 'Or', color: '#c49a1c' },
  { name: 'Platine', color: '#4e9fb3' },
  { name: 'Émeraude', color: '#2f9a6a' },
  { name: 'Saphir', color: '#3f5fe0' },
  { name: 'Améthyste', color: '#8b55cc' },
] as const;

export const SPECIAL_COLOR = '#c0567a';

export type BadgeIcon =
  | 'tasks' | 'habits' | 'streak' | 'focus' | 'garden' | 'journal' | 'reviews' | 'goals' | 'projects' | 'notes' | 'active' | 'level'
  | 'perfect-week' | 'long-focus' | 'full-garden' | 'early' | 'comeback' | 'all-rounder';

export interface Track {
  id: string;
  name: string;
  icon: BadgeIcon;
  tiers: number[];
  /** Texte d'un palier, ex. « 50 tâches terminées ». */
  label: (n: number) => string;
  /** Valeur affichée (ex. heures au lieu de minutes). */
  show?: (v: number) => string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
const hours = (min: number) => {
  const h = min / 60;
  return h >= 10 || Number.isInteger(h) ? `${Math.floor(h)} h` : `${h.toFixed(1).replace('.', ',')} h`;
};

export const TRACKS: Track[] = [
  { id: 'tasks', name: 'Tâches', icon: 'tasks', tiers: [1, 10, 50, 100, 250, 500, 1000], label: (n) => plural(n, 'tâche terminée', 'tâches terminées') },
  { id: 'habits', name: 'Habitudes', icon: 'habits', tiers: [10, 50, 100, 250, 500, 1000], label: (n) => plural(n, 'habitude réussie', 'habitudes réussies') },
  { id: 'streak', name: 'Séries', icon: 'streak', tiers: [3, 7, 14, 30, 66, 100, 365], label: (n) => `Une habitude réussie ${n} jours prévus d'affilée` },
  { id: 'focus', name: 'Concentration', icon: 'focus', tiers: [60, 300, 600, 1500, 3000, 6000, 15000], label: (n) => `${hours(n)} de concentration`, show: hours },
  { id: 'garden', name: 'Jardin', icon: 'garden', tiers: [1, 10, 25, 50, 100, 250], label: (n) => plural(n, 'plante adulte', 'plantes adultes') },
  { id: 'journal', name: 'Journal', icon: 'journal', tiers: [1, 7, 30, 100, 200, 365], label: (n) => plural(n, 'jour écrit', 'jours écrits') + ' dans le journal' },
  { id: 'reviews', name: 'Bilans', icon: 'reviews', tiers: [1, 4, 12, 26, 52], label: (n) => plural(n, 'bilan rédigé', 'bilans rédigés') },
  { id: 'goals', name: 'Objectifs', icon: 'goals', tiers: [1, 3, 5, 10, 20], label: (n) => plural(n, 'objectif atteint', 'objectifs atteints') },
  { id: 'projects', name: 'Projets', icon: 'projects', tiers: [1, 3, 5, 10, 20], label: (n) => plural(n, 'projet terminé', 'projets terminés') },
  { id: 'notes', name: 'Notes', icon: 'notes', tiers: [1, 10, 25, 50, 100], label: (n) => plural(n, 'note écrite', 'notes écrites') },
  { id: 'active', name: 'Jours actifs', icon: 'active', tiers: [7, 30, 100, 200, 365, 730], label: (n) => plural(n, 'jour actif', 'jours actifs') },
  { id: 'level', name: 'Niveau', icon: 'level', tiers: [5, 10, 15, 20, 30, 40], label: (n) => `Atteindre le niveau ${n}` },
];

export interface Special {
  id: string;
  name: string;
  icon: BadgeIcon;
  description: string;
  target?: number; // pour afficher une progression
}

export const SPECIALS: Special[] = [
  { id: 'perfect-week', name: 'Semaine parfaite', icon: 'perfect-week', description: 'Réussir toutes les habitudes prévues pendant une semaine complète (au moins 3 réussites attendues).' },
  { id: 'all-rounder', name: 'Touche-à-tout', icon: 'all-rounder', description: 'Dans la même journée : une tâche, une habitude, une séance de concentration et le journal.' },
  { id: 'long-focus', name: 'Grande séance', icon: 'long-focus', description: "Une séance de concentration d'au moins 2 h sans quitter l'app." },
  { id: 'full-garden', name: 'Jardin complet', icon: 'full-garden', description: 'Faire pousser une plante adulte de chacune des 6 espèces.', target: PLANTS.length },
  { id: 'early', name: 'Lève-tôt', icon: 'early', description: 'Terminer 10 tâches avant 8 h du matin.', target: 10 },
  { id: 'comeback', name: 'Retour', icon: 'comeback', description: "Reprendre après une pause d'au moins 7 jours. Les pauses font partie du chemin." },
];

export interface TrackResult {
  track: Track;
  value: number;
  /** Paliers franchis, dans l'ordre, avec leur date. */
  reached: { tier: number; index: number; date: DayKey }[];
  next?: number; // prochain seuil
}

export interface SpecialResult {
  special: Special;
  date?: DayKey; // obtenu ce jour-là
  value?: number; // progression (si `target`)
}

export interface Earned {
  id: string; // `${track}:${seuil}` ou identifiant du badge spécial
  name: string;
  label: string;
  icon: BadgeIcon;
  color: string;
  date: DayKey;
}

export interface BadgeReport {
  tracks: TrackResult[];
  specials: SpecialResult[];
  earned: Earned[]; // du plus récent au plus ancien
}

/** Date à laquelle le cumul des montants (datés) atteint chaque seuil. */
export function thresholdDates(events: { date: DayKey; amount: number }[], thresholds: number[]): (DayKey | undefined)[] {
  const sorted = [...events].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const out: (DayKey | undefined)[] = thresholds.map(() => undefined);
  let sum = 0;
  let i = 0;
  for (const e of sorted) {
    sum += e.amount;
    while (i < thresholds.length && sum >= thresholds[i]) out[i++] = e.date;
    if (i >= thresholds.length) break;
  }
  return out;
}

const ones = (dates: DayKey[]) => dates.map((date) => ({ date, amount: 1 }));
const dayOf = (ts: number) => toKey(new Date(ts));

/** Les habitudes archivées gardent leur historique : on les évalue comme si elles étaient actives. */
const unarchived = (h: Habit): Habit => (h.archived ? { ...h, archived: false } : h);

/**
 * Séries des habitudes datées : pour chaque seuil, premier jour où une habitude l'a atteint.
 * Mêmes règles que les séries affichées : jours non prévus et jours de repos ignorés.
 */
export function streakDates(habits: Habit[], logs: Map<string, LogMap>, today: DayKey, rest: Set<DayKey>, thresholds: number[]): { best: number; dates: (DayKey | undefined)[] } {
  const dates: (DayKey | undefined)[] = thresholds.map(() => undefined);
  let best = 0;
  for (const h0 of habits) {
    if (isWeekly(h0)) continue;
    const h = unarchived(h0);
    const lm = logs.get(h.id) ?? new Map();
    if (h.startDate > today) continue;
    let cur = 0;
    for (const day of range(h.startDate, today)) {
      if (!isScheduled(h, day, rest)) continue;
      if (isDone(h, lm.get(day))) {
        cur++;
        if (cur > best) best = cur;
        thresholds.forEach((t, i) => {
          if (cur === t && (!dates[i] || day < dates[i]!)) dates[i] = day;
        });
      } else if (day !== today) cur = 0;
    }
  }
  return { best, dates };
}

/** Semaines complètes où toutes les habitudes prévues ont été réussies (au moins 3 réussites attendues). */
export function perfectWeeks(habits: Habit[], logs: Map<string, LogMap>, today: DayKey, rest: Set<DayKey>): DayKey[] {
  const active = habits.filter((h) => !h.archived);
  if (!active.length) return [];
  const first = startOfWeek(active.reduce((m, h) => (h.startDate < m ? h.startDate : m), active[0].startDate));
  const out: DayKey[] = [];
  for (let w = first; addDays(w, 6) < today; w = addDays(w, 7)) {
    let expected = 0;
    let ok = true;
    for (const h of active) {
      const r = rangeRate(h, logs.get(h.id) ?? new Map(), w, addDays(w, 6), today, rest);
      expected += r.expected;
      if (r.done < r.expected) {
        ok = false;
        break;
      }
    }
    if (ok && expected >= 3) out.push(addDays(w, 6));
  }
  return out;
}

export function computeBadges(input: BadgeInput): BadgeReport {
  const { today, restDates } = input;
  const habitById = new Map(input.habits.map((h) => [h.id, h]));
  const logsBy = new Map<string, LogMap>();
  {
    const groups = new Map<string, HabitLog[]>();
    for (const l of input.logs) {
      const g = groups.get(l.habitId);
      if (g) g.push(l);
      else groups.set(l.habitId, [l]);
    }
    for (const [id, g] of groups) logsBy.set(id, logMap(g));
  }

  // ---- séries d'événements datés ----
  const comps = completions(input.tasks).filter((c) => c.day <= today);
  const taskDays = comps.map((c) => c.day);
  const habitDays = input.logs.filter((l) => l.date <= today && habitById.has(l.habitId) && isDone(habitById.get(l.habitId)!, l.value)).map((l) => l.date);
  const focusEv = input.focus.filter((s) => s.minutes > 0).map((s) => ({ date: s.date, amount: s.minutes }));
  const adult = input.focus.filter((s) => !s.withered && sessionStage(s) === 4);
  const journalDays = input.journal.filter((e) => e.date <= today && entryHasWriting(e)).map((e) => e.date);
  const xpDate = new Map(input.xp.map((e) => [e.key, e.date]));
  const reviewDays = input.reviews.filter((r) => !isReviewEmpty(r)).map((r) => xpDate.get(`review:${r.id}`) ?? dayOf(r.updatedAt));
  const goalDays = input.goals.filter((g) => g.status === 'achieved').map((g) => (g.achievedAt ? dayOf(g.achievedAt) : today));
  const projectDays = input.projects.filter((p) => p.status === 'done').map((p) => (p.doneAt ? dayOf(p.doneAt) : today));
  const noteDays = input.notes.filter((n) => n.title.trim() || n.body.trim()).map((n) => dayOf(n.createdAt));

  const activeSet = new Set<DayKey>([...taskDays, ...habitDays, ...focusEv.map((e) => e.date), ...journalDays, ...input.xp.map((e) => e.date)]);
  const activeDays = [...activeSet].filter((d) => d <= today).sort();

  const totalXp = input.xp.reduce((s, e) => s + e.amount, 0);
  const streak = streakDates(input.habits, logsBy, today, restDates, TRACKS.find((t) => t.id === 'streak')!.tiers);

  const sum = (ev: { amount: number }[]) => ev.reduce((s, e) => s + e.amount, 0);
  const plan: Record<string, { value: number; dates: (DayKey | undefined)[] }> = {};
  const byEvents = (id: string, ev: { date: DayKey; amount: number }[]) => {
    const t = TRACKS.find((x) => x.id === id)!;
    plan[id] = { value: sum(ev), dates: thresholdDates(ev, t.tiers) };
  };
  byEvents('tasks', ones(taskDays));
  byEvents('habits', ones(habitDays));
  byEvents('focus', focusEv);
  byEvents('garden', ones(adult.map((s) => s.date)));
  byEvents('journal', ones(journalDays));
  byEvents('reviews', ones(reviewDays));
  byEvents('goals', ones(goalDays));
  byEvents('projects', ones(projectDays));
  byEvents('notes', ones(noteDays));
  byEvents('active', ones(activeDays));
  plan.streak = { value: streak.best, dates: streak.dates };
  {
    const t = TRACKS.find((x) => x.id === 'level')!;
    plan.level = { value: levelFromXp(totalXp).level, dates: thresholdDates(input.xp, t.tiers.map(xpForLevel)) };
  }

  const tracks: TrackResult[] = TRACKS.map((track) => {
    const p = plan[track.id];
    const reached = track.tiers
      .map((tier, index) => ({ tier, index, date: p.dates[index] }))
      .filter((r): r is { tier: number; index: number; date: DayKey } => !!r.date);
    return { track, value: p.value, reached, next: track.tiers[reached.length] };
  });

  // ---- badges spéciaux ----
  const special: Record<string, { date?: DayKey; value?: number }> = {};
  special['perfect-week'] = { date: perfectWeeks(input.habits, logsBy, today, restDates)[0] };
  {
    const sets = [new Set(taskDays), new Set(habitDays), new Set(focusEv.map((e) => e.date)), new Set(journalDays)];
    special['all-rounder'] = { date: [...sets[0]].filter((d) => sets.every((s) => s.has(d))).sort()[0] };
  }
  special['long-focus'] = { date: input.focus.filter((s) => s.minutes >= 120 && !s.withered).map((s) => s.date).sort()[0] };
  {
    const seen = new Set<string>();
    let date: DayKey | undefined;
    for (const s of [...adult].sort((a, b) => a.start - b.start)) {
      seen.add(s.plant ?? 'oak');
      if (seen.size >= PLANTS.length) {
        date = s.date;
        break;
      }
    }
    special['full-garden'] = { date, value: new Set(adult.map((s) => s.plant ?? 'oak')).size };
  }
  {
    const early = comps.filter((c) => c.at !== undefined && new Date(c.at).getHours() < 8).map((c) => c.day);
    special.early = { date: thresholdDates(ones(early), [10])[0], value: early.length };
  }
  {
    let date: DayKey | undefined;
    for (let i = 1; i < activeDays.length; i++) {
      if (diffDays(activeDays[i - 1], activeDays[i]) >= 8) {
        date = activeDays[i];
        break;
      }
    }
    special.comeback = { date };
  }

  const specials: SpecialResult[] = SPECIALS.map((s) => ({ special: s, ...special[s.id] }));

  const earned: Earned[] = [];
  for (const t of tracks) {
    for (const r of t.reached) {
      earned.push({ id: `${t.track.id}:${r.tier}`, name: `${t.track.name} · ${TIERS[r.index].name}`, label: t.track.label(r.tier), icon: t.track.icon, color: TIERS[r.index].color, date: r.date });
    }
  }
  for (const s of specials) {
    if (s.date) earned.push({ id: s.special.id, name: s.special.name, label: s.special.description, icon: s.special.icon, color: SPECIAL_COLOR, date: s.date });
  }
  earned.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return { tracks, specials, earned };
}

/** Valeur lisible d'un compteur (ex. « 12,5 h » pour la concentration). */
export function showValue(track: Track, v: number): string {
  return track.show ? track.show(v) : String(v);
}
