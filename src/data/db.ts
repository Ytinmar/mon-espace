import Dexie, { type Table } from 'dexie';
import type { Category, Challenge, FocusSession, Folder, Goal, GoalSnapshot, Habit, HabitLog, JournalEntry, Note, Project, Review, Settings, Task, XpEvent } from './types';

/**
 * Base de données locale (IndexedDB), stockée uniquement sur l'appareil.
 * Toute évolution du schéma passe par une nouvelle `version()` : les données existantes sont conservées.
 */
export class AppDB extends Dexie {
  settings!: Table<Settings, string>;
  categories!: Table<Category, string>;
  tasks!: Table<Task, string>;
  habits!: Table<Habit, string>;
  habitLogs!: Table<HabitLog, string>;
  xp!: Table<XpEvent, string>;
  goals!: Table<Goal, string>;
  goalSnapshots!: Table<GoalSnapshot, string>;
  journal!: Table<JournalEntry, string>;
  reviews!: Table<Review, string>;
  focus!: Table<FocusSession, string>;
  projects!: Table<Project, string>;
  folders!: Table<Folder, string>;
  notes!: Table<Note, string>;
  challenges!: Table<Challenge, string>;

  constructor(name = 'mon-espace') {
    super(name);
    this.version(1).stores({
      settings: 'id',
      categories: 'id, order',
      tasks: 'id, date, status, categoryId',
      habits: 'id, order, archived',
      habitLogs: 'id, habitId, date, [habitId+date]',
      xp: 'key, date',
    });
    // v2 : objectifs (les données existantes sont conservées)
    this.version(2).stores({
      tasks: 'id, date, status, categoryId, goalId',
      goals: 'id, status, order',
      goalSnapshots: 'id, goalId, date',
    });
    // v3 : journal et bilans
    this.version(3).stores({
      journal: 'id, date',
      reviews: 'id, kind, from',
    });
    // v4 : séances de concentration
    this.version(4).stores({
      focus: 'id, date, taskId',
    });
    // v5 : projets, dossiers et notes
    this.version(5).stores({
      tasks: 'id, date, status, categoryId, goalId, projectId',
      focus: 'id, date, taskId, projectId',
      projects: 'id, status, order, goalId',
      folders: 'id, order',
      notes: 'id, updatedAt, folderId, projectId, goalId',
    });
    // v6 : défis personnels
    this.version(6).stores({
      challenges: 'id, start, end',
    });
  }
}

export const db = new AppDB();

/** Tables incluses dans les sauvegardes (à compléter quand de nouveaux modules arrivent). */
export const BACKUP_TABLES = ['settings', 'categories', 'tasks', 'habits', 'habitLogs', 'xp', 'goals', 'goalSnapshots', 'journal', 'reviews', 'focus', 'projects', 'folders', 'notes', 'challenges'] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];
