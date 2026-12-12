import Dexie, { type DBCore, type DBCoreMutateRequest, type DBCoreTable, type Middleware, type Table } from 'dexie';
import { sharedSettings, stable, type Tombstone } from './syncCore';
import type { Card, Category, Challenge, Course, Deck, Exam, Grade, Quiz, Semester, FocusSession, Folder, Goal, GoalSnapshot, Habit, HabitLog, JournalEntry, Note, Project, Review, Settings, Task, XpEvent } from './types';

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
  exams!: Table<Exam, string>;
  decks!: Table<Deck, string>;
  cards!: Table<Card, string>;
  semesters!: Table<Semester, string>;
  courses!: Table<Course, string>;
  grades!: Table<Grade, string>;
  quizzes!: Table<Quiz, string>;
  tombstones!: Table<Tombstone, string>;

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
    // v7 : synchronisation entre appareils (traces des suppressions)
    this.version(7).stores({
      tombstones: 'key, at',
    });
    // v8 : examens et plans de révision
    this.version(8).stores({
      tasks: 'id, date, status, categoryId, goalId, projectId, examId',
      exams: 'id, date',
    });
    // v9 : fiches de révision
    this.version(9).stores({
      decks: 'id, examId',
      cards: 'id, deckId, due',
    });
    // v10 : notes et moyennes, examens blancs
    this.version(10).stores({
      semesters: 'id, order',
      courses: 'id, semesterId',
      grades: 'id, courseId',
      quizzes: 'id, date',
    });
    this.use(syncMiddleware);
  }
}

// ---------- Suivi des modifications pour la synchronisation ----------

let localChangeListener: () => void = () => {};
/** Appelée après chaque modification faite sur cet appareil (pas lors de l'application des données d'un autre appareil). */
export function onLocalChange(fn: () => void) {
  localChangeListener = fn;
}

/** Marque une transaction comme « données reçues d'un autre appareil » : ni horodatage, ni trace de suppression. */
export function markRemote(idbtrans: unknown) {
  (idbtrans as { __remote?: boolean }).__remote = true;
}
const isRemote = (trans: unknown) => !!(trans as { __remote?: boolean }).__remote;

const withoutStamp = (v: Record<string, unknown>) => {
  const { _m, ...rest } = v;
  void _m;
  return rest;
};

/**
 * Couche ajoutée sous toutes les écritures de l'app :
 * - chaque élément écrit reçoit l'heure de modification `_m` ;
 * - chaque suppression laisse une trace datée dans `tombstones` ;
 * - les réglages ne sont « modifiés » que si un réglage partagé change (pas le minuteur en cours, par exemple).
 */
const syncMiddleware: Middleware<DBCore> = {
  stack: 'dbcore',
  name: 'sync',
  create(down) {
    return {
      ...down,
      transaction(stores, mode, options) {
        const add = mode === 'readwrite' && stores.some((s) => SYNCED.has(s)) && !stores.includes('tombstones');
        return down.transaction(add ? [...stores, 'tombstones'] : stores, mode, options);
      },
      table(name) {
        const t = down.table(name);
        if (!SYNCED.has(name)) return t;
        const pk = t.schema.primaryKey;
        const tombs = (keys: unknown[], trans: DBCoreMutateRequest['trans']) => {
          const at = Date.now();
          return down.table('tombstones').mutate({
            type: 'put',
            trans,
            values: keys.map((k) => ({ key: `${name}:${String(k)}`, table: name, id: String(k), at })),
          });
        };
        const table: DBCoreTable = {
          ...t,
          async mutate(req) {
            if (isRemote(req.trans)) return t.mutate(req);
            if (req.type === 'add' || req.type === 'put') {
              const now = Date.now();
              let changed = name !== 'settings';
              let values: Record<string, unknown>[];
              if (name === 'settings') {
                values = [];
                for (const v of req.values as Record<string, unknown>[]) {
                  const old = (await t.get({ trans: req.trans, key: v.id })) as Record<string, unknown> | undefined;
                  const same = !!old && stable(sharedSettings(withoutStamp(old))) === stable(sharedSettings(withoutStamp(v)));
                  values.push({ ...v, _m: same ? old!._m : now });
                  if (!same) changed = true;
                }
              } else values = (req.values as Record<string, unknown>[]).map((v) => ({ ...v, _m: now }));
              const res = await t.mutate({ ...req, values } as DBCoreMutateRequest);
              if (changed) localChangeListener();
              return res;
            }
            // suppressions : on ne garde une trace que des éléments qui existaient
            let keys: unknown[];
            if (req.type === 'delete') keys = req.keys;
            else keys = (await t.query({ trans: req.trans, values: false, query: { index: pk, range: req.range } })).result;
            const existing = keys.length ? await t.getMany({ trans: req.trans, keys }) : [];
            const gone = keys.filter((_, i) => existing[i] !== undefined);
            const res = await t.mutate(req);
            if (gone.length) {
              await tombs(gone, req.trans);
              localChangeListener();
            }
            return res;
          },
        };
        return table;
      },
    };
  },
};

export const db = new AppDB();

/** Tables incluses dans les sauvegardes (à compléter quand de nouveaux modules arrivent). */
export const BACKUP_TABLES = ['settings', 'categories', 'tasks', 'habits', 'habitLogs', 'xp', 'goals', 'goalSnapshots', 'journal', 'reviews', 'focus', 'projects', 'folders', 'notes', 'challenges', 'exams', 'decks', 'cards', 'semesters', 'courses', 'grades', 'quizzes'] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];

/** Tables synchronisées entre appareils (les mêmes que la sauvegarde). */
export const SYNC_TABLES = BACKUP_TABLES;
const SYNCED = new Set<string>(BACKUP_TABLES);
