import { describe, expect, it } from 'vitest';
import type { Card, Course, Deck, Exam, FocusSession, Grade, Quiz, Semester, Task } from '../data/types';
import { mentions, subjectKey, subjectSummaries, type SubjectData } from './subjects';

const T = '2026-12-12';
const exam = (id: string, subject: string, date: string): Exam => ({ id, subject, date, color: '#111', createdAt: 1, updatedAt: 1 });
const task = (id: string, title: string, p: Partial<Task> = {}): Task => ({ id, kind: 'task', title, duration: 30, priority: 2, subtasks: [], status: 'todo', doneDates: [], skipDates: [], postponedCount: 0, createdAt: 1, updatedAt: 1, ...p } as Task);
const session = (date: string, minutes: number, p: Partial<FocusSession> = {}): FocusSession => ({ id: Math.random().toString(36), date, start: 0, end: 0, plannedMin: 25, minutes, completed: true, ...p });
const deck = (id: string, name: string, examId?: string): Deck => ({ id, name, color: '#222', examId, newPerDay: 20, createdAt: 1, updatedAt: 1 });
const card = (deckId: string, p: Partial<Card> = {}): Card => ({ id: Math.random().toString(36), deckId, front: 'q', back: 'r', due: T, interval: 0, ease: 2.5, reps: 0, lapses: 0, createdAt: 1, updatedAt: 1, ...p });
const empty: SubjectData = { exams: [], semesters: [], courses: [], grades: [], decks: [], cards: [], tasks: [], sessions: [], quizzes: [] };

describe('bilan par matière', () => {
  it('compare les noms sans accents ni majuscules, en mots entiers', () => {
    expect(subjectKey(' Économie  Générale ')).toBe('economie generale');
    expect(mentions('Réviser économie générale (1/5)', 'economie generale')).toBe(true);
    expect(mentions('Partiel', 'art')).toBe(false);
    expect(mentions('Histoire de l’art', 'art')).toBe(true);
  });

  it('rassemble Focus, plan, fiches, examens blancs et moyenne', () => {
    const sem: Semester = { id: 's', name: 'S1', target: 10, order: 0, createdAt: 1, updatedAt: 1 };
    const course: Course = { id: 'c', semesterId: 's', name: 'droit civil', coef: 3, color: '#333', order: 0, createdAt: 1, updatedAt: 1 };
    const grades: Grade[] = [{ id: 'g', courseId: 'c', label: 'TD', value: 14, outOf: 20, coef: 1, createdAt: 1, updatedAt: 1 }];
    const quiz: Quiz = { id: 'q', date: '2026-12-10', deckIds: ['d1', 'x'], mode: 'mcq', total: 20, correct: 12, seconds: 60, missed: [], byDeck: [{ deckId: 'd1', total: 10, correct: 8 }, { deckId: 'x', total: 10, correct: 4 }], createdAt: 1, updatedAt: 1 };
    const r = subjectSummaries(
      {
        ...empty,
        exams: [exam('e', 'Droit civil', '2026-12-20')],
        semesters: [sem],
        courses: [course],
        grades,
        decks: [deck('d1', 'Fiches', 'e'), deck('d2', 'Droit civil ch. 2'), deck('x', 'Anglais')],
        cards: [card('d1', { interval: 30, reps: 5, lastReview: '2026-12-01', lapses: 2 }), card('d2')],
        tasks: [task('t1', 'Réviser Droit civil (1/2)', { examId: 'e', status: 'done' }), task('t2', 'Réviser Droit civil (2/2)', { examId: 'e' })],
        sessions: [session('2026-12-11', 40, { taskId: 't1' }), session('2026-11-01', 30, { taskTitle: 'lire droit civil' }), session('2026-12-11', 50, { taskTitle: 'Anglais' })],
        quizzes: [quiz],
      },
      T,
      7,
    );
    expect(r).toHaveLength(1);
    const s = r[0];
    expect(s.name).toBe('Droit civil');
    expect(s.daysLeft).toBe(8);
    expect(s.focusMin).toBe(40);
    expect(s.plan).toEqual({ done: 1, total: 2 });
    expect(s.cards).toMatchObject({ total: 2, mature: 1, fresh: 1, lapses: 2 });
    expect(s.quiz).toEqual({ count: 1, last: 16, average: 16 });
    expect(s.average).toBe(14);
    expect(s.lastActivity).toBe('2026-12-11');
    expect(s.neglected).toBe(false);
    // sur toute la période : les 30 min de novembre comptent aussi
    expect(subjectSummaries({ ...empty, exams: [exam('e', 'Droit civil', '2026-12-20')], sessions: [session('2026-11-01', 30, { taskTitle: 'droit civil' })] }, T, 0)[0].focusMin).toBe(30);
  });

  it('signale une matière délaissée avant l’examen, en tête de liste', () => {
    const r = subjectSummaries(
      {
        ...empty,
        exams: [exam('a', 'Anglais', '2026-12-15'), exam('b', 'Maths', '2026-12-30'), exam('c', 'Histoire', '2027-03-01')],
        sessions: [session('2026-12-11', 25, { taskTitle: 'Anglais' }), session('2026-12-01', 25, { taskTitle: 'Maths' })],
      },
      T,
      30,
    );
    expect(r.map((s) => [s.name, s.neglected])).toEqual([
      ['Maths', true],
      ['Anglais', false],
      ['Histoire', false], // examen dans plus de 30 jours
    ]);
  });
});
