import type { DayKey, Goal, GoalSnapshot, Task } from '../data/types';
import { diffDays } from './dates';

export interface GoalProgress {
  value: number; // 0..1
  done: number; // unités terminées (mode étapes)
  total: number; // unités au total (mode étapes)
  label: string; // ex. « 3/5 étapes », « 4/12 livres », « 40 % »
}

/** Tâches qui comptent dans la progression : liées, non récurrentes, non abandonnées. */
export function countableTasks(goal: Goal, tasks: Task[]): Task[] {
  return tasks.filter((t) => t.goalId === goal.id && !t.repeat && t.kind === 'task' && t.status !== 'abandoned');
}

export function goalProgress(goal: Goal, tasks: Task[]): GoalProgress {
  if (goal.progressMode === 'numeric') {
    const target = goal.target && goal.target > 0 ? goal.target : 1;
    const current = Math.max(0, goal.current ?? 0);
    return {
      value: Math.min(1, current / target),
      done: current,
      total: target,
      label: `${fmt(current)} / ${fmt(target)}${goal.unit ? ' ' + goal.unit : ''}`,
    };
  }
  if (goal.progressMode === 'manual') {
    const v = Math.max(0, Math.min(100, goal.manualProgress ?? 0));
    return { value: v / 100, done: v, total: 100, label: `${Math.round(v)} %` };
  }
  const linked = countableTasks(goal, tasks);
  const done = goal.milestones.filter((m) => m.done).length + linked.filter((t) => t.status === 'done').length;
  const total = goal.milestones.length + linked.length;
  const parts: string[] = [];
  if (goal.milestones.length) parts.push(`${goal.milestones.filter((m) => m.done).length}/${goal.milestones.length} étape${goal.milestones.length > 1 ? 's' : ''}`);
  if (linked.length) parts.push(`${linked.filter((t) => t.status === 'done').length}/${linked.length} tâche${linked.length > 1 ? 's' : ''}`);
  return { value: total ? done / total : 0, done, total, label: parts.join(' · ') || 'Aucune étape' };
}

export type PaceStatus = 'none' | 'ahead' | 'on-track' | 'behind' | 'overdue';

export interface Pace {
  status: PaceStatus;
  expected: number | null; // progression attendue aujourd'hui (0..1) si une date limite existe
  daysLeft: number | null;
  label: string;
}

/**
 * Rythme : compare la progression réelle à une progression linéaire entre la date de début et la date limite.
 * Tolérance de 10 points pour ne pas alarmer pour rien.
 */
export function goalPace(goal: Goal, progress: number, today: DayKey): Pace {
  if (!goal.deadline) return { status: 'none', expected: null, daysLeft: null, label: 'Sans date limite' };
  const daysLeft = diffDays(today, goal.deadline);
  if (goal.status === 'achieved' || progress >= 1) return { status: 'ahead', expected: 1, daysLeft, label: 'Atteint' };
  if (daysLeft < 0) return { status: 'overdue', expected: 1, daysLeft, label: 'Date limite dépassée' };
  const total = Math.max(1, diffDays(goal.startDate, goal.deadline));
  const elapsed = Math.max(0, Math.min(total, diffDays(goal.startDate, today)));
  const expected = elapsed / total;
  if (progress >= expected + 0.1) return { status: 'ahead', expected, daysLeft, label: 'En avance' };
  if (progress < expected - 0.1) return { status: 'behind', expected, daysLeft, label: 'En retard sur le rythme' };
  return { status: 'on-track', expected, daysLeft, label: 'Dans les temps' };
}

export function daysLeftLabel(daysLeft: number | null): string {
  if (daysLeft === null) return '';
  if (daysLeft < 0) return `dépassée de ${-daysLeft} j`;
  if (daysLeft === 0) return "aujourd'hui";
  if (daysLeft === 1) return 'demain';
  return `dans ${daysLeft} j`;
}

/** Points de l'historique, triés, avec la progression actuelle ajoutée pour aujourd'hui. */
export function historySeries(snapshots: GoalSnapshot[], current: number, today: DayKey): { date: DayKey; value: number }[] {
  const map = new Map(snapshots.map((s) => [s.date, s.progress]));
  map.set(today, current);
  return [...map].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, value]) => ({ date, value }));
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','));
