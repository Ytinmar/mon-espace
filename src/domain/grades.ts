import type { Course, Grade, Semester } from '../data/types';

// Notes et moyennes (tout est ramené sur 20). Sans React ni base de données.

/** Note ramenée sur 20. */
export const on20 = (g: Pick<Grade, 'value' | 'outOf'>) => (g.value === undefined ? undefined : (g.value / (g.outOf || 20)) * 20);

/** « 12,5 » ou « 12.5 » → 12.5 ; vide ou illisible → undefined. */
export function parseNote(s: string): number | undefined {
  const t = s.trim().replace(',', '.');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/** 12.456 → « 12,46 » */
export const fmtNote = (n: number, digits = 2) => n.toLocaleString('fr-FR', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

export interface CourseResult {
  average: number | null; // moyenne des notes déjà obtenues
  done: number; // somme des coefficients notés
  pending: number; // somme des coefficients à venir
  sum: number; // Σ note×coef (sur 20)
  target: number;
  /** note à obtenir (la même partout) sur les notes à venir pour atteindre l'objectif */
  needed: Needed | null;
}

export type Needed = { kind: 'secured' } | { kind: 'possible'; value: number } | { kind: 'impossible'; value: number };

function needed(target: number, sum: number, done: number, pending: number): Needed | null {
  if (pending <= 0) return null;
  const v = (target * (done + pending) - sum) / pending;
  if (v <= 0) return { kind: 'secured' };
  if (v > 20) return { kind: 'impossible', value: v };
  return { kind: 'possible', value: v };
}

export function courseResult(course: Course, grades: Grade[], semesterTarget: number): CourseResult {
  const mine = grades.filter((g) => g.courseId === course.id && g.coef > 0);
  let sum = 0;
  let done = 0;
  let pending = 0;
  for (const g of mine) {
    const n = on20(g);
    if (n === undefined) pending += g.coef;
    else {
      sum += n * g.coef;
      done += g.coef;
    }
  }
  const target = course.target ?? semesterTarget;
  return { average: done ? sum / done : null, done, pending, sum, target, needed: needed(target, sum, done, pending) };
}

export interface SemesterResult {
  average: number | null; // moyenne générale actuelle (matières notées)
  courses: Map<string, CourseResult>;
  /** moyenne à obtenir (la même sur toutes les notes à venir du semestre) pour atteindre l'objectif */
  needed: Needed | null;
  credits: { validated: number; total: number }; // coefficients des matières déjà ≥ objectif (toutes notes connues)
}

export function semesterResult(semester: Semester, courses: Course[], grades: Grade[]): SemesterResult {
  const mine = courses.filter((c) => c.semesterId === semester.id);
  const results = new Map(mine.map((c) => [c.id, courseResult(c, grades, semester.target)]));
  // moyenne actuelle : matières ayant au moins une note
  let num = 0;
  let den = 0;
  // moyenne finale en fonction de x (note sur toutes les notes à venir) : A + B·x, sur W
  let A = 0;
  let B = 0;
  let W = 0;
  let validated = 0;
  let total = 0;
  for (const c of mine) {
    const r = results.get(c.id)!;
    total += c.coef;
    if (r.average !== null) {
      num += r.average * c.coef;
      den += c.coef;
    }
    const all = r.done + r.pending;
    if (all > 0) {
      A += (c.coef * r.sum) / all;
      B += (c.coef * r.pending) / all;
      W += c.coef;
    }
    if (r.pending === 0 && r.average !== null && r.average >= r.target) validated += c.coef;
  }
  let need: Needed | null = null;
  if (B > 0) {
    const v = (semester.target * W - A) / B;
    need = v <= 0 ? { kind: 'secured' } : v > 20 ? { kind: 'impossible', value: v } : { kind: 'possible', value: v };
  }
  return { average: den ? num / den : null, courses: results, needed: need, credits: { validated, total } };
}

/** Mention (licence) d'après la moyenne sur 20. */
export function mention(avg: number): string | null {
  if (avg >= 16) return 'Très bien';
  if (avg >= 14) return 'Bien';
  if (avg >= 12) return 'Assez bien';
  if (avg >= 10) return 'Passable';
  return null;
}

/** Texte de la note nécessaire. */
export function neededText(n: Needed | null, target: number): string | null {
  if (!n) return null;
  if (n.kind === 'secured') return `Objectif ${fmtNote(target)} déjà assuré, même avec 0 aux notes à venir`;
  if (n.kind === 'impossible') return `Il faudrait ${fmtNote(n.value, 1)}/20 aux notes à venir : objectif ${fmtNote(target)} hors de portée`;
  return `Il te faut ${fmtNote(Math.ceil(n.value * 10) / 10, 1)}/20 en moyenne aux notes à venir pour avoir ${fmtNote(target)}`;
}
