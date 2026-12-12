import { describe, expect, it } from 'vitest';
import type { Exam, RevisionPlan, Task } from '../data/types';
import { availableDays, countdown, distribute, examProgress, previewPlan, suggestedSessions } from './exams';

const exam = (p: Partial<Exam> = {}): Exam => ({ id: 'e1', subject: 'Droit civil', date: '2026-12-21', color: '#2f6fed', createdAt: 1, updatedAt: 1, ...p });
const plan = (p: Partial<RevisionPlan> = {}): RevisionPlan => ({ from: '2026-12-12', sessions: 4, duration: 60, restDays: [], maxPerDay: 2, ...p });
const task = (id: string, date: string, status: Task['status'] = 'todo'): Task => ({ id, kind: 'task', title: 'Réviser', date, duration: 60, priority: 0, subtasks: [], status, doneDates: [], skipDates: [], postponedCount: 0, examId: 'e1', createdAt: 1, updatedAt: 1 });

describe('examens', () => {
  it('compte à rebours', () => {
    expect(countdown('2026-12-21', '2026-12-12')).toMatchObject({ days: 9, short: 'J-9', label: 'Dans 9 jours' });
    expect(countdown('2026-12-13', '2026-12-12').label).toBe('Demain');
    expect(countdown('2026-12-12', '2026-12-12').short).toBe('Jour J');
    expect(countdown('2026-12-10', '2026-12-12').label).toBe('Passé');
  });
  it("jours disponibles : jusqu'à la veille, sans les jours de repos, jamais avant aujourd'hui", () => {
    const d = availableDays(plan({ from: '2026-12-01', restDays: [6] }), '2026-12-21', '2026-12-12'); // 21 = lundi ; dimanche exclu
    expect(d[0]).toBe('2026-12-12');
    expect(d.at(-1)).toBe('2026-12-19'); // le 20 est un dimanche
    expect(d).not.toContain('2026-12-13'); // dimanche
    expect(d).not.toContain('2026-12-21');
  });
  it('répartition régulière, la dernière séance la veille', () => {
    const days = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    expect(distribute(4, days, 1).map((s) => s.day)).toEqual(['b', 'd', 'f', 'h']);
    expect(distribute(1, days, 1).map((s) => s.day)).toEqual(['h']);
    expect(distribute(8, days, 1).length).toBe(8);
  });
  it("plus de séances que de jours : les derniers jours en ont plus, dans la limite par jour", () => {
    expect(distribute(5, ['a', 'b', 'c'], 2)).toEqual([{ day: 'a', count: 1 }, { day: 'b', count: 2 }, { day: 'c', count: 2 }]);
    expect(distribute(10, ['a', 'b'], 2).reduce((n, s) => n + s.count, 0)).toBe(4); // plafonné
    expect(distribute(3, [], 2)).toEqual([]);
  });
  it('mise à jour du plan : les séances faites sont gardées', () => {
    const tasks = [task('t1', '2026-12-10', 'done'), task('t2', '2026-12-11'), task('t3', '2026-12-15')];
    const p = previewPlan(exam(), plan({ sessions: 4 }), tasks, '2026-12-12');
    expect(p).toMatchObject({ done: 1, wanted: 3, planned: 3, days: 9 });
  });
  it('progression : faites, en retard, après un examen avancé, prochaine séance', () => {
    const tasks = [task('t1', '2026-12-10', 'done'), task('t2', '2026-12-11'), task('t3', '2026-12-15'), task('t4', '2026-12-22')];
    const p = examProgress(exam(), tasks, [{ id: 's', date: '2026-12-10', start: 0, end: 0, plannedMin: 25, minutes: 50, completed: true, taskId: 't1' }], '2026-12-12');
    expect(p).toMatchObject({ total: 4, done: 1, late: 1, afterExam: 1, focusMin: 50 });
    expect(p.next?.id).toBe('t3');
  });
  it('nombre de séances proposé', () => {
    expect(suggestedSessions('2026-12-21', '2026-12-12')).toBe(5);
    expect(suggestedSessions('2026-12-12', '2026-12-12')).toBe(1);
    expect(suggestedSessions('2027-06-01', '2026-12-12')).toBe(20);
  });
});

describe('examens (suite)', () => {
  it("séance déjà faite aujourd'hui : la suite commence demain", () => {
    const tasks = [task('t1', '2026-12-12', 'done')];
    const p = previewPlan(exam(), plan({ sessions: 3 }), tasks, '2026-12-12');
    expect(p.slots.map((s) => s.day)).not.toContain('2026-12-12');
    expect(p.planned).toBe(2);
  });
});
