import Dexie, { type Table } from 'dexie';
import type { Category, Habit, HabitLog, Settings, Task, XpEvent } from './types';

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
  }
}

export const db = new AppDB();

/** Tables incluses dans les sauvegardes (à compléter quand de nouveaux modules arrivent). */
export const BACKUP_TABLES = ['settings', 'categories', 'tasks', 'habits', 'habitLogs', 'xp'] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];
