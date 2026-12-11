import type { Category, DayKey, FocusSession, JournalEntry, Review, ReviewKind, ReviewSnapshot } from '../data/types';
import { addDays, addMonths, formatLong, fromKey, startOfMonth, startOfWeek } from './dates';
import { activityByDay, completions, habitStats, logsByHabit, summarize, timeByCategory, type StatsInput } from './stats';

export const MOODS = ['Difficile', 'Bof', 'Correcte', 'Bonne', 'Excellente'] as const; // « journée … »
export const ENERGIES = ['Très basse', 'Basse', 'Moyenne', 'Bonne', 'Très bonne'] as const;
export const RATINGS = ['Difficile', 'Mitigée', 'Correcte', 'Bonne', 'Excellente'] as const;

export const JOURNAL_TEXT_FIELDS = ['summary', 'wins', 'difficulties', 'intentions', 'notes'] as const;

export function emptyEntry(date: DayKey): JournalEntry {
  const now = Date.now();
  return { id: date, date, summary: '', wins: '', difficulties: '', intentions: '', notes: '', createdAt: now, updatedAt: now };
}

/** Rien d'écrit ni de noté : l'entrée n'a pas lieu d'être conservée. */
export function isEntryEmpty(e: JournalEntry): boolean {
  return !e.mood && !e.energy && JOURNAL_TEXT_FIELDS.every((f) => !e[f].trim());
}

/** L'entrée mérite-t-elle son XP ? (au moins quelques mots écrits) */
export function entryHasWriting(e: JournalEntry): boolean {
  return JOURNAL_TEXT_FIELDS.reduce((n, f) => n + e[f].trim().length, 0) >= 10;
}

/** Découpe un texte « une idée par ligne » (puces et tirets retirés). */
export function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-•*·]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
}

export function periodOf(kind: ReviewKind, day: DayKey): { from: DayKey; to: DayKey } {
  if (kind === 'week') {
    const from = startOfWeek(day);
    return { from, to: addDays(from, 6) };
  }
  const from = startOfMonth(day);
  return { from, to: addDays(addMonths(from, 1), -1) };
}

export const reviewId = (kind: ReviewKind, from: DayKey) => `${kind}:${from}`;

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MONTHS_ABBR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** « Semaine du 7 au 13 déc. », « Semaine du 29 déc. au 4 janv. », « Décembre 2026 ». */
export function periodTitle(kind: ReviewKind, from: DayKey, to: DayKey): string {
  const f = fromKey(from);
  const t = fromKey(to);
  if (kind === 'month') return `${MONTHS[f.getMonth()].charAt(0).toUpperCase()}${MONTHS[f.getMonth()].slice(1)} ${f.getFullYear()}`;
  const day = (d: Date) => (d.getDate() === 1 ? '1er' : String(d.getDate()));
  if (f.getMonth() === t.getMonth()) return `Semaine du ${day(f)} au ${day(t)} ${MONTHS_ABBR[t.getMonth()]}`;
  return `Semaine du ${day(f)} ${MONTHS_ABBR[f.getMonth()]} au ${day(t)} ${MONTHS_ABBR[t.getMonth()]}`;
}

function avg(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

/** Chiffres réels de la période (jusqu'à aujourd'hui si elle n'est pas finie). */
export function buildSnapshot(input: StatsInput, entries: JournalEntry[], categories: Category[], from: DayKey, to0: DayKey, focus: FocusSession[] = []): ReviewSnapshot {
  const to = to0 > input.today ? input.today : to0;
  const comps = completions(input.tasks);
  const activity = activityByDay(comps, input.habits, input.logs);
  const lbh = logsByHabit(input.logs);
  const s = summarize(input, from, to, activity, lbh);
  const cats = new Map(categories.map((c) => [c.id, c]));
  const inRange = entries.filter((e) => e.date >= from && e.date <= to);
  return {
    tasksDone: s.tasksDone,
    planned: s.planned,
    plannedDone: s.plannedDone,
    abandoned: s.abandoned,
    habitRate: s.habitRate,
    activeDays: s.activeDays,
    days: s.days,
    xp: s.xp,
    milestones: s.milestones,
    goalsAchieved: s.goalsAchieved,
    habits: habitStats(input, lbh, from, to)
      .filter((h) => h.expected > 0)
      .map((h) => ({ name: h.habit.name, color: h.habit.color, rate: h.rate, done: h.done, expected: h.expected })),
    time: [...timeByCategory(input, comps, from, to)]
      .sort((a, b) => b[1] - a[1])
      .map(([id, minutes]) => ({ name: cats.get(id)?.name ?? 'Sans catégorie', color: cats.get(id)?.color ?? '#8e8e93', minutes })),
    moodAvg: avg(inRange.filter((e) => e.mood).map((e) => e.mood!)),
    energyAvg: avg(inRange.filter((e) => e.energy).map((e) => e.energy!)),
    journalDays: inRange.filter((e) => !isEntryEmpty(e)).length,
    focusMinutes: focus.filter((f) => f.date >= from && f.date <= to).reduce((n, f) => n + f.minutes, 0),
    computedAt: Date.now(),
  };
}

export function newReview(kind: ReviewKind, from: DayKey, to: DayKey, snapshot: ReviewSnapshot): Review {
  const now = Date.now();
  return { id: reviewId(kind, from), kind, from, to, snapshot, highlights: '', challenges: '', lessons: '', priorities: '', createdAt: now, updatedAt: now };
}

export function isReviewEmpty(r: Review): boolean {
  return !r.rating && ![r.highlights, r.challenges, r.lessons, r.priorities].some((t) => t.trim());
}

/** Bilan précédent du même type (pour rappeler les priorités qu'on s'était fixées). */
export function previousReview(reviews: Review[], r: { kind: ReviewKind; from: DayKey }): Review | undefined {
  return reviews.filter((x) => x.kind === r.kind && x.from < r.from).sort((a, b) => (a.from < b.from ? 1 : -1))[0];
}

/**
 * Bilans à proposer : la semaine / le mois qui viennent de se terminer (s'ils ne sont pas faits
 * et qu'il y a eu de l'activité), puis la semaine et le mois en cours.
 */
export function suggestedPeriods(today: DayKey, reviews: Review[], hadActivity: (from: DayKey, to: DayKey) => boolean) {
  const done = new Set(reviews.map((r) => r.id));
  const out: { kind: ReviewKind; from: DayKey; to: DayKey; label: string; overdue: boolean }[] = [];
  const lastWeek = periodOf('week', addDays(today, -7));
  const lastMonth = periodOf('month', addDays(startOfMonth(today), -1));
  if (!done.has(reviewId('week', lastWeek.from)) && hadActivity(lastWeek.from, lastWeek.to)) out.push({ kind: 'week', ...lastWeek, label: 'Semaine dernière', overdue: true });
  if (!done.has(reviewId('month', lastMonth.from)) && hadActivity(lastMonth.from, lastMonth.to)) out.push({ kind: 'month', ...lastMonth, label: 'Mois dernier', overdue: true });
  const thisWeek = periodOf('week', today);
  const thisMonth = periodOf('month', today);
  if (!done.has(reviewId('week', thisWeek.from))) out.push({ kind: 'week', ...thisWeek, label: 'Cette semaine', overdue: false });
  if (!done.has(reviewId('month', thisMonth.from))) out.push({ kind: 'month', ...thisMonth, label: 'Ce mois-ci', overdue: false });
  return out;
}

/** Export lisible (Markdown) du journal et des bilans. */
export function toMarkdown(entries: JournalEntry[], reviews: Review[]): string {
  const out: string[] = ['# Mon journal', ''];
  const section = (title: string, text: string, list = false) => {
    if (!text.trim()) return;
    out.push(`**${title}**`, '');
    if (list) for (const l of linesOf(text)) out.push(`- ${l}`);
    else out.push(text.trim());
    out.push('');
  };
  if (reviews.length) {
    out.push('## Bilans', '');
    for (const r of [...reviews].sort((a, b) => (a.from < b.from ? 1 : -1))) {
      const s = r.snapshot;
      out.push(`### ${periodTitle(r.kind, r.from, r.to)}`, '');
      if (r.rating) out.push(`Période : ${RATINGS[r.rating - 1].toLowerCase()}`, '');
      out.push(
        `- Tâches terminées : ${s.tasksDone}` + (s.planned ? ` (${s.plannedDone}/${s.planned} prévues réalisées)` : ''),
        `- Réussite des habitudes : ${s.habitRate === null ? '—' : Math.round(s.habitRate * 100) + ' %'}`,
        `- Jours actifs : ${s.activeDays}/${s.days}`,
        `- XP gagnés : ${s.xp}`,
        '',
      );
      section('Ce qui a bien marché', r.highlights);
      section('Ce qui a été difficile', r.challenges);
      section("Ce que j'en retiens", r.lessons);
      section('Priorités pour la suite', r.priorities, true);
    }
  }
  const real = entries.filter((e) => !isEntryEmpty(e)).sort((a, b) => (a.date < b.date ? 1 : -1));
  if (real.length) {
    out.push('## Journal', '');
    for (const e of real) {
      out.push(`### ${formatLong(e.date)}`, '');
      const meta = [e.mood ? `Journée ${MOODS[e.mood - 1].toLowerCase()}` : '', e.energy ? `énergie ${ENERGIES[e.energy - 1].toLowerCase()}` : ''].filter(Boolean);
      if (meta.length) out.push(meta.join(' · '), '');
      section('Bilan', e.summary);
      section('Réussites', e.wins, true);
      section('Difficultés', e.difficulties, true);
      section('Intentions pour le lendemain', e.intentions, true);
      section('Notes', e.notes);
    }
  }
  return out.join('\n');
}

/** Recherche simple (sans accents ni majuscules) dans toutes les rubriques d'une entrée. */
export function matches(e: JournalEntry, query: string): boolean {
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = norm(query.trim());
  if (!q) return true;
  return JOURNAL_TEXT_FIELDS.some((f) => norm(e[f]).includes(q));
}
