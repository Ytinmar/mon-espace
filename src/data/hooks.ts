import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { db } from './db';
import { DEFAULT_SETTINGS } from './defaults';
import type { Card, Category, Challenge, Course, Deck, Exam, Grade, Quiz, Semester, Folder, Goal, GoalSnapshot, Habit, HabitLog, FocusSession, JournalEntry, Note, Project, Review, Settings, Task, XpEvent } from './types';
import { todayKey } from '../domain/dates';

// Hooks « vivants » : l'écran se met à jour automatiquement à chaque modification de la base.

export function useSettings(): Settings {
  return useLiveQuery(() => db.settings.get('main'), [], undefined) ?? DEFAULT_SETTINGS;
}

export function useCategories(): Category[] {
  return useLiveQuery(() => db.categories.orderBy('order').toArray(), [], []);
}

export function useCategoryMap(): Map<string, Category> {
  const cats = useCategories();
  return useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats]);
}

export function useTasks(): Task[] | undefined {
  return useLiveQuery(() => db.tasks.toArray(), []);
}

export function useHabits(includeArchived = false): Habit[] | undefined {
  return useLiveQuery(async () => {
    const all = await db.habits.orderBy('order').toArray();
    return includeArchived ? all : all.filter((h) => !h.archived);
  }, [includeArchived]);
}

export function useHabitLogs(): HabitLog[] | undefined {
  return useLiveQuery(() => db.habitLogs.toArray(), []);
}

export function useXpEvents(): XpEvent[] | undefined {
  return useLiveQuery(() => db.xp.toArray(), []);
}

export function useTotalXp(): number {
  return useLiveQuery(async () => {
    let total = 0;
    await db.xp.each((e) => (total += e.amount));
    return total;
  }, [], 0);
}

export function useXpOn(day: string): number {
  return useLiveQuery(async () => {
    const rows = await db.xp.where('date').equals(day).toArray();
    return rows.reduce((s, e) => s + e.amount, 0);
  }, [day], 0);
}

/** Date du jour, qui change toute seule à minuit (et au retour sur l'app). */
export function useToday(): string {
  const [today, setToday] = useState(todayKey());
  useEffect(() => {
    const check = () => setToday((prev) => (prev === todayKey() ? prev : todayKey()));
    const id = window.setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return today;
}

/** Heure actuelle (minutes), rafraîchie chaque minute. */
export function useNowMinutes(): number {
  const get = () => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  };
  const [m, setM] = useState(get);
  useEffect(() => {
    const id = window.setInterval(() => setM(get()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return m;
}

export function useGoals(): Goal[] | undefined {
  return useLiveQuery(() => db.goals.orderBy('order').toArray(), []);
}

export function useGoalSnapshots(goalId: string): GoalSnapshot[] {
  return useLiveQuery(() => db.goalSnapshots.where('goalId').equals(goalId).sortBy('date'), [goalId], []);
}

/** Entrée de journal d'un jour : undefined = chargement, null = pas encore d'entrée. */
export function useJournalEntry(date: string): JournalEntry | null | undefined {
  // useLiveQuery renvoie l'ancien résultat le temps de charger le nouveau jour :
  // on vérifie la date pour ne jamais afficher (ni réécrire) l'entrée d'un autre jour.
  const r = useLiveQuery(async () => ({ date, entry: (await db.journal.get(date)) ?? null }), [date]);
  return r && r.date === date ? r.entry : undefined;
}

export function useJournal(): JournalEntry[] | undefined {
  return useLiveQuery(() => db.journal.orderBy('date').reverse().toArray(), []);
}

export function useReviews(): Review[] | undefined {
  return useLiveQuery(() => db.reviews.orderBy('from').reverse().toArray(), []);
}

export function useFocusSessions(): FocusSession[] | undefined {
  return useLiveQuery(() => db.focus.orderBy('date').reverse().toArray(), []);
}

export function useProjects(): Project[] | undefined {
  return useLiveQuery(() => db.projects.orderBy('order').toArray(), []);
}

export function useFolders(): Folder[] | undefined {
  return useLiveQuery(() => db.folders.orderBy('order').toArray(), []);
}

/** Toutes les notes, de la plus récemment modifiée à la plus ancienne. */
export function useNotes(): Note[] | undefined {
  return useLiveQuery(() => db.notes.orderBy('updatedAt').reverse().toArray(), []);
}

export function useChallenges(): Challenge[] | undefined {
  return useLiveQuery(() => db.challenges.orderBy('end').toArray(), []);
}

export function useExams(): Exam[] | undefined {
  return useLiveQuery(() => db.exams.toArray(), []);
}

export function useDecks(): Deck[] | undefined {
  return useLiveQuery(() => db.decks.toArray(), []);
}

export function useCards(): Card[] | undefined {
  return useLiveQuery(() => db.cards.toArray(), []);
}

export function useSemesters(): Semester[] | undefined {
  return useLiveQuery(() => db.semesters.orderBy('order').toArray(), []);
}

export function useCourses(): Course[] | undefined {
  return useLiveQuery(() => db.courses.toArray(), []);
}

export function useGrades(): Grade[] | undefined {
  return useLiveQuery(() => db.grades.toArray(), []);
}

export function useQuizzes(): Quiz[] | undefined {
  return useLiveQuery(() => db.quizzes.orderBy('date').reverse().toArray(), []);
}
