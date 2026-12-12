import { describe, expect, it } from 'vitest';
import type { Card, Course, Grade, Semester } from '../data/types';
import { courseResult, fmtNote, mention, neededText, on20, parseNote, semesterResult } from './grades';
import { buildQuiz, scoreOn20, shuffle } from './quiz';

const sem: Semester = { id: 's', name: 'S1', target: 10, order: 0, createdAt: 1, updatedAt: 1 };
const course = (id: string, coef: number, target?: number): Course => ({ id, semesterId: 's', name: id, coef, target, color: '#000', order: 0, createdAt: 1, updatedAt: 1 });
let n = 0;
const grade = (courseId: string, value: number | undefined, coef = 1, outOf = 20): Grade => ({ id: `g${n++}`, courseId, label: 'x', value, outOf, coef, createdAt: 1, updatedAt: 1 });

describe('notes', () => {
  it('lit les notes à la française', () => {
    expect(parseNote('12,5')).toBe(12.5);
    expect(parseNote(' 8 ')).toBe(8);
    expect(parseNote('')).toBeUndefined();
    expect(parseNote('abc')).toBeUndefined();
    expect(fmtNote(12.456)).toBe('12,46');
    expect(fmtNote(14)).toBe('14');
  });
  it('ramène sur 20', () => {
    expect(on20({ value: 7, outOf: 10 })).toBe(14);
    expect(on20({ value: undefined, outOf: 20 })).toBeUndefined();
  });
  it('moyenne d’une matière pondérée par les coefficients', () => {
    const c = course('maths', 3);
    const r = courseResult(c, [grade('maths', 8, 1), grade('maths', 14, 2), grade('autre', 0)], 10);
    expect(r.average).toBe(12);
    expect(r.needed).toBeNull();
  });
  it('note nécessaire à l’examen à venir', () => {
    const c = course('maths', 3);
    // 8 (coef 1) + examen coef 2 à venir, objectif 10 → (10×3 − 8) / 2 = 11
    const r = courseResult(c, [grade('maths', 8, 1), grade('maths', undefined, 2)], 10);
    expect(r.needed).toEqual({ kind: 'possible', value: 11 });
    expect(neededText(r.needed, 10)).toContain('11/20');
    // déjà assuré
    expect(courseResult(c, [grade('maths', 20, 3), grade('maths', undefined, 1)], 10).needed).toEqual({ kind: 'secured' });
    // impossible
    const imp = courseResult(course('m', 1, 16), [grade('m', 2, 3), grade('m', undefined, 1)], 10).needed;
    expect(imp?.kind).toBe('impossible');
  });
  it('moyenne du semestre et note à viser partout', () => {
    const courses = [course('a', 2), course('b', 1)];
    const grades = [grade('a', 12), grade('b', 6, 1), grade('b', undefined, 1)];
    const r = semesterResult(sem, courses, grades);
    expect(r.average).toBe(10); // (12×2 + 6×1)/3
    // final = (2×12 + 1×(6+x)/2)/3 = 10 → x = 6
    expect(r.needed).toEqual({ kind: 'possible', value: 6 });
    expect(r.credits).toEqual({ validated: 2, total: 3 });
  });
  it('mentions', () => {
    expect(mention(16.2)).toBe('Très bien');
    expect(mention(12)).toBe('Assez bien');
    expect(mention(9.99)).toBeNull();
  });
});

const card = (id: string, deckId: string, back: string): Card => ({ id, deckId, front: `Q${id}`, back, due: '2026-12-12', interval: 0, ease: 2.5, reps: 0, lapses: 0, createdAt: 1, updatedAt: 1 });
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe('examen blanc', () => {
  it('mélange sans perdre d’élément', () => {
    expect(shuffle([1, 2, 3, 4, 5], rnd).sort()).toEqual([1, 2, 3, 4, 5]);
  });
  it('QCM : la bonne réponse + 3 mauvais choix différents tirés des autres fiches', () => {
    const cards = ['A', 'B', 'C', 'D', 'E'].map((b, i) => card(`${i}`, 'd', b));
    const q = buildQuiz(cards, 3, 'mcq', cards, rnd);
    expect(q).toHaveLength(3);
    for (const x of q) {
      expect(x.options).toHaveLength(4);
      expect(x.options).toContain(x.card.back);
      expect(new Set(x.options).size).toBe(4);
    }
  });
  it('pas assez de réponses différentes → réponse libre', () => {
    const cards = [card('1', 'd', 'A'), card('2', 'd', 'a'), card('3', 'd', 'B')];
    expect(buildQuiz(cards, 0, 'mcq', cards, rnd).every((x) => !x.options)).toBe(true);
    // complète avec les autres paquets
    const pool = [...cards, card('4', 'e', 'C'), card('5', 'e', 'D')];
    expect(buildQuiz(cards, 0, 'mcq', pool, rnd).every((x) => x.options?.length === 4)).toBe(true);
  });
  it('mode libre et nombre de questions', () => {
    const cards = ['A', 'B', 'C', 'D', 'E'].map((b, i) => card(`${i}`, 'd', b));
    expect(buildQuiz(cards, 0, 'free', cards, rnd)).toHaveLength(5);
    expect(buildQuiz(cards, 10, 'free', cards, rnd).every((x) => !x.options)).toBe(true);
  });
  it('score sur 20', () => {
    expect(scoreOn20(7, 10)).toBe(14);
    expect(scoreOn20(2, 3)).toBe(13.3);
    expect(scoreOn20(0, 0)).toBe(0);
  });
});
