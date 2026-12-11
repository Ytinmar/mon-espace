import type { DayKey, Repeat, Task } from '../data/types';
import { diffDays, fromKey, toMinutes, weekday } from './dates';

/** La tâche a-t-elle lieu ce jour-là ? (gère les récurrences) */
export function occursOn(task: Task, day: DayKey): boolean {
  if (!task.date) return false;
  if (!task.repeat) return task.date === day;
  return repeatMatches(task.date, task.repeat, day);
}

export function repeatMatches(start: DayKey, r: Repeat, day: DayKey): boolean {
  if (day < start) return false;
  if (r.until && day > r.until) return false;
  const interval = Math.max(1, r.interval || 1);
  const diff = diffDays(start, day);
  switch (r.freq) {
    case 'daily':
      return diff % interval === 0;
    case 'weekly': {
      const days = r.byDay && r.byDay.length ? r.byDay : [weekday(start)];
      if (!days.includes(weekday(day))) return false;
      // semaine n° (à partir du lundi de la semaine de départ)
      const weekIndex = Math.floor((diff + weekday(start)) / 7);
      return weekIndex % interval === 0;
    }
    case 'monthly': {
      const s = fromKey(start);
      const d = fromKey(day);
      const months = (d.getFullYear() - s.getFullYear()) * 12 + d.getMonth() - s.getMonth();
      if (months % interval !== 0) return false;
      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      return d.getDate() === Math.min(s.getDate(), lastDay);
    }
  }
}

/** Une occurrence concrète d'une tâche pour un jour donné. */
export interface Occurrence {
  task: Task;
  day: DayKey;
  done: boolean;
  abandoned: boolean;
}

export function occurrence(task: Task, day: DayKey): Occurrence {
  if (task.repeat) {
    return { task, day, done: task.doneDates.includes(day), abandoned: task.skipDates.includes(day) };
  }
  return { task, day, done: task.status === 'done', abandoned: task.status === 'abandoned' };
}

export function occurrencesOn(tasks: Task[], day: DayKey): Occurrence[] {
  return tasks.filter((t) => occursOn(t, day)).map((t) => occurrence(t, day)).sort(compareOcc);
}

export function compareOcc(a: Occurrence, b: Occurrence): number {
  const ta = a.task.start ? toMinutes(a.task.start) : 10_000;
  const tb = b.task.start ? toMinutes(b.task.start) : 10_000;
  if (ta !== tb) return ta - tb;
  if (a.task.priority !== b.task.priority) return b.task.priority - a.task.priority;
  return a.task.createdAt - b.task.createdAt;
}

/** Tâches non récurrentes non faites dont la date est passée. */
export function overdueTasks(tasks: Task[], today: DayKey): Task[] {
  return tasks
    .filter((t) => t.kind === 'task' && !t.repeat && t.status === 'todo' && t.date && t.date < today)
    .sort((a, b) => (a.date! < b.date! ? -1 : 1));
}

/** Tâches sans date à planifier (celles d'un projet restent rangées dans leur projet). */
export function inboxTasks(tasks: Task[]): Task[] {
  return tasks
    .filter((t) => !t.date && t.status === 'todo' && !t.projectId)
    .sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt);
}

export const PRIORITY_LABELS = ['Aucune', 'Basse', 'Moyenne', 'Haute'] as const;

export function describeRepeat(r?: Repeat): string {
  if (!r) return 'Jamais';
  const n = r.interval > 1 ? r.interval : 0;
  if (r.freq === 'daily') return n ? `Tous les ${n} jours` : 'Tous les jours';
  if (r.freq === 'monthly') return n ? `Tous les ${n} mois` : 'Tous les mois';
  const names = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
  const days = (r.byDay ?? []).slice().sort().map((d) => names[d]).join(', ');
  return (n ? `Toutes les ${n} semaines` : 'Chaque semaine') + (days ? ` (${days})` : '');
}
