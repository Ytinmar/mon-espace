import { describe, expect, it } from 'vitest';
import type { Note, Project, Task } from '../data/types';
import {
  backlinks,
  checkCount,
  fileName,
  findByTitle,
  linkTitles,
  noteMatches,
  parseBlocks,
  parseInline,
  renameLinks,
  snippet,
  toggleCheckLine,
} from './notes';
import { isUrgent, nextTask, projectProgress, remainingTasks, sortProjects } from './projects';

const TODAY = '2026-12-10';

function task(p: Partial<Task>): Task {
  return {
    id: Math.random().toString(36),
    kind: 'task',
    title: 't',
    duration: 30,
    priority: 0,
    subtasks: [],
    status: 'todo',
    doneDates: [],
    skipDates: [],
    postponedCount: 0,
    createdAt: 1,
    updatedAt: 1,
    ...p,
  };
}

function note(p: Partial<Note>): Note {
  return { id: Math.random().toString(36), title: '', body: '', pinned: false, createdAt: 1, updatedAt: 1, ...p };
}

function project(p: Partial<Project>): Project {
  return { id: Math.random().toString(36), title: 'P', description: '', color: '#000', status: 'active', order: 1, createdAt: 1, updatedAt: 1, ...p };
}

describe('projets', () => {
  it('avancement : ni les abandonnées, ni les récurrentes, ni les événements ne comptent', () => {
    const tasks = [
      task({ status: 'done' }),
      task({ status: 'todo' }),
      task({ status: 'abandoned' }),
      task({ repeat: { freq: 'daily', interval: 1 }, date: TODAY }),
      task({ kind: 'event', date: TODAY, start: '10:00' }),
    ];
    expect(projectProgress(tasks)).toEqual({ done: 1, total: 2, value: 0.5 });
    expect(projectProgress([]).value).toBe(0);
  });

  it('tâches restantes : datées d’abord, puis priorité', () => {
    const a = task({ title: 'sans date basse', priority: 1 });
    const b = task({ title: 'sans date haute', priority: 3 });
    const c = task({ title: 'demain', date: '2026-12-11' });
    const d = task({ title: 'faite', status: 'done' });
    expect(remainingTasks([a, b, c, d]).map((t) => t.title)).toEqual(['demain', 'sans date haute', 'sans date basse']);
    expect(nextTask([task({ title: 'routine', repeat: { freq: 'daily', interval: 1 }, date: '2026-12-01' }), a])?.title).toBe('sans date basse');
  });

  it('tri : date limite la plus proche, terminés du plus récent au plus ancien', () => {
    const list = [
      project({ title: 'sans date', order: 1 }),
      project({ title: 'mars', deadline: '2027-03-01', order: 2 }),
      project({ title: 'janvier', deadline: '2027-01-15', order: 3 }),
      project({ title: 'fini avant', status: 'done', doneAt: 1 }),
      project({ title: 'fini après', status: 'done', doneAt: 2 }),
    ];
    expect(sortProjects(list).map((p) => p.title)).toEqual(['janvier', 'mars', 'sans date']);
    expect(sortProjects(list, 'done').map((p) => p.title)).toEqual(['fini après', 'fini avant']);
  });

  it('urgent : date limite dans 7 jours ou moins, et pas fini', () => {
    const half = { done: 1, total: 2, value: 0.5 };
    expect(isUrgent(project({ deadline: '2026-12-17' }), half, TODAY)).toBe(true);
    expect(isUrgent(project({ deadline: '2026-12-18' }), half, TODAY)).toBe(false);
    expect(isUrgent(project({ deadline: '2026-12-01' }), half, TODAY)).toBe(true);
    expect(isUrgent(project({ deadline: '2026-12-12' }), { done: 2, total: 2, value: 1 }, TODAY)).toBe(false);
    expect(isUrgent(project({ deadline: '2026-12-12', status: 'paused' }), half, TODAY)).toBe(false);
  });
});

describe('notes : mise en forme', () => {
  it('blocs : titres, cases, listes, citations, séparateurs, paragraphes', () => {
    const b = parseBlocks('# Titre\n## Sous-titre\n- [ ] à faire\n- [x] fait\n- puce\n  - sous-puce\n1. un\n> cité\n---\nligne 1\nligne 2\n\nautre');
    expect(b.map((x) => x.type)).toEqual(['h', 'h', 'check', 'check', 'li', 'li', 'li', 'quote', 'hr', 'p', 'p']);
    expect(b[0]).toMatchObject({ level: 1, text: 'Titre' });
    expect(b[2]).toMatchObject({ checked: false, text: 'à faire', line: 2 });
    expect(b[3]).toMatchObject({ checked: true });
    expect(b[5]).toMatchObject({ indent: 1, text: 'sous-puce' });
    expect(b[6]).toMatchObject({ num: 1, text: 'un' });
    expect(b[9]).toMatchObject({ text: 'ligne 1\nligne 2', line: 9 });
  });

  it('« #hashtag » sans espace reste un paragraphe', () => {
    expect(parseBlocks('#idée')[0].type).toBe('p');
  });

  it('mise en forme dans le texte', () => {
    expect(parseInline('Voir [[Droit civil]], **important**, *à revoir*, `code` et https://exemple.fr.')).toEqual([
      { type: 'text', text: 'Voir ' },
      { type: 'wiki', title: 'Droit civil' },
      { type: 'text', text: ', ' },
      { type: 'bold', text: 'important' },
      { type: 'text', text: ', ' },
      { type: 'italic', text: 'à revoir' },
      { type: 'text', text: ', ' },
      { type: 'code', text: 'code' },
      { type: 'text', text: ' et ' },
      { type: 'link', text: 'https://exemple.fr', href: 'https://exemple.fr' },
      { type: 'text', text: '.' },
    ]);
    expect(parseInline('[le site](https://a.fr/x)')).toEqual([{ type: 'link', text: 'le site', href: 'https://a.fr/x' }]);
    // un lien « javascript: » n'est jamais reconnu comme lien
    expect(parseInline('[x](javascript:alert(1))').every((i) => i.type === 'text')).toBe(true);
  });

  it('cocher une case dans le texte', () => {
    const body = 'Intro\n- [ ] lire\n  - [x] relire';
    expect(toggleCheckLine(body, 1)).toBe('Intro\n- [x] lire\n  - [x] relire');
    expect(toggleCheckLine(body, 2)).toBe('Intro\n- [ ] lire\n  - [ ] relire');
    expect(toggleCheckLine(body, 0)).toBe(body);
    expect(checkCount(body)).toEqual({ done: 1, total: 2 });
  });

  it('aperçu en texte brut', () => {
    expect(snippet('## Points clés\n- **Art. 1240** : responsabilité\n- voir [[Cours 3]]')).toBe('Points clés · Art. 1240 : responsabilité · voir Cours 3');
    expect(snippet('a'.repeat(200), 20)).toHaveLength(20);
  });
});

describe('notes : liens entre notes', () => {
  const a = note({ id: 'a', title: 'Droit civil', body: 'Voir [[Méthodo]] et [[droit  CIVIL]]' });
  const b = note({ id: 'b', title: 'Méthodologie', body: 'Lien vers [[Droit civil]]' });
  const c = note({ id: 'c', title: 'Méthodo', body: '' });

  it('retrouve une note par son titre, sans accents ni majuscules', () => {
    expect(linkTitles(a.body)).toEqual(['Méthodo', 'droit  CIVIL']);
    expect(findByTitle([a, b, c], 'methodo')?.id).toBe('c');
    expect(findByTitle([a, b, c], '  ')).toBeUndefined();
  });

  it('rétroliens (une note ne se cite pas elle-même)', () => {
    expect(backlinks([a, b, c], a).map((n) => n.id)).toEqual(['b']);
    expect(backlinks([a, b, c], c).map((n) => n.id)).toEqual(['a']);
  });

  it('renommer une note met à jour les liens', () => {
    expect(renameLinks('Voir [[droit civil]] et [[Autre]]', 'Droit civil', 'Droit des contrats')).toBe('Voir [[Droit des contrats]] et [[Autre]]');
    expect(renameLinks('[[x]]', 'x', '  ')).toBe('[[x]]');
  });

  it('recherche dans le titre et le texte', () => {
    expect(noteMatches(b, 'DROIT')).toBe(true);
    expect(noteMatches(c, 'droit')).toBe(false);
    expect(noteMatches(c, '')).toBe(true);
  });

  it('nom de fichier sûr', () => {
    expect(fileName('Révisions : droit/civil ?')).toBe('revisions-droitcivil');
    expect(fileName('???')).toBe('note');
  });
});
