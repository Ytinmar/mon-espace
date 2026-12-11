import type { Note } from '../data/types';

// Mise en forme légère des notes (sous-ensemble de Markdown), analysée ici puis affichée
// sans jamais injecter de HTML : aucun risque de code exécuté depuis le texte d'une note.

export type Block =
  | { type: 'h'; level: 1 | 2 | 3; text: string; line: number }
  | { type: 'check'; checked: boolean; text: string; line: number; indent: number }
  | { type: 'li'; text: string; line: number; indent: number; num?: number }
  | { type: 'quote'; text: string; line: number }
  | { type: 'hr'; line: number }
  | { type: 'p'; text: string; line: number };

const RE_H = /^(#{1,3})\s+(.*)$/;
const RE_CHECK = /^(\s*)[-*+]\s+\[( |x|X)\]\s?(.*)$/;
const RE_LI = /^(\s*)[-*+•]\s+(.*)$/;
const RE_OL = /^(\s*)(\d{1,3})[.)]\s+(.*)$/;
const RE_QUOTE = /^>\s?(.*)$/;
const RE_HR = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/;

const indentOf = (s: string) => Math.min(3, Math.floor(s.replace(/\t/g, '  ').length / 2));

export function parseBlocks(body: string): Block[] {
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const out: Block[] = [];
  let para: { text: string[]; line: number } | null = null;
  const flush = () => {
    if (para) out.push({ type: 'p', text: para.text.join('\n'), line: para.line });
    para = null;
  };
  lines.forEach((raw, i) => {
    let m: RegExpMatchArray | null;
    if (!raw.trim()) return flush();
    if (RE_HR.test(raw)) {
      flush();
      return out.push({ type: 'hr', line: i });
    }
    if ((m = raw.match(RE_H))) {
      flush();
      return out.push({ type: 'h', level: m[1].length as 1 | 2 | 3, text: m[2].trim(), line: i });
    }
    if ((m = raw.match(RE_CHECK))) {
      flush();
      return out.push({ type: 'check', checked: m[2] !== ' ', text: m[3], line: i, indent: indentOf(m[1]) });
    }
    if ((m = raw.match(RE_LI))) {
      flush();
      return out.push({ type: 'li', text: m[2], line: i, indent: indentOf(m[1]) });
    }
    if ((m = raw.match(RE_OL))) {
      flush();
      return out.push({ type: 'li', text: m[3], line: i, indent: indentOf(m[1]), num: Number(m[2]) });
    }
    if ((m = raw.match(RE_QUOTE))) {
      flush();
      return out.push({ type: 'quote', text: m[1], line: i });
    }
    if (para) para.text.push(raw);
    else para = { text: [raw], line: i };
  });
  flush();
  return out;
}

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string }
  | { type: 'wiki'; title: string };

const RE_INLINE =
  /\[\[([^\]\n]+?)\]\]|\*\*([^*\n]+?)\*\*|`([^`\n]+?)`|\[([^\]\n]+?)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>]*[^\s<>.,;:!?)\]'"»])|\*([^*\n]+?)\*/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(RE_INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ type: 'text', text: text.slice(last, at) });
    if (m[1] !== undefined) out.push({ type: 'wiki', title: m[1].trim() });
    else if (m[2] !== undefined) out.push({ type: 'bold', text: m[2] });
    else if (m[3] !== undefined) out.push({ type: 'code', text: m[3] });
    else if (m[4] !== undefined) out.push({ type: 'link', text: m[4], href: m[5] });
    else if (m[6] !== undefined) out.push({ type: 'link', text: m[6], href: m[6] });
    else if (m[7] !== undefined) out.push({ type: 'italic', text: m[7] });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
  return out;
}

/** Comparaison de titres sans tenir compte des majuscules, accents ni espaces superflus. */
export const normTitle = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Titres des notes citées avec [[…]]. */
export function linkTitles(body: string): string[] {
  const out: string[] = [];
  for (const m of body.matchAll(/\[\[([^\]\n]+?)\]\]/g)) out.push(m[1].trim());
  return out;
}

export function findByTitle(notes: Note[], title: string): Note | undefined {
  const t = normTitle(title);
  if (!t) return undefined;
  return notes.find((n) => normTitle(n.title) === t);
}

/** Notes qui contiennent un lien vers `note`. */
export function backlinks(notes: Note[], note: Note): Note[] {
  const t = normTitle(note.title);
  if (!t) return [];
  return notes.filter((n) => n.id !== note.id && linkTitles(n.body).some((x) => normTitle(x) === t));
}

/** Remplace les liens [[ancien titre]] par [[nouveau titre]]. */
export function renameLinks(body: string, oldTitle: string, newTitle: string): string {
  const o = normTitle(oldTitle);
  if (!o || !newTitle.trim()) return body;
  return body.replace(/\[\[([^\]\n]+?)\]\]/g, (all, inner: string) => (normTitle(inner) === o ? `[[${newTitle.trim()}]]` : all));
}

/** Coche / décoche la case de la ligne `line`. */
export function toggleCheckLine(body: string, line: number): string {
  const lines = body.split('\n');
  const l = lines[line];
  if (l === undefined) return body;
  const m = l.match(/^(\s*[-*+]\s+\[)( |x|X)(\].*)$/);
  if (!m) return body;
  lines[line] = m[1] + (m[2] === ' ' ? 'x' : ' ') + m[3];
  return lines.join('\n');
}

export function checkCount(body: string): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const b of parseBlocks(body)) {
    if (b.type !== 'check') continue;
    total++;
    if (b.checked) done++;
  }
  return { done, total };
}

/** Texte brut sans mise en forme (pour les aperçus et la recherche). */
export function plainText(body: string): string {
  return parseBlocks(body)
    .map((b) => {
      if (b.type === 'hr') return '';
      return parseInline(b.text)
        .map((i) => (i.type === 'wiki' ? i.title : i.text))
        .join('');
    })
    .filter(Boolean)
    .join(' · ');
}

export function snippet(body: string, max = 140): string {
  const t = plainText(body).replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

export function noteMatches(n: Note, query: string): boolean {
  const q = normTitle(query);
  if (!q) return true;
  return normTitle(n.title).includes(q) || normTitle(n.body).includes(q);
}

export const noteTitle = (n: Note) => n.title.trim() || 'Sans titre';

export function noteToMarkdown(n: Note): string {
  return `# ${noteTitle(n)}\n\n${n.body.trim()}\n`;
}

/** Nom de fichier sûr pour l'export. */
export function fileName(title: string): string {
  const base = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9 _-]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase()
    .slice(0, 60);
  return base || 'note';
}

/** Modèles proposés quand une note est vide. */
export const NOTE_TEMPLATES: { id: string; label: string; body: string }[] = [
  {
    id: 'course',
    label: 'Notes de cours',
    body: '## Points clés\n- \n\n## À retenir\n- \n\n## Questions à poser\n- [ ] \n',
  },
  {
    id: 'revision',
    label: 'Fiche de révision',
    body: '## Définitions\n- **Terme** : \n\n## Notions à maîtriser\n- [ ] \n- [ ] \n\n## Exemples\n1. \n',
  },
  {
    id: 'meeting',
    label: 'Réunion / rendez-vous',
    body: '## Participants\n- \n\n## Discussion\n- \n\n## Décisions\n- \n\n## Prochaines actions\n- [ ] \n',
  },
  {
    id: 'idea',
    label: 'Idée',
    body: '## L\'idée\n\n\n## Pourquoi\n- \n\n## Prochaine étape\n- [ ] \n',
  },
  {
    id: 'list',
    label: 'Liste',
    body: '- [ ] \n- [ ] \n- [ ] \n',
  },
];
