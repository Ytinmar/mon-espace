// Modèle de données de l'application.
// Toutes les dates « jour » sont au format local YYYY-MM-DD ; les heures au format HH:mm.

export type ID = string;
export type DayKey = string; // YYYY-MM-DD (date locale)

export interface Category {
  id: ID;
  name: string;
  color: string;
  order: number;
  createdAt: number;
  updatedAt: number;
}

/** Récurrence simple. byDay : 0 = lundi … 6 = dimanche. */
export interface Repeat {
  freq: 'daily' | 'weekly' | 'monthly';
  interval: number;
  byDay?: number[];
  until?: DayKey;
}

export interface Subtask {
  id: ID;
  title: string;
  done: boolean;
}

export type Priority = 0 | 1 | 2 | 3; // aucune, basse, moyenne, haute

/**
 * Élément du planning.
 * - kind 'event' : activité à horaire précis qu'on ne « coche » pas (cours, rendez-vous).
 * - kind 'task'  : chose à faire, avec ou sans horaire, qu'on coche.
 * Sans `date` : la tâche est dans « À planifier ».
 */
export interface Task {
  id: ID;
  kind: 'event' | 'task';
  title: string;
  notes?: string;
  date?: DayKey;
  start?: string; // HH:mm — présent = horaire fixe
  duration: number; // minutes
  dueDate?: DayKey; // échéance
  priority: Priority;
  categoryId?: ID;
  subtasks: Subtask[];
  repeat?: Repeat;
  status: 'todo' | 'done' | 'abandoned'; // tâches non récurrentes
  doneAt?: number;
  doneDates: DayKey[]; // tâches récurrentes : occurrences terminées
  skipDates: DayKey[]; // tâches récurrentes : occurrences abandonnées
  postponedCount: number;
  createdAt: number;
  updatedAt: number;
}

export type HabitSchedule =
  | { kind: 'daily' }
  | { kind: 'days'; days: number[] } // jours précis (0 = lundi)
  | { kind: 'weekly'; times: number }; // N fois par semaine, jours libres

export interface Habit {
  id: ID;
  name: string;
  description?: string;
  categoryId?: ID;
  color: string;
  type: 'check' | 'count';
  target: number; // 1 pour une validation simple
  unit?: string;
  schedule: HabitSchedule;
  startDate: DayKey;
  archived: boolean;
  order: number;
  createdAt: number;
  updatedAt: number;
}

export interface HabitLog {
  id: ID; // `${habitId}:${date}`
  habitId: ID;
  date: DayKey;
  value: number;
  updatedAt: number;
}

export interface XpEvent {
  key: string; // identifiant unique de l'action (permet d'annuler proprement)
  date: DayKey;
  amount: number;
  label: string;
  createdAt: number;
}

export interface Settings {
  id: 'main';
  name: string;
  theme: 'system' | 'light' | 'dark';
  accent: string;
  secondary: string;
  dayStart: string; // HH:mm
  dayEnd: string;
  restDates: DayKey[]; // jours de repos : aucune habitude n'y est attendue
  lastExportAt?: number;
  dashboard: DashboardBlock[];
}

export type DashboardBlockId = 'progress' | 'overdue' | 'schedule' | 'habits' | 'flexible' | 'inbox' | 'level';
export interface DashboardBlock {
  id: DashboardBlockId;
  visible: boolean;
}
