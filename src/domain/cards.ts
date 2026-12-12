import type { Card, CardGrade, DayKey, Deck } from '../data/types';
import { addDays } from './dates';

// Fiches de révision : répétition espacée (inspirée de SM-2, au jour près) et import de fichiers.

export const START_EASE = 2.5;
const MIN_EASE = 1.3;
/** Une fiche revue au moins tous les 21 jours est considérée comme « sue ». */
export const MATURE_DAYS = 21;

export const GRADES: { grade: CardGrade; label: string }[] = [
  { grade: 'again', label: 'À revoir' },
  { grade: 'hard', label: 'Difficile' },
  { grade: 'good', label: 'Bien' },
  { grade: 'easy', label: 'Facile' },
];

/** Nouvel écart (en jours) et nouvelle facilité après une réponse. 0 = la fiche revient dans la même séance. */
export function nextInterval(card: Pick<Card, 'interval' | 'ease' | 'reps'>, grade: CardGrade): { interval: number; ease: number } {
  const ease = card.ease || START_EASE;
  if (grade === 'again') return { interval: 0, ease: card.reps > 0 && card.interval > 0 ? Math.max(MIN_EASE, ease - 0.2) : ease };
  // fiche nouvelle ou oubliée : premiers écarts courts
  if (card.interval === 0) {
    if (grade === 'hard') return { interval: 1, ease: Math.max(MIN_EASE, ease - 0.15) };
    if (grade === 'good') return { interval: 1, ease };
    return { interval: 4, ease: ease + 0.15 };
  }
  const i = card.interval;
  if (grade === 'hard') return { interval: Math.max(i + 1, Math.round(i * 1.2)), ease: Math.max(MIN_EASE, ease - 0.15) };
  if (grade === 'good') return { interval: Math.max(i + 1, Math.round(i * ease)), ease };
  return { interval: Math.max(i + 2, Math.round(i * ease * 1.3)), ease: ease + 0.15 };
}

/** La fiche après la réponse donnée aujourd'hui. */
export function review(card: Card, grade: CardGrade, today: DayKey, now = Date.now()): Card {
  const n = nextInterval(card, grade);
  return {
    ...card,
    interval: n.interval,
    ease: Math.round(n.ease * 100) / 100,
    due: addDays(today, n.interval),
    reps: card.reps + 1,
    lapses: card.lapses + (grade === 'again' && card.interval > 0 ? 1 : 0),
    firstReview: card.firstReview ?? today,
    lastReview: today,
    updatedAt: now,
  };
}

/** « dans la séance », « 1 j », « 12 j », « 2 mois »… */
export function intervalLabel(days: number): string {
  if (days <= 0) return 'Maintenant';
  if (days < 30) return `${days} j`;
  if (days < 365) return `${Math.round(days / 30)} mois`;
  const y = Math.round((days / 365) * 10) / 10;
  return `${String(y).replace('.', ',')} an${y >= 2 ? 's' : ''}`;
}

export const isNew = (c: Card) => c.reps === 0;

/** Fiches à faire aujourd'hui : celles à revoir (les plus en retard d'abord), puis les nouvelles dans la limite du jour. */
export function dueToday(deck: Deck, cards: Card[], today: DayKey): { review: Card[]; fresh: Card[] } {
  const mine = cards.filter((c) => c.deckId === deck.id);
  const review = mine.filter((c) => !isNew(c) && c.due <= today).sort((a, b) => a.due.localeCompare(b.due) || a.createdAt - b.createdAt);
  const startedToday = mine.filter((c) => c.firstReview === today).length;
  const room = deck.newPerDay > 0 ? Math.max(0, deck.newPerDay - startedToday) : Infinity;
  const fresh = mine.filter(isNew).sort((a, b) => a.createdAt - b.createdAt).slice(0, room === Infinity ? undefined : room);
  return { review, fresh };
}

export interface DeckStats {
  total: number;
  fresh: number; // jamais révisées
  learning: number; // en cours (écart < 21 j)
  mature: number; // sues
  dueNow: number; // à faire aujourd'hui (à revoir + nouvelles du jour)
}

export function deckStats(deck: Deck, cards: Card[], today: DayKey): DeckStats {
  const mine = cards.filter((c) => c.deckId === deck.id);
  const d = dueToday(deck, cards, today);
  const fresh = mine.filter(isNew).length;
  const mature = mine.filter((c) => !isNew(c) && c.interval >= MATURE_DAYS).length;
  return { total: mine.length, fresh, mature, learning: mine.length - fresh - mature, dueNow: d.review.length + d.fresh.length };
}

// ---------- Import ----------

export interface ParsedCards {
  name?: string; // nom du paquet trouvé dans le fichier
  cards: { front: string; back: string }[];
  skipped: number; // lignes illisibles
}

const FRONT_KEYS = ['question', 'q', 'recto', 'front', 'terme', 'term', 'notion'];
const BACK_KEYS = ['reponse', 'réponse', 'r', 'answer', 'a', 'verso', 'back', 'definition', 'définition'];
const NAME_KEYS = ['paquet', 'deck', 'nom', 'name', 'titre', 'title', 'matiere', 'matière'];
const LIST_KEYS = ['fiches', 'cards', 'flashcards', 'cartes', 'questions', 'items'];

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
function pickKey(o: Record<string, unknown>, keys: string[]): unknown {
  const found = Object.keys(o).find((k) => keys.map(norm).includes(norm(k)));
  return found === undefined ? undefined : o[found];
}
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : Array.isArray(v) ? v.map(String).join('\n').trim() : '');

function fromJson(data: unknown): ParsedCards | null {
  let name: string | undefined;
  let list: unknown = data;
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const o = data as Record<string, unknown>;
    name = text(pickKey(o, NAME_KEYS)) || undefined;
    list = pickKey(o, LIST_KEYS);
  }
  if (!Array.isArray(list)) return null;
  const out: ParsedCards = { name, cards: [], skipped: 0 };
  for (const item of list) {
    let front = '';
    let back = '';
    if (Array.isArray(item)) [front, back] = [text(item[0]), text(item[1])];
    else if (item && typeof item === 'object') {
      const o = item as Record<string, unknown>;
      front = text(pickKey(o, FRONT_KEYS));
      back = text(pickKey(o, BACK_KEYS));
    }
    if (front && back) out.cards.push({ front, back });
    else out.skipped++;
  }
  return out;
}

/** Découpe une ligne CSV (guillemets « "" » gérés). */
function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"' && cur.trim() === '') {
      quoted = true;
      cur = '';
    } else if (line.startsWith(sep, i)) {
      out.push(cur);
      cur = '';
      i += sep.length - 1;
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/** Coupe le texte en lignes, sans couper à l'intérieur d'un champ entre guillemets (réponse sur plusieurs lignes). */
function csvRows(src: string): string[] {
  const quoteAware = /(^|[;,\t])[ ]*"/m.test(src);
  if (!quoteAware) return src.split(/\r?\n/).filter((r) => r.trim());
  const rows: string[] = [];
  let cur = '';
  let quoted = false;
  for (const ch of src) {
    if (ch === '"') quoted = !quoted;
    if (ch === '\n' && !quoted) {
      rows.push(cur);
      cur = '';
    } else if (ch !== '\r') cur += ch;
  }
  rows.push(cur);
  return rows.filter((r) => r.trim());
}

function fromLines(src: string): ParsedCards {
  const rows = csvRows(src);
  const seps = ['\t', ' | ', ';', ' :: ', ' - ', ','];
  // séparateur présent dans le plus de lignes
  const sep = seps.map((s) => ({ s, n: rows.filter((r) => r.includes(s)).length })).sort((a, b) => b.n - a.n)[0];
  const out: ParsedCards = { cards: [], skipped: 0 };
  if (!sep || sep.n === 0) return { cards: [], skipped: rows.length };
  rows.forEach((row, i) => {
    const parts = splitCsvLine(row, sep.s);
    const [front, ...rest] = parts;
    const back = rest.join(sep.s === ',' || sep.s === ';' ? `${sep.s} ` : sep.s).trim();
    // ligne d'en-tête (question;réponse)
    if (i === 0 && FRONT_KEYS.includes(norm(front)) && BACK_KEYS.includes(norm(back))) return;
    if (front && back) out.cards.push({ front, back });
    else out.skipped++;
  });
  return out;
}

/** Lit un fichier (ou un texte collé) de fiches : JSON, CSV, TSV ou une fiche par ligne « question ; réponse ». */
export function parseCards(raw: string): ParsedCards {
  let src = raw.replace(/^﻿/, '').trim();
  // réponse de Claude collée avec un bloc ```json … ```
  const fence = src.match(/```(?:json|csv|tsv|txt)?\s*\n([\s\S]*?)```/i);
  if (fence) src = fence[1].trim();
  if (src.startsWith('{') || src.startsWith('[')) {
    try {
      const r = fromJson(JSON.parse(src));
      if (r) return r;
    } catch {
      /* pas du JSON valide : essai en lignes */
    }
  }
  return fromLines(src);
}

/** Demande à copier dans Claude, avec le PDF du cours. */
export const CLAUDE_PROMPT = `Transforme le cours en pièce jointe en fiches de révision (question / réponse) pour l'apprendre par cœur.

Règles :
- une seule notion par fiche ; question précise, réponse courte (1 à 3 phrases, ou une courte liste) ;
- couvre tout le cours : définitions, notions clés, dates, auteurs, articles, formules, exemples importants ;
- pas de fiche en double ; écris en français.

Crée un fichier à télécharger nommé fiches.json, exactement dans ce format (rien d'autre dans le fichier) :
{"paquet": "Matière – chapitre", "fiches": [{"question": "…", "reponse": "…"}]}`;
