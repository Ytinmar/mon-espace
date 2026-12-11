import type { DayKey, FocusPhase, FocusPreset, FocusSession, FocusTimer } from '../data/types';
import { addDays, range, toKey } from './dates';

// Logique du minuteur, sans React ni base de données : chaque fonction reçoit l'état et l'heure,
// et renvoie le nouvel état (+ la séance à enregistrer le cas échéant).

export const PHASE_LABELS: Record<FocusPhase, string> = {
  work: 'Concentration',
  short: 'Pause courte',
  long: 'Pause longue',
};

const MIN = 60_000;
/** Une séance arrêtée avant 1 minute n'est pas enregistrée. */
export const MIN_SESSION_MS = MIN;

export function phaseMs(preset: FocusPreset, phase: FocusPhase): number {
  return Math.round((phase === 'work' ? preset.work : phase === 'short' ? preset.short : preset.long) * MIN);
}

/** Minuteur prêt (à l'arrêt) pour une phase donnée. */
export function idleTimer(preset: FocusPreset, phase: FocusPhase = 'work', cycle = 0, taskId?: string, projectId?: string): FocusTimer {
  const d = phaseMs(preset, phase);
  return { phase, cycle, presetId: preset.id, durationMs: d, running: false, remainingMs: d, focusedMs: 0, taskId, projectId };
}

export function remainingMs(t: FocusTimer, now: number): number {
  return t.running && t.endAt ? Math.max(0, t.endAt - now) : t.remainingMs;
}

/** Temps réellement écoulé dans la phase (pauses exclues). */
export function elapsedMs(t: FocusTimer, now: number): number {
  const run = t.running && t.runStartedAt ? Math.min(now, t.endAt ?? now) - t.runStartedAt : 0;
  return t.focusedMs + Math.max(0, run);
}

export function start(t: FocusTimer, now: number): FocusTimer {
  if (t.running) return t;
  return { ...t, running: true, runStartedAt: now, endAt: now + t.remainingMs, phaseStartedAt: t.phaseStartedAt ?? now };
}

export function pause(t: FocusTimer, now: number): FocusTimer {
  if (!t.running) return t;
  return { ...t, running: false, remainingMs: remainingMs(t, now), focusedMs: elapsedMs(t, now), endAt: undefined, runStartedAt: undefined };
}

/** Phase qui suit : pause longue toutes les `cycles` séances, courte sinon. */
export function nextPhase(preset: FocusPreset, phase: FocusPhase, cycle: number): { phase: FocusPhase; cycle: number } {
  if (phase !== 'work') return { phase: 'work', cycle: phase === 'long' ? 0 : cycle };
  const done = cycle + 1;
  return done >= Math.max(1, preset.cycles) ? { phase: 'long', cycle: done } : { phase: 'short', cycle: done };
}

function sessionFrom(t: FocusTimer, end: number, focused: number, completed: boolean, task?: FocusTarget): FocusSession {
  const startTs = t.phaseStartedAt ?? end - focused;
  return {
    id: `${startTs}-${Math.random().toString(36).slice(2, 7)}`,
    date: toKey(new Date(startTs)),
    start: startTs,
    end,
    plannedMin: Math.round(t.durationMs / MIN),
    minutes: Math.round(focused / MIN),
    completed,
    taskId: t.taskId,
    taskTitle: task?.title,
    categoryId: task?.categoryId,
    projectId: task?.projectId,
  };
}

/** Ce sur quoi porte la séance (tâche ou projet). */
export interface FocusTarget {
  title: string;
  categoryId?: string;
  projectId?: string;
}

export interface Step {
  timer: FocusTimer;
  session?: FocusSession;
}

/**
 * Fin de phase (l'heure de fin est atteinte). Si elle est constatée en retard
 * (app fermée ou en arrière-plan), la phase suivante n'est pas lancée toute seule.
 */
export function complete(t: FocusTimer, preset: FocusPreset, now: number, autoStart: boolean, task?: FocusTarget): Step {
  const end = t.endAt ?? now;
  const focused = elapsedMs(t, end);
  const session = t.phase === 'work' ? sessionFrom(t, end, focused, true, task) : undefined;
  const n = nextPhase(preset, t.phase, t.cycle);
  let next = idleTimer(preset, n.phase, n.cycle, t.taskId, t.projectId);
  const late = now - end > 5_000;
  if (autoStart && !late) next = start(next, end);
  return { timer: next, session };
}

/** Passer à la phase suivante ; une séance de concentration interrompue est gardée si elle a duré au moins 1 min. */
export function skip(t: FocusTimer, preset: FocusPreset, now: number, task?: FocusTarget): Step {
  const focused = elapsedMs(t, now);
  const session = t.phase === 'work' && focused >= MIN_SESSION_MS ? sessionFrom(t, now, focused, false, task) : undefined;
  const n = nextPhase(preset, t.phase, t.cycle);
  return { timer: idleTimer(preset, n.phase, n.cycle, t.taskId, t.projectId), session };
}

/** Tout arrêter : la série recommence à zéro. */
export function stop(t: FocusTimer, now: number, task?: FocusTarget): { session?: FocusSession } {
  const focused = elapsedMs(t, now);
  return { session: t.phase === 'work' && focused >= MIN_SESSION_MS ? sessionFrom(t, now, focused, false, task) : undefined };
}

export function formatClock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

// ---------- Statistiques ----------

export function minutesBetween(sessions: FocusSession[], from: DayKey, to: DayKey): number {
  return sessions.filter((s) => s.date >= from && s.date <= to).reduce((n, s) => n + s.minutes, 0);
}

export function minutesByDay(sessions: FocusSession[], from: DayKey, to: DayKey): { day: DayKey; minutes: number; sessions: number }[] {
  const map = new Map<DayKey, { minutes: number; sessions: number }>();
  for (const s of sessions) {
    if (s.date < from || s.date > to) continue;
    const v = map.get(s.date) ?? { minutes: 0, sessions: 0 };
    v.minutes += s.minutes;
    v.sessions++;
    map.set(s.date, v);
  }
  return range(from, to).map((day) => ({ day, ...(map.get(day) ?? { minutes: 0, sessions: 0 }) }));
}

export interface FocusSummary {
  minutes: number;
  sessions: number;
  completed: number;
  avgPerActiveDay: number | null;
  topTask?: { title: string; minutes: number };
  streak: number; // jours consécutifs avec au moins une séance (aujourd'hui non bloquant)
}

export function focusSummary(sessions: FocusSession[], from: DayKey, to: DayKey, today: DayKey): FocusSummary {
  const inRange = sessions.filter((s) => s.date >= from && s.date <= to);
  const minutes = inRange.reduce((n, s) => n + s.minutes, 0);
  const days = new Set(inRange.map((s) => s.date));
  const byTask = new Map<string, { title: string; minutes: number }>();
  for (const s of inRange) {
    if (!s.taskTitle) continue;
    const key = s.taskId ?? s.taskTitle;
    const v = byTask.get(key) ?? { title: s.taskTitle, minutes: 0 };
    v.minutes += s.minutes;
    byTask.set(key, v);
  }
  const topTask = [...byTask.values()].sort((a, b) => b.minutes - a.minutes)[0];
  const allDays = new Set(sessions.map((s) => s.date));
  let streak = 0;
  let d = allDays.has(today) ? today : addDays(today, -1);
  while (allDays.has(d)) {
    streak++;
    d = addDays(d, -1);
  }
  return {
    minutes,
    sessions: inRange.length,
    completed: inRange.filter((s) => s.completed).length,
    avgPerActiveDay: days.size ? Math.round(minutes / days.size) : null,
    topTask,
    streak,
  };
}
