import type { DayKey, Exam, FocusSession, RevisionPlan, Task } from '../data/types';
import { addDays, diffDays, range, weekday } from './dates';

// Examens : compte à rebours et répartition des séances de révision (sans React ni base de données).

/** Compte à rebours jusqu'à l'examen. */
export function countdown(date: DayKey, today: DayKey): { days: number; label: string; short: string } {
  const days = diffDays(today, date);
  if (days < 0) return { days, label: 'Passé', short: 'Passé' };
  if (days === 0) return { days, label: "C'est aujourd'hui", short: 'Jour J' };
  if (days === 1) return { days, label: 'Demain', short: 'J-1' };
  return { days, label: `Dans ${days} jours`, short: `J-${days}` };
}

/** Jours où l'on peut réviser : du début du plan (au plus tôt aujourd'hui) à la veille de l'examen. */
export function availableDays(plan: Pick<RevisionPlan, 'from' | 'restDays'>, examDate: DayKey, today: DayKey): DayKey[] {
  const from = plan.from > today ? plan.from : today;
  const to = addDays(examDate, -1);
  if (from > to) return [];
  return range(from, to).filter((d) => !plan.restDays.includes(weekday(d)));
}

/**
 * Répartit `n` séances sur les jours disponibles : régulièrement espacées, la dernière la veille de l'examen ;
 * s'il y a plus de séances que de jours, les jours les plus proches de l'examen en ont une de plus.
 */
export function distribute(n: number, days: DayKey[], maxPerDay: number): { day: DayKey; count: number }[] {
  const m = days.length;
  if (!m || n <= 0) return [];
  const total = Math.min(n, m * Math.max(1, maxPerDay));
  if (total <= m) {
    const out: { day: DayKey; count: number }[] = [];
    for (let i = 0; i < total; i++) out.push({ day: days[Math.round(((i + 1) * m) / total) - 1], count: 1 });
    return out;
  }
  const base = Math.floor(total / m);
  const extra = total % m;
  return days.map((day, i) => ({ day, count: base + (i >= m - extra ? 1 : 0) }));
}

/** Séances de révision de l'examen (tâches liées, hors événement de l'examen). */
export function revisionTasks(exam: Exam, tasks: Task[]): Task[] {
  return tasks.filter((t) => t.examId === exam.id && t.kind === 'task').sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.createdAt - b.createdAt);
}

export interface PlanPreview {
  done: number; // séances déjà faites (gardées)
  slots: { day: DayKey; count: number }[]; // séances restantes à créer
  planned: number; // séances restantes réellement placées
  wanted: number; // séances restantes demandées
  days: number; // jours disponibles
}

/** Ce que donnera le plan : les séances déjà faites sont gardées, les autres sont réparties à nouveau. */
export function previewPlan(exam: Exam, plan: RevisionPlan, tasks: Task[], today: DayKey): PlanPreview {
  const doneTasks = revisionTasks(exam, tasks).filter((t) => t.status === 'done');
  const done = doneTasks.length;
  const wanted = Math.max(0, plan.sessions - done);
  // une séance déjà faite aujourd'hui : la suite commence demain
  const days = availableDays(plan, exam.date, today).filter((d) => !(d === today && doneTasks.some((t) => t.date === today)));
  const slots = distribute(wanted, days, plan.maxPerDay);
  return { done, slots, planned: slots.reduce((n, s) => n + s.count, 0), wanted, days: days.length };
}

/** Nombre de séances proposé : environ un jour sur deux, entre 1 et 20. */
export function suggestedSessions(examDate: DayKey, today: DayKey): number {
  const days = Math.max(0, diffDays(today, examDate));
  return Math.max(1, Math.min(20, Math.round(days / 2)));
}

export interface ExamProgress {
  total: number;
  done: number;
  late: number; // séances passées non faites
  afterExam: number; // séances placées après l'examen (date de l'examen avancée)
  next?: Task; // prochaine séance à faire
  focusMin: number; // temps de concentration sur ces séances
}

export function examProgress(exam: Exam, tasks: Task[], sessions: FocusSession[], today: DayKey): ExamProgress {
  const list = revisionTasks(exam, tasks).filter((t) => t.status !== 'abandoned');
  const ids = new Set(list.map((t) => t.id));
  const todo = list.filter((t) => t.status === 'todo');
  return {
    total: list.length,
    done: list.length - todo.length,
    late: todo.filter((t) => t.date && t.date < today).length,
    afterExam: todo.filter((t) => t.date && t.date >= exam.date).length,
    next: todo.find((t) => !t.date || t.date >= today) ?? todo[0],
    focusMin: sessions.filter((s) => s.taskId && ids.has(s.taskId)).reduce((n, s) => n + s.minutes, 0),
  };
}

/** À venir (aujourd'hui compris) d'abord, par date ; puis passés, du plus récent au plus ancien. */
export function sortExams(exams: Exam[], today: DayKey): { upcoming: Exam[]; past: Exam[] } {
  const by = (a: Exam, b: Exam) => a.date.localeCompare(b.date) || (a.start ?? '').localeCompare(b.start ?? '');
  return {
    upcoming: exams.filter((e) => e.date >= today).sort(by),
    past: exams.filter((e) => e.date < today).sort((a, b) => by(b, a)),
  };
}

/** « 9 h », « 14 h 30 ». */
export function formatHour(hhmm: string): string {
  const [h, m] = hhmm.split(':');
  return `${Number(h)} h${m && m !== '00' ? ` ${m}` : ''}`;
}
