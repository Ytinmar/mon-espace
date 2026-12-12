import type { Card, Course, DayKey, Deck, Exam, FocusSession, Grade, Quiz, Semester, Task } from '../data/types';
import { addDays, diffDays, toKey } from './dates';
import { deckStats } from './cards';
import { courseResult } from './grades';
import { revisionTasks } from './exams';

// Bilan par matière : relie examens, matières (notes), paquets de fiches, tâches et séances Focus par le nom de la matière.

/** « Droit Civil » → « droit civil » (sans accents ni majuscules). */
export const subjectKey = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Le texte contient-il la matière comme mot(s) entier(s) ? (« Art » ne correspond pas à « Partiel ») */
export function mentions(text: string | undefined, key: string): boolean {
  if (!text || !key) return false;
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${esc}($|[^a-z0-9])`).test(subjectKey(text));
}

export type Period = 7 | 30 | 0; // 0 = depuis le début

export interface SubjectSummary {
  key: string;
  name: string;
  color: string;
  exam?: Exam; // prochain examen
  daysLeft?: number;
  focusMin: number; // sur la période
  plan: { done: number; total: number }; // séances de révision du plan (examens à venir)
  cards: { total: number; mature: number; learning: number; fresh: number; due: number; lapses: number };
  quiz: { count: number; last?: number; average?: number }; // sur 20, sur la période
  average: number | null; // moyenne de la matière (notes)
  lastActivity?: DayKey;
  neglected: boolean;
  deckIds: string[];
  nextTask?: Task; // prochaine séance du plan de révision
}

export interface SubjectData {
  exams: Exam[];
  semesters: Semester[];
  courses: Course[];
  grades: Grade[];
  decks: Deck[];
  cards: Card[];
  tasks: Task[];
  sessions: FocusSession[];
  quizzes: Quiz[];
}

const NEGLECT_EXAM_DAYS = 30;
const NEGLECT_IDLE_DAYS = 7;

export function subjectSummaries(d: SubjectData, today: DayKey, period: Period): SubjectSummary[] {
  // 1. la liste des matières : examens + matières des notes
  const names = new Map<string, { name: string; color: string }>();
  for (const e of [...d.exams].sort((a, b) => b.date.localeCompare(a.date))) {
    const k = subjectKey(e.subject);
    if (k && !names.has(k)) names.set(k, { name: e.subject.trim(), color: e.color });
  }
  for (const c of d.courses) {
    const k = subjectKey(c.name);
    if (k && !names.has(k)) names.set(k, { name: c.name.trim(), color: c.color });
  }
  const from = period ? addDays(today, -(period - 1)) : '';
  const semOrder = new Map(d.semesters.map((s) => [s.id, s]));

  return [...names.entries()]
    .map(([key, { name, color }]) => {
      const exams = d.exams.filter((e) => subjectKey(e.subject) === key);
      const examIds = new Set(exams.map((e) => e.id));
      const upcoming = exams.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
      const exam = upcoming[0];

      const tasks = d.tasks.filter((t) => (t.examId && examIds.has(t.examId)) || (t.kind === 'task' && mentions(t.title, key)));
      const taskIds = new Set(tasks.map((t) => t.id));
      const sessions = d.sessions.filter((s) => (s.taskId && taskIds.has(s.taskId)) || mentions(s.taskTitle, key));
      const decks = d.decks.filter((dk) => (dk.examId && examIds.has(dk.examId)) || mentions(dk.name, key));
      const deckIds = new Set(decks.map((dk) => dk.id));
      const cards = d.cards.filter((c) => deckIds.has(c.deckId));

      const cardStats = { total: 0, mature: 0, learning: 0, fresh: 0, due: 0, lapses: 0 };
      for (const dk of decks) {
        const s = deckStats(dk, d.cards, today);
        cardStats.total += s.total;
        cardStats.mature += s.mature;
        cardStats.learning += s.learning;
        cardStats.fresh += s.fresh;
        cardStats.due += s.dueNow;
      }
      cardStats.lapses = cards.reduce((n, c) => n + c.lapses, 0);

      // examens blancs : score sur les questions des paquets de la matière
      const quizScores = d.quizzes
        .filter((q) => q.date >= from)
        .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
        .map((q) => {
          const parts = (q.byDeck ?? []).filter((p) => deckIds.has(p.deckId));
          const total = parts.reduce((n, p) => n + p.total, 0);
          return total ? { date: q.date, score: (parts.reduce((n, p) => n + p.correct, 0) / total) * 20 } : null;
        })
        .filter((x): x is { date: DayKey; score: number } => x !== null);

      const todo = upcoming.flatMap((e) => revisionTasks(e, d.tasks)).filter((t) => t.status === 'todo');
      const nextTask = todo.find((t) => !t.date || t.date >= today) ?? todo[0];
      const plan = upcoming.reduce(
        (acc, e) => {
          const list = revisionTasks(e, d.tasks).filter((t) => t.status !== 'abandoned');
          return { done: acc.done + list.filter((t) => t.status === 'done').length, total: acc.total + list.length };
        },
        { done: 0, total: 0 },
      );

      // moyenne : la matière du semestre le plus récent
      const course = d.courses
        .filter((c) => subjectKey(c.name) === key)
        .sort((a, b) => (semOrder.get(b.semesterId)?.order ?? 0) - (semOrder.get(a.semesterId)?.order ?? 0))[0];
      const average = course ? courseResult(course, d.grades, semOrder.get(course.semesterId)?.target ?? 10).average : null;

      // dernière activité de révision
      const days: DayKey[] = [
        ...sessions.map((s) => s.date),
        ...cards.map((c) => c.lastReview).filter((x): x is DayKey => !!x),
        ...d.quizzes.filter((q) => q.deckIds.some((id) => deckIds.has(id))).map((q) => q.date),
        ...tasks.filter((t) => t.status === 'done' && t.doneAt).map((t) => toKey(new Date(t.doneAt!))),
      ];
      const lastActivity = days.length ? days.reduce((a, b) => (a > b ? a : b)) : undefined;
      const daysLeft = exam ? diffDays(today, exam.date) : undefined;
      const idle = lastActivity ? diffDays(lastActivity, today) : Infinity;
      const neglected = daysLeft !== undefined && daysLeft <= NEGLECT_EXAM_DAYS && idle >= NEGLECT_IDLE_DAYS;

      return {
        key,
        name,
        color,
        exam,
        daysLeft,
        focusMin: sessions.filter((s) => s.date >= from).reduce((n, s) => n + s.minutes, 0),
        plan,
        cards: cardStats,
        quiz: {
          count: quizScores.length,
          last: quizScores.length ? quizScores[quizScores.length - 1].score : undefined,
          average: quizScores.length ? quizScores.reduce((n, q) => n + q.score, 0) / quizScores.length : undefined,
        },
        average,
        lastActivity,
        neglected,
        deckIds: [...deckIds],
        nextTask,
      } satisfies SubjectSummary;
    })
    .sort(
      (a, b) =>
        Number(b.neglected) - Number(a.neglected) ||
        (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) ||
        a.name.localeCompare(b.name, 'fr'),
    );
}
