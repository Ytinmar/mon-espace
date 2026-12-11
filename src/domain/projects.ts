import type { DayKey, Project, ProjectStatus, Task } from '../data/types';
import { diffDays } from './dates';

export const STATUS_LABELS: Record<ProjectStatus, string> = {
  active: 'En cours',
  paused: 'En pause',
  done: 'Terminé',
};

export interface ProjectProgress {
  done: number;
  total: number;
  value: number; // 0..1
}

/**
 * Avancement d'un projet : tâches terminées / tâches du projet.
 * Les tâches abandonnées et les tâches récurrentes (sans fin) ne comptent pas.
 */
export function projectProgress(tasks: Task[]): ProjectProgress {
  const counted = tasks.filter((t) => t.kind === 'task' && !t.repeat && t.status !== 'abandoned');
  const done = counted.filter((t) => t.status === 'done').length;
  return { done, total: counted.length, value: counted.length ? done / counted.length : 0 };
}

export function projectTasks(tasks: Task[], projectId: string): Task[] {
  return tasks.filter((t) => t.projectId === projectId);
}

/** Tâches restantes : d'abord celles en retard / datées (par date), puis par priorité. */
export function remainingTasks(tasks: Task[]): Task[] {
  return tasks
    .filter((t) => t.kind === 'task' && (t.repeat ? true : t.status === 'todo'))
    .sort(
      (a, b) =>
        (a.date ?? '9999').localeCompare(b.date ?? '9999') ||
        b.priority - a.priority ||
        (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') ||
        a.createdAt - b.createdAt,
    );
}

/** Prochaine chose à faire dans le projet (pas de tâche récurrente : elle n'est jamais « la prochaine étape »). */
export function nextTask(tasks: Task[]): Task | undefined {
  return remainingTasks(tasks).find((t) => !t.repeat);
}

/** Classement : date limite la plus proche, puis ordre de création. */
export function sortProjects(projects: Project[], status: ProjectStatus = 'active'): Project[] {
  return projects
    .filter((p) => p.status === status)
    .sort((a, b) =>
      status === 'done'
        ? (b.doneAt ?? 0) - (a.doneAt ?? 0)
        : (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.order - b.order,
    );
}

export function daysLeft(p: Project, today: DayKey): number | null {
  return p.deadline ? diffDays(today, p.deadline) : null;
}

/** Projet avec une date limite proche (≤ 7 j) ou dépassée et des tâches restantes. */
export function isUrgent(p: Project, progress: ProjectProgress, today: DayKey): boolean {
  const d = daysLeft(p, today);
  return p.status === 'active' && d !== null && d <= 7 && progress.value < 1;
}
