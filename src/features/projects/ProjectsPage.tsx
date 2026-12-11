import { ChevronDown, FileText, FolderKanban, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { newNote, newProject, saveNote } from '../../data/actions';
import { db } from '../../data/db';
import { useCategoryMap, useNotes, useProjects, useTasks, useToday } from '../../data/hooks';
import type { Project } from '../../data/types';
import { addMonths, formatDayMonth } from '../../domain/dates';
import { daysLeftLabel } from '../../domain/goals';
import { daysLeft, isUrgent, nextTask, projectProgress, projectTasks, sortProjects, STATUS_LABELS } from '../../domain/projects';
import { Bar, Empty, Segmented } from '../../ui/components';
import { goTo, getFolderFilter, noteHash, projectHash, rememberList, useSubRoute } from './nav';
import { NoteEditor } from './NoteEditor';
import { NotesList } from './NotesList';
import { ProjectDetail } from './ProjectDetail';
import { ProjectEditor } from './ProjectEditor';
import './projects.css';

/** Modèles de projets proposés au premier lancement. */
function templates(today: string): { project: Partial<Project>; tasks: string[] }[] {
  return [
    {
      project: { title: 'Préparer mes partiels', color: '#2f6fed', categoryId: 'cat-1', deadline: addMonths(today, 1) },
      tasks: ['Lister les matières et les chapitres', 'Faire un planning de révision', 'Préparer les fiches', 'Refaire des annales'],
    },
    {
      project: { title: 'Mémoire / dossier', color: '#5856d6', categoryId: 'cat-1', deadline: addMonths(today, 4) },
      tasks: ['Choisir le sujet', 'Recherches bibliographiques', 'Plan détaillé', 'Rédaction', 'Relecture et mise en page'],
    },
    {
      project: { title: 'Organiser un voyage', color: '#20a39e', categoryId: 'cat-3' },
      tasks: ['Choisir les dates', 'Réserver le transport', 'Réserver le logement', 'Préparer la valise'],
    },
    {
      project: { title: 'Ranger l’appartement', color: '#46607a', categoryId: 'cat-5' },
      tasks: ['Trier les vêtements', 'Ranger les papiers', 'Donner ce qui ne sert plus'],
    },
  ];
}

/** Supprime les notes restées vides (créées puis abandonnées), sauf celle ouverte. */
async function purgeEmptyNotes(openId?: string) {
  await db.notes.filter((n) => n.id !== openId && !n.title.trim() && !n.body.trim()).delete();
}

export async function createNoteAndOpen(p: Parameters<typeof newNote>[0] = {}) {
  const n = newNote(p);
  await saveNote(n);
  goTo(noteHash(n.id));
}

export function ProjectsPage() {
  const sub = useSubRoute();
  const [kind, id] = sub;

  useEffect(() => {
    void purgeEmptyNotes(kind === 'n' ? id : undefined);
  }, [kind, id]);

  if (kind === 'p' && id) return <ProjectDetail key={id} id={id} />;
  if (kind === 'n' && id) return <NoteEditor key={id} id={id} />;
  return <Overview tab={kind === 'notes' ? 'notes' : 'projects'} />;
}

function Overview({ tab }: { tab: 'projects' | 'notes' }) {
  const projects = useProjects();
  const notes = useNotes();
  const [creating, setCreating] = useState<{ project: Project; tasks: string[] } | null>(null);

  useEffect(() => rememberList(tab === 'notes' ? 'projects/notes' : 'projects'), [tab]);

  if (!projects || !notes) return null;
  const active = projects.filter((p) => p.status === 'active').length;
  const realNotes = notes.filter((n) => n.title.trim() || n.body.trim()).length;
  const folder = getFolderFilter();

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Projets et notes</div>
          <h1>{tab === 'notes' ? 'Notes' : 'Projets'}</h1>
          <p className="sub">
            {active} projet{active > 1 ? 's' : ''} en cours · {realNotes} note{realNotes > 1 ? 's' : ''}
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button
            className={`btn ${tab === 'notes' ? 'primary' : ''}`}
            onClick={() => createNoteAndOpen(folder !== 'all' && folder !== 'pinned' && folder !== 'none' ? { folderId: folder } : {})}
          >
            <Plus size={18} /> Note
          </button>
          <button className={`btn ${tab === 'projects' ? 'primary' : ''}`} onClick={() => setCreating({ project: newProject(), tasks: [] })}>
            <Plus size={18} /> Projet
          </button>
        </div>
      </div>

      <div style={{ marginBottom: 18 }}>
        <Segmented
          label="Afficher"
          value={tab}
          options={[
            { value: 'projects', label: 'Projets' },
            { value: 'notes', label: 'Notes' },
          ]}
          onChange={(v) => goTo(v === 'notes' ? 'projects/notes' : 'projects')}
        />
      </div>

      {tab === 'projects' ? <ProjectsList projects={projects} onTemplate={(t) => setCreating(t)} /> : <NotesList />}

      {creating && <ProjectEditor key={creating.project.id} project={creating.project} isNew initialTasks={creating.tasks} onClose={() => setCreating(null)} />}
    </div>
  );
}

function ProjectsList({ projects, onTemplate }: { projects: Project[]; onTemplate: (t: { project: Project; tasks: string[] }) => void }) {
  const today = useToday();
  const cats = useCategoryMap();
  const [filter, setFilter] = useState('all');
  const [showDone, setShowDone] = useState(false);
  const inFilter = (p: Project) => filter === 'all' || p.categoryId === filter;
  const active = sortProjects(projects, 'active').filter(inFilter);
  const paused = sortProjects(projects, 'paused').filter(inFilter);
  const done = sortProjects(projects, 'done').filter(inFilter);
  const usedCats = [...new Set(projects.map((p) => p.categoryId).filter(Boolean))] as string[];

  if (projects.length === 0) {
    return (
      <div className="card">
        <Empty
          icon={<FolderKanban size={28} />}
          title="Aucun projet pour l'instant"
          text="Un projet regroupe des tâches (avec sous-tâches, priorités et échéances) et des notes. Il peut contribuer à un objectif."
        />
        <div className="row wrap" style={{ justifyContent: 'center', paddingBottom: 12 }}>
          {templates(today).map((t) => (
            <button key={t.project.title} className="btn small suggestion" onClick={() => onTemplate({ project: newProject(t.project), tasks: t.tasks })}>
              <span className="dot" style={{ ['--c' as string]: t.project.color }} /> {t.project.title}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      {usedCats.length > 1 && (
        <div className="row wrap" style={{ marginBottom: 16 }}>
          <button className={`chip filter-chip ${filter === 'all' ? 'tinted' : ''}`} style={{ ['--c' as string]: 'var(--accent)' }} onClick={() => setFilter('all')}>
            Toutes
          </button>
          {usedCats.map((id) => {
            const c = cats.get(id);
            if (!c) return null;
            return (
              <button key={id} className={`chip filter-chip ${filter === id ? 'tinted' : ''}`} style={{ ['--c' as string]: c.color }} onClick={() => setFilter(id)}>
                <span className="dot" style={{ ['--c' as string]: c.color }} /> {c.name}
              </button>
            );
          })}
        </div>
      )}

      {active.length === 0 ? (
        <div className="card">
          <Empty icon={<FolderKanban size={26} />} title="Aucun projet en cours" text={filter === 'all' ? 'Crée un projet ou reprends un projet en pause.' : 'Aucun projet en cours dans cette catégorie.'} />
        </div>
      ) : (
        <div className="goal-grid">
          {active.map((p) => (
            <ProjectCard key={p.id} project={p} />
          ))}
        </div>
      )}

      {paused.length > 0 && (
        <>
          <h2 className="section-title" style={{ marginTop: 24 }}>En pause</h2>
          <div className="goal-grid">
            {paused.map((p) => (
              <ProjectCard key={p.id} project={p} />
            ))}
          </div>
        </>
      )}

      {done.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <button className="btn ghost" onClick={() => setShowDone(!showDone)}>
            <ChevronDown size={17} style={{ transform: showDone ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} />
            Projets terminés ({done.length})
          </button>
          {showDone && (
            <div className="card list" style={{ marginTop: 8 }}>
              {done.map((p) => (
                <div key={p.id} className="list-item">
                  <span className="habit-swatch" style={{ background: p.color, width: 8, height: 28 }} />
                  <div className="body" onClick={() => goTo(projectHash(p.id))} role="button" tabIndex={0}>
                    <div className="title">{p.title}</div>
                    <div className="meta">Terminé le {formatDayMonth(new Date(p.doneAt ?? p.updatedAt).toLocaleDateString('sv-SE'))}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

export function ProjectCard({ project: p }: { project: Project }) {
  const tasks = useTasks() ?? [];
  const notes = useNotes() ?? [];
  const today = useToday();
  const cats = useCategoryMap();
  const mine = projectTasks(tasks, p.id);
  const prog = projectProgress(mine);
  const next = nextTask(mine);
  const cat = p.categoryId ? cats.get(p.categoryId) : undefined;
  const noteCount = notes.filter((n) => n.projectId === p.id && (n.title.trim() || n.body.trim())).length;
  const left = daysLeft(p, today);
  const urgent = isUrgent(p, prog, today);
  const open = () => goTo(projectHash(p.id));

  return (
    <div className="card goal-card" style={{ ['--c' as string]: p.color }} onClick={open} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && open()}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <div>
          <div className="goal-cat">
            {cat?.name}
            {cat && p.status !== 'active' && ' · '}
            {p.status !== 'active' && STATUS_LABELS[p.status]}
          </div>
          <h2 className="goal-title">{p.title}</h2>
        </div>
        {prog.total > 0 && <span className="goal-pct">{Math.round(prog.value * 100)} %</span>}
      </div>
      {prog.total > 0 ? (
        <>
          <Bar value={prog.value} color={p.color} />
          <p className="small muted">
            {prog.done} / {prog.total} tâche{prog.total > 1 ? 's' : ''} terminée{prog.total > 1 ? 's' : ''}
          </p>
        </>
      ) : (
        <p className="small faint">Aucune tâche pour l'instant</p>
      )}
      {next && (
        <p className="small" style={{ marginTop: 6 }}>
          Ensuite : <b style={{ fontWeight: 600 }}>{next.title}</b>
        </p>
      )}
      <div className="row wrap" style={{ marginTop: 'auto', paddingTop: 10, gap: 8 }}>
        {p.deadline ? (
          <span className={`small ${urgent ? 'pace pace-overdue' : 'muted'}`}>
            {urgent ? '' : `Échéance ${formatDayMonth(p.deadline)} · `}
            {urgent ? `Échéance ${daysLeftLabel(left)}` : daysLeftLabel(left)}
          </span>
        ) : (
          <span className="small faint">Sans date limite</span>
        )}
        {noteCount > 0 && (
          <span className="small muted row" style={{ gap: 4 }}>
            <FileText size={14} /> {noteCount} note{noteCount > 1 ? 's' : ''}
          </span>
        )}
      </div>
    </div>
  );
}
