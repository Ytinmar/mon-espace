import type { DayKey, FocusMode, FocusPhase, FocusPreset, FocusSession, FocusTimer } from '../data/types';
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

// ---------- Chronomètre ----------
/** Le chronomètre s'arrête tout seul au bout de 4 h (si on a oublié de l'arrêter). */
export const CHRONO_MAX_MS = 4 * 60 * MIN;
/** Temps pour qu'une plante soit adulte en mode chronomètre. */
export const CHRONO_GROW_MS = 25 * MIN;
/** En chronomètre, une séance « compte » (plante adulte, XP) à partir de 10 min. */
export const CHRONO_MIN_COMPLETE_MS = 10 * MIN;
/** Mode « rester concentré » : on peut quitter l'app 10 s sans conséquence. */
export const STRICT_GRACE_MS = 10_000;

export const isChrono = (t: FocusTimer) => t.mode === 'chrono';

// ---------- Temps en plus ----------
/** Après le temps prévu, la séance peut continuer au plus 3 h (si on a oublié d'arrêter). */
export const OVERTIME_MAX_MS = 3 * 60 * MIN;
/** Séance de concentration qui continue après le temps prévu. */
export const extendable = (t: FocusTimer) => !!t.overtime && t.phase === 'work' && !isChrono(t);
/** Heure à laquelle la phase s'arrête vraiment (fin prévue, ou fin du temps en plus maximal). */
export function dueAt(t: FocusTimer): number | undefined {
  if (!t.running) return undefined;
  if (extendable(t) && t.runStartedAt !== undefined) return t.runStartedAt + (t.durationMs + OVERTIME_MAX_MS - t.focusedMs);
  return t.endAt;
}
/** Temps fait au-delà du temps prévu. */
export function extraMs(t: FocusTimer, now: number): number {
  return extendable(t) ? Math.max(0, elapsedMs(t, now) - t.durationMs) : 0;
}
/** Le temps prévu est atteint (la séance compte comme terminée). */
export function targetReached(t: FocusTimer, now: number): boolean {
  return t.phase === 'work' && !isChrono(t) && elapsedMs(t, now) >= t.durationMs - 1000;
}

/** Chronomètre prêt (à l'arrêt). */
export function chronoTimer(taskId?: string, projectId?: string): FocusTimer {
  return { mode: 'chrono', phase: 'work', cycle: 0, presetId: 'chrono', durationMs: CHRONO_MAX_MS, running: false, remainingMs: CHRONO_MAX_MS, focusedMs: 0, taskId, projectId };
}

/** Minuteur prêt dans le mode choisi. */
export function readyTimer(mode: FocusMode, preset: FocusPreset, taskId?: string, projectId?: string): FocusTimer {
  return mode === 'chrono' ? chronoTimer(taskId, projectId) : idleTimer(preset, 'work', 0, taskId, projectId);
}

/** XP d'une séance réussie : 10, puis 10 de plus par tranche complète de 25 min. */
export function focusXp(minutes: number): number {
  return 10 * Math.max(1, Math.floor(minutes / 25));
}

/** Croissance de la plante (0..1) pendant une séance de concentration. */
export function growth(t: FocusTimer, now: number): number {
  if (t.phase !== 'work') return 0;
  const e = elapsedMs(t, now);
  return Math.min(1, e / (isChrono(t) ? CHRONO_GROW_MS : t.durationMs));
}

/** Affichage du chronomètre : 12:34 puis 1:02:34. */
export function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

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
  const run = t.running && t.runStartedAt ? Math.min(now, dueAt(t) ?? now) - t.runStartedAt : 0;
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

function sessionFrom(t: FocusTimer, end: number, focused: number, completed: boolean, task?: FocusTarget, withered = false): FocusSession {
  const startTs = t.phaseStartedAt ?? end - focused;
  return {
    id: `${startTs}-${Math.random().toString(36).slice(2, 7)}`,
    date: toKey(new Date(startTs)),
    start: startTs,
    end,
    plannedMin: Math.round(t.durationMs / MIN),
    minutes: Math.round(focused / MIN),
    completed,
    mode: t.mode ?? 'pomodoro',
    plant: t.plant,
    ...(withered ? { withered: true } : {}),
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
  const end = dueAt(t) ?? now;
  const focused = elapsedMs(t, end);
  // chronomètre : arrêt automatique au bout de 4 h
  if (isChrono(t)) return { timer: chronoTimer(t.taskId, t.projectId), session: sessionFrom(t, end, focused, true, task) };
  const session = t.phase === 'work' ? sessionFrom(t, end, focused, true, task) : undefined;
  const n = nextPhase(preset, t.phase, t.cycle);
  let next = idleTimer(preset, n.phase, n.cycle, t.taskId, t.projectId);
  // fin du temps en plus maximal (oubli) : la pause n'est pas lancée toute seule
  const late = now - end > 5_000 || extendable(t);
  if (autoStart && !late) next = start(next, end);
  return { timer: next, session };
}

/** Passer à la phase suivante ; une séance de concentration interrompue est gardée si elle a duré au moins 1 min. */
export function skip(t: FocusTimer, preset: FocusPreset, now: number, task?: FocusTarget): Step {
  const focused = elapsedMs(t, now);
  // temps prévu atteint (temps en plus compris) : séance complète
  const session = t.phase === 'work' && focused >= MIN_SESSION_MS ? sessionFrom(t, now, focused, targetReached(t, now), task) : undefined;
  const n = nextPhase(preset, t.phase, t.cycle);
  return { timer: idleTimer(preset, n.phase, n.cycle, t.taskId, t.projectId), session };
}

/** « Prendre ma pause » : la séance s'arrête maintenant (temps en plus compté) et la pause démarre. */
export function takeBreak(t: FocusTimer, preset: FocusPreset, now: number, task?: FocusTarget): Step {
  const r = skip(t, preset, now, task);
  return { timer: t.phase === 'work' ? start(r.timer, now) : r.timer, session: r.session };
}

/** Tout arrêter : la série recommence à zéro. */
export function stop(t: FocusTimer, now: number, task?: FocusTarget): { session?: FocusSession } {
  const focused = elapsedMs(t, now);
  if (isChrono(t)) return { session: focused >= MIN_SESSION_MS ? sessionFrom(t, now, focused, focused >= CHRONO_MIN_COMPLETE_MS, task) : undefined };
  return { session: t.phase === 'work' && focused >= MIN_SESSION_MS ? sessionFrom(t, now, focused, targetReached(t, now), task) : undefined };
}

/**
 * Mode « rester concentré » : l'app a été quittée à `leftAt` pendant la concentration.
 * Revenue à temps (ou séance déjà finie avant) : rien ne change. Sinon la plante fane :
 * la séance s'arrête à l'heure du départ (le temps déjà fait reste compté, sans XP).
 */
export function leftApp(t: FocusTimer, leftAt: number, now: number, task?: FocusTarget, preset?: FocusPreset): { withered: boolean; ended?: boolean; timer: FocusTimer; session?: FocusSession } {
  const unchanged = { withered: false, timer: t };
  if (!t.running || t.phase !== 'work' || !t.runStartedAt || leftAt < t.runStartedAt) return unchanged;
  if (now - leftAt <= STRICT_GRACE_MS) return unchanged;
  if (t.endAt && t.endAt <= leftAt + STRICT_GRACE_MS) {
    if (!extendable(t) || !preset) return unchanged; // la séance était finie
    // temps en plus : le temps prévu était atteint, la séance s'arrête au départ (sans faner)
    const stopAt = Math.max(leftAt, t.endAt);
    const focused = elapsedMs(t, stopAt);
    const n = nextPhase(preset, t.phase, t.cycle);
    return { withered: false, ended: true, timer: idleTimer(preset, n.phase, n.cycle, t.taskId, t.projectId), session: sessionFrom(t, stopAt, focused, true, task) };
  }
  const focused = elapsedMs(t, leftAt);
  const session = focused >= MIN_SESSION_MS ? sessionFrom(t, leftAt, focused, false, task, true) : undefined;
  return { withered: true, timer: isChrono(t) ? chronoTimer(t.taskId, t.projectId) : { ...t, running: false, endAt: undefined, runStartedAt: undefined, phaseStartedAt: undefined, focusedMs: 0, remainingMs: t.durationMs, plant: undefined }, session };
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
