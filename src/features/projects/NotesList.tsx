import { Folder as FolderIcon, FolderPlus, Inbox, Layers, Pencil, Pin, Search, StickyNote } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { deleteFolder, saveFolder } from '../../data/actions';
import { useFolders, useNotes, useProjects } from '../../data/hooks';
import type { Folder, Note } from '../../data/types';
import { noteMatches } from '../../domain/notes';
import { ColorPicker, ConfirmButton, Empty, Sheet, useToast } from '../../ui/components';
import { getFolderFilter, setFolderFilter } from './nav';
import { NoteRow } from './ProjectDetail';
import { createNoteAndOpen } from './ProjectsPage';

/** Liste des notes, rangées par dossier, avec recherche. */
export function NotesList() {
  const notes = useNotes();
  const folders = useFolders();
  const projects = useProjects() ?? [];
  const [filter, setFilterState] = useState(getFolderFilter);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Partial<Folder> | null>(null);

  const setFilter = (f: string) => {
    setFilterState(f);
    setFolderFilter(f);
  };

  const real = useMemo(() => (notes ?? []).filter((n) => n.title.trim() || n.body.trim()), [notes]);
  if (!notes || !folders) return null;
  // un dossier supprimé ailleurs : on revient à « Toutes »
  const current = folders.find((f) => f.id === filter);
  const f = ['all', 'pinned', 'none'].includes(filter) || current ? filter : 'all';

  const inFolder = (n: Note) => (f === 'all' ? true : f === 'pinned' ? n.pinned : f === 'none' ? !n.folderId : n.folderId === f);
  const list = real.filter(inFolder).filter((n) => noteMatches(n, query)).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  const count = (pred: (n: Note) => boolean) => real.filter(pred).length;
  const folderMap = new Map(folders.map((x) => [x.id, x]));
  const projectMap = new Map(projects.map((x) => [x.id, x]));

  const entries: { id: string; label: string; icon: ReactNode; n: number }[] = [
    { id: 'all', label: 'Toutes les notes', icon: <Layers size={18} />, n: real.length },
    ...(count((n) => n.pinned) ? [{ id: 'pinned', label: 'Épinglées', icon: <Pin size={18} />, n: count((n) => n.pinned) }] : []),
    ...folders.map((x) => ({ id: x.id, label: x.name, icon: <FolderIcon size={18} style={{ color: x.color }} fill={x.color} fillOpacity={0.18} />, n: count((n) => n.folderId === x.id) })),
    ...(folders.length && count((n) => !n.folderId) ? [{ id: 'none', label: 'Sans dossier', icon: <Inbox size={18} />, n: count((n) => !n.folderId) }] : []),
  ];

  const title = f === 'all' ? 'Toutes les notes' : f === 'pinned' ? 'Épinglées' : f === 'none' ? 'Sans dossier' : current?.name ?? '';

  return (
    <div className="notes-layout">
      <nav className="card folders" aria-label="Dossiers">
        {entries.map((e) => (
          <button key={e.id} className={`folder-item ${f === e.id ? 'on' : ''}`} onClick={() => setFilter(e.id)} aria-current={f === e.id}>
            {e.icon}
            <span className="grow">{e.label}</span>
            <span className="folder-n">{e.n}</span>
          </button>
        ))}
        <button className="folder-item add" onClick={() => setEditing({ name: '', color: '#2f6fed' })}>
          <FolderPlus size={18} />
          <span className="grow">Nouveau dossier</span>
        </button>
      </nav>

      <div className="card notes-main">
        <div className="card-head">
          <h2 className="row" style={{ gap: 6 }}>
            {title}
            {current && (
              <button className="icon-btn" aria-label={`Modifier le dossier ${current.name}`} onClick={() => setEditing(current)}>
                <Pencil size={16} />
              </button>
            )}
          </h2>
          <span className="count">{list.length}</span>
        </div>
        {real.length > 0 && (
          <label className="search-box">
            <Search size={17} />
            <input type="search" placeholder="Rechercher dans les notes" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Rechercher dans les notes" />
          </label>
        )}
        {list.length ? (
          <div className="list">
            {list.map((n) => {
              const fo = f === 'all' || f === 'pinned' ? (n.folderId ? folderMap.get(n.folderId) : undefined) : undefined;
              const pr = n.projectId ? projectMap.get(n.projectId) : undefined;
              return <NoteRow key={n.id} note={n} folderName={fo ? { name: fo.name, color: fo.color } : pr ? { name: pr.title, color: pr.color, project: true } : undefined} />;
            })}
          </div>
        ) : query ? (
          <Empty icon={<Search size={26} />} title="Aucune note trouvée" text={`Rien ne correspond à « ${query} »${f !== 'all' ? ' dans ce dossier' : ''}.`} />
        ) : (
          <Empty
            icon={<StickyNote size={28} />}
            title={real.length ? 'Ce dossier est vide' : 'Aucune note pour l’instant'}
            text={real.length ? undefined : 'Cours, idées, listes, comptes rendus… Une note peut être rangée dans un dossier et liée à un projet ou à un objectif.'}
            action={
              <button className="btn primary" onClick={() => createNoteAndOpen(current ? { folderId: current.id } : {})}>
                Écrire une note
              </button>
            }
          />
        )}
      </div>

      {editing && (
        <FolderEditor
          folder={editing}
          noteCount={editing.id ? count((n) => n.folderId === editing.id) : 0}
          onClose={() => setEditing(null)}
          onSaved={(id) => setFilter(id)}
          onDeleted={() => setFilter('all')}
        />
      )}
    </div>
  );
}

function FolderEditor(props: { folder: Partial<Folder>; noteCount: number; onClose: () => void; onSaved: (id: string) => void; onDeleted: () => void }) {
  const [name, setName] = useState(props.folder.name ?? '');
  const [color, setColor] = useState(props.folder.color ?? '#2f6fed');
  const toast = useToast();
  const isNew = !props.folder.id;
  const save = async () => {
    if (!name.trim()) return;
    const id = await saveFolder({ id: props.folder.id, name, color });
    props.onSaved(id);
    props.onClose();
  };
  return (
    <Sheet
      title={isNew ? 'Nouveau dossier' : 'Modifier le dossier'}
      onClose={props.onClose}
      width={460}
      footer={
        <>
          {isNew ? (
            <span />
          ) : (
            <ConfirmButton
              label="Supprimer"
              confirmLabel="Supprimer le dossier ?"
              onConfirm={async () => {
                await deleteFolder(props.folder.id!);
                toast(props.noteCount ? `Dossier supprimé : ses ${props.noteCount} note${props.noteCount > 1 ? 's sont' : ' est'} conservée${props.noteCount > 1 ? 's' : ''}` : 'Dossier supprimé');
                props.onDeleted();
                props.onClose();
              }}
            />
          )}
          <div className="row">
            <button className="btn" onClick={props.onClose}>Annuler</button>
            <button className="btn primary" disabled={!name.trim()} onClick={save}>{isNew ? 'Créer' : 'Enregistrer'}</button>
          </div>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input className="input title-input" placeholder="Ex. Cours, Idées, Perso…" value={name} autoFocus onChange={(e) => setName(e.target.value)} aria-label="Nom du dossier" />
        <div className="field" style={{ marginTop: 8 }}>
          <label>Couleur</label>
          <ColorPicker value={color} onChange={setColor} />
        </div>
        {!isNew && <p className="small faint">Supprimer un dossier ne supprime pas ses notes : elles passent dans « Sans dossier ».</p>}
      </form>
    </Sheet>
  );
}
