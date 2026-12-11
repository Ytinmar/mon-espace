import { Bold, ChevronLeft, Heading, Link2, List, ListChecks, MoreHorizontal, Pin, PinOff, Share, Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { deleteNote, newNote, renameNoteLinks, saveNote } from '../../data/actions';
import { saveFile } from '../../data/backup';
import { db } from '../../data/db';
import { useFolders, useGoals, useNotes, useProjects } from '../../data/hooks';
import type { Note } from '../../data/types';
import { backlinks, fileName, findByTitle, NOTE_TEMPLATES, noteMatches, noteTitle, noteToMarkdown, normTitle, toggleCheckLine } from '../../domain/notes';
import { ConfirmButton, Empty, Segmented, Sheet, useToast } from '../../ui/components';
import { SaveStatus, useAutosave } from '../journal/JournalBits';
import { Markdown } from './Markdown';
import { goTo, lastListHash, noteHash, projectHash } from './nav';

const isEmpty = (n: Note) => !n.title.trim() && !n.body.trim();

export function NoteEditor({ id }: { id: string }) {
  const [note, setNote] = useState<Note | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void db.notes.get(id).then((n) => alive && setNote(n ?? null));
    return () => {
      alive = false;
    };
  }, [id]);

  if (note === undefined) return null;
  if (note === null)
    return (
      <div className="page">
        <BackLink />
        <div className="card">
          <Empty title="Cette note n'existe plus" text="Elle a peut-être été supprimée." />
        </div>
      </div>
    );
  return <NoteForm initial={note} />;
}

function BackLink({ label }: { label?: string }) {
  const target = lastListHash();
  return (
    <button className="back-link" onClick={() => goTo(target)}>
      <ChevronLeft size={18} /> {label ?? (target.startsWith('projects/p/') ? 'Projet' : 'Notes')}
    </button>
  );
}

/**
 * Éditeur d'une note : chargé une seule fois, puis la saisie locale fait foi
 * (enregistrement automatique) ; une note laissée vide est supprimée en sortant.
 */
function NoteForm({ initial }: { initial: Note }) {
  const [n, setN] = useState<Note>(initial);
  const [dirty, setDirty] = useState(false);
  const [mode, setMode] = useState<'write' | 'read'>(initial.body.trim() ? 'read' : 'write');
  const [menu, setMenu] = useState(false);
  const [picker, setPicker] = useState(false);
  const notes = useNotes() ?? [];
  const folders = useFolders() ?? [];
  const projects = useProjects() ?? [];
  const goals = useGoals() ?? [];
  const toast = useToast();
  const area = useRef<HTMLTextAreaElement>(null);
  const titleAtFocus = useRef(initial.title);
  const latest = useRef(n);
  latest.current = n;

  const status = useAutosave(n, dirty, async (v) => {
    if (!isEmpty(v)) await saveNote(v);
  });

  // en sortant : une note vide est supprimée ; un titre modifié met à jour les liens
  useEffect(
    () => () => {
      const v = latest.current;
      if (isEmpty(v)) void deleteNote(v.id);
      else void renameNoteLinks(v.id, titleAtFocus.current, v.title);
    },
    [],
  );

  const update = (patch: Partial<Note>) => {
    setN((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  };

  const others = useMemo(() => notes.filter((x) => x.id !== n.id), [notes, n.id]);
  const refs = useMemo(() => backlinks(notes.map((x) => (x.id === n.id ? n : x)), n), [notes, n]);
  const project = n.projectId ? projects.find((p) => p.id === n.projectId) : undefined;
  const goalChoices = goals.filter((g) => g.status === 'active' || g.id === n.goalId);
  const projectChoices = projects.filter((p) => p.status !== 'done' || p.id === n.projectId);

  /** Ouvre la note citée, ou la crée (dans le même dossier / projet) si elle n'existe pas encore. */
  const openWiki = async (title: string) => {
    const target = findByTitle(others, title);
    if (target) return goTo(noteHash(target.id));
    if (normTitle(title) === normTitle(n.title)) return;
    const created = newNote({ title: title.trim(), folderId: n.folderId, projectId: n.projectId });
    await saveNote(created);
    toast(`Note « ${title.trim()} » créée`);
    goTo(noteHash(created.id));
  };

  const commitTitle = async () => {
    const before = titleAtFocus.current;
    titleAtFocus.current = n.title;
    if (isEmpty(n)) return;
    await saveNote(n);
    const changed = await renameNoteLinks(n.id, before, n.title);
    if (changed) toast(`Liens mis à jour dans ${changed} note${changed > 1 ? 's' : ''}`);
  };

  const exportNote = async () => {
    setMenu(false);
    const file = new File([noteToMarkdown(n)], `${fileName(noteTitle(n))}.md`, { type: 'text/markdown' });
    const r = await saveFile(file, noteTitle(n));
    if (r === 'downloaded') toast('Note exportée');
  };

  // ----- outils d'écriture -----
  // position du curseur à rétablir juste après la mise à jour du texte (avant la frappe suivante)
  const pendingSel = useRef<{ s: number; e: number } | null>(null);
  const edit = (fn: (text: string, s: number, e: number) => { text: string; s: number; e: number }) => {
    const el = area.current;
    const s = el?.selectionStart ?? n.body.length;
    const e = el?.selectionEnd ?? s;
    const r = fn(n.body, s, e);
    pendingSel.current = { s: r.s, e: r.e };
    update({ body: r.text });
  };
  useLayoutEffect(() => {
    const el = area.current;
    const sel = pendingSel.current;
    if (!el || !sel) return;
    pendingSel.current = null;
    el.focus();
    el.setSelectionRange(sel.s, sel.e);
  }, [n.body]);

  /** Ajoute (ou retire) un préfixe au début des lignes sélectionnées. */
  const togglePrefix = (prefix: string, strip: RegExp) =>
    edit((text, s, e) => {
      const start = text.lastIndexOf('\n', s - 1) + 1;
      const endNl = text.indexOf('\n', e);
      const end = endNl === -1 ? text.length : endNl;
      const lines = text.slice(start, end).split('\n');
      const all = lines.every((l) => l.startsWith(prefix));
      const next = lines.map((l) => (all ? l.slice(prefix.length) : prefix + l.replace(strip, ''))).join('\n');
      const out = text.slice(0, start) + next + text.slice(end);
      const delta = next.length - (end - start);
      return { text: out, s: lines.length === 1 ? Math.max(start, s + delta) : start, e: Math.max(start, e + delta) };
    });

  const LINE_MARKERS = /^(#{1,3}\s+|\s*[-*+]\s+\[[ xX]\]\s?|\s*[-*+•]\s+|\s*\d{1,3}[.)]\s+)/;

  const wrap = (mark: string) =>
    edit((text, s, e) => {
      const sel = text.slice(s, e);
      const out = text.slice(0, s) + mark + sel + mark + text.slice(e);
      return sel ? { text: out, s: s + mark.length, e: e + mark.length } : { text: out, s: s + mark.length, e: s + mark.length };
    });

  const insert = (str: string) => edit((text, s, e) => ({ text: text.slice(0, s) + str + text.slice(e), s: s + str.length, e: s + str.length }));

  /** Entrée dans une liste : la puce (ou la case) continue ; sur une ligne vide, elle s'arrête. */
  const onKeyDown = (ev: KeyboardEvent<HTMLTextAreaElement>) => {
    if (ev.key !== 'Enter' || ev.shiftKey || ev.nativeEvent.isComposing) return;
    const el = ev.currentTarget;
    const s = el.selectionStart;
    if (s !== el.selectionEnd) return;
    const text = n.body;
    const start = text.lastIndexOf('\n', s - 1) + 1;
    const line = text.slice(start, s);
    const m = line.match(/^(\s*)([-*+•]\s+\[[ xX]\]\s?|[-*+•]\s+|(\d{1,3})([.)])\s+)/);
    if (!m) return;
    ev.preventDefault();
    if (line.trim() === m[0].trim()) {
      // élément vide : on sort de la liste
      edit((t) => ({ text: t.slice(0, start) + t.slice(s), s: start, e: start }));
      return;
    }
    const marker = m[3] ? `${Number(m[3]) + 1}${m[4]} ` : m[2].includes('[') ? '- [ ] ' : m[2].trim() + ' ';
    insert('\n' + m[1] + marker);
  };

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight + 2, 260)}px`;
  }, [n.body, mode]);

  const exists = (t: string) => !!findByTitle(others, t) || normTitle(t) === normTitle(n.title);

  return (
    <div className="page note-page">
      <div className="note-top">
        <BackLink label={project && lastListHash() === projectHash(project.id) ? project.title : undefined} />
        <div className="row" style={{ gap: 6 }}>
          <SaveStatus status={status} />
          <button className="icon-btn" aria-label={n.pinned ? 'Désépingler' : 'Épingler'} title={n.pinned ? 'Désépingler' : 'Épingler en haut de la liste'} onClick={() => update({ pinned: !n.pinned })}>
            {n.pinned ? <PinOff size={19} /> : <Pin size={19} />}
          </button>
          <button className="icon-btn" aria-label="Plus d'actions" onClick={() => setMenu(true)}>
            <MoreHorizontal size={20} />
          </button>
        </div>
      </div>

      <div className="card note-card">
        <input
          className="input title-input note-title"
          placeholder="Sans titre"
          value={n.title}
          onChange={(e) => update({ title: e.target.value })}
          onBlur={() => void commitTitle()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              setMode('write');
              requestAnimationFrame(() => area.current?.focus());
            }
          }}
          aria-label="Titre de la note"
          autoFocus={isEmpty(initial)}
        />

        <div className="note-meta">
          <label className="meta-select">
            <span>Dossier</span>
            <select value={n.folderId ?? ''} onChange={(e) => update({ folderId: e.target.value || undefined })}>
              <option value="">Aucun</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
          </label>
          {projectChoices.length > 0 && (
            <label className="meta-select">
              <span>Projet</span>
              <select value={n.projectId ?? ''} onChange={(e) => update({ projectId: e.target.value || undefined })}>
                <option value="">Aucun</option>
                {projectChoices.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </label>
          )}
          {goalChoices.length > 0 && (
            <label className="meta-select">
              <span>Objectif</span>
              <select value={n.goalId ?? ''} onChange={(e) => update({ goalId: e.target.value || undefined })}>
                <option value="">Aucun</option>
                {goalChoices.map((g) => (
                  <option key={g.id} value={g.id}>{g.title}</option>
                ))}
              </select>
            </label>
          )}
          {project && (
            <button className="link-btn small" onClick={() => goTo(projectHash(project.id))}>
              Ouvrir le projet
            </button>
          )}
        </div>

        <div className="note-mode">
          <Segmented
            label="Mode"
            value={mode}
            options={[
              { value: 'write', label: 'Écrire' },
              { value: 'read', label: 'Lire' },
            ]}
            onChange={setMode}
          />
          {mode === 'write' && (
            <div className="note-tools" role="toolbar" aria-label="Mise en forme">
              <button type="button" className="icon-btn" title="Titre" aria-label="Titre" onMouseDown={(e) => e.preventDefault()} onClick={() => togglePrefix('## ', LINE_MARKERS)}>
                <Heading size={18} />
              </button>
              <button type="button" className="icon-btn" title="Liste à puces" aria-label="Liste à puces" onMouseDown={(e) => e.preventDefault()} onClick={() => togglePrefix('- ', LINE_MARKERS)}>
                <List size={18} />
              </button>
              <button type="button" className="icon-btn" title="Case à cocher" aria-label="Case à cocher" onMouseDown={(e) => e.preventDefault()} onClick={() => togglePrefix('- [ ] ', LINE_MARKERS)}>
                <ListChecks size={18} />
              </button>
              <button type="button" className="icon-btn" title="Gras" aria-label="Gras" onMouseDown={(e) => e.preventDefault()} onClick={() => wrap('**')}>
                <Bold size={18} />
              </button>
              <button type="button" className="icon-btn" title="Lien vers une note" aria-label="Lien vers une note" onMouseDown={(e) => e.preventDefault()} onClick={() => setPicker(true)}>
                <Link2 size={18} />
              </button>
            </div>
          )}
        </div>

        {mode === 'write' ? (
          <>
            <textarea
              ref={area}
              className="note-body"
              value={n.body}
              placeholder={'Écris ici…\n\n## Un titre\n- une puce\n- [ ] une case à cocher\n**gras**, *italique*, [[lien vers une autre note]]'}
              onChange={(e) => update({ body: e.target.value })}
              onKeyDown={onKeyDown}
              aria-label="Contenu de la note"
            />
            {!n.body.trim() && (
              <div className="row wrap note-templates">
                <span className="small faint">Partir d'un modèle :</span>
                {NOTE_TEMPLATES.map((t) => (
                  <button key={t.id} className="btn small suggestion" onClick={() => update({ body: t.body, title: n.title || t.label })}>
                    {t.label}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : n.body.trim() ? (
          <div className="note-read" onDoubleClick={() => setMode('write')}>
            <Markdown body={n.body} onToggle={(line) => update({ body: toggleCheckLine(n.body, line) })} onWiki={(t) => void openWiki(t)} exists={exists} />
          </div>
        ) : (
          <button className="note-read empty-read" onClick={() => setMode('write')}>
            Note vide. Touche ici pour écrire.
          </button>
        )}
      </div>

      {refs.length > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <h2 className="card-title" style={{ marginBottom: 8 }}>
            <Link2 size={17} /> Mentionnée dans
          </h2>
          <div className="row wrap">
            {refs.map((r) => (
              <button key={r.id} className="chip note-chip" onClick={() => goTo(noteHash(r.id))}>
                {noteTitle(r)}
              </button>
            ))}
          </div>
        </div>
      )}

      {menu && (
        <Sheet title="Note" onClose={() => setMenu(false)} width={420}>
          <div className="list">
            <button className="menu-item" onClick={exportNote} disabled={isEmpty(n)}>
              <Share size={18} /> Exporter en Markdown (.md)
            </button>
            <div className="menu-item danger-zone">
              <Trash2 size={18} />
              <span className="grow">Supprimer la note</span>
              <ConfirmButton
                label="Supprimer"
                confirmLabel="Confirmer"
                className="btn small danger"
                onConfirm={async () => {
                  setMenu(false);
                  // vider d'abord : la sortie de l'éditeur ne la réenregistre pas
                  latest.current = { ...latest.current, title: '', body: '' };
                  setN((prev) => ({ ...prev, title: '', body: '' }));
                  setDirty(false);
                  await deleteNote(n.id);
                  toast('Note supprimée');
                  goTo(lastListHash());
                }}
              />
            </div>
            <p className="small faint" style={{ marginTop: 10 }}>
              Créée le {new Date(n.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} · modifiée le{' '}
              {new Date(n.updatedAt).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
            </p>
          </div>
        </Sheet>
      )}

      {picker && (
        <NotePicker
          notes={others}
          onClose={() => setPicker(false)}
          onPick={(title) => {
            setPicker(false);
            insert(`[[${title}]]`);
          }}
        />
      )}
    </div>
  );
}

function NotePicker(props: { notes: Note[]; onClose: () => void; onPick: (title: string) => void }) {
  const [q, setQ] = useState('');
  const list = props.notes.filter((x) => x.title.trim() && noteMatches(x, q)).slice(0, 30);
  const exact = props.notes.some((x) => normTitle(x.title) === normTitle(q));
  return (
    <Sheet title="Lien vers une note" onClose={props.onClose} width={480}>
      <input className="input" placeholder="Titre de la note" value={q} autoFocus onChange={(e) => setQ(e.target.value)} aria-label="Chercher une note" />
      <div className="list" style={{ marginTop: 10 }}>
        {q.trim() && !exact && (
          <button className="menu-item" onClick={() => props.onPick(q.trim())}>
            <span className="grow">
              Nouvelle note : <b>{q.trim()}</b>
            </span>
            <span className="small faint">créée en touchant le lien</span>
          </button>
        )}
        {list.map((x) => (
          <button key={x.id} className="menu-item" onClick={() => props.onPick(x.title.trim())}>
            {noteTitle(x)}
          </button>
        ))}
        {!list.length && !q.trim() && <p className="small faint">Aucune autre note avec un titre pour l'instant.</p>}
      </div>
    </Sheet>
  );
}
