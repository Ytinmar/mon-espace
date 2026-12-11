import { ChevronDown, ChevronLeft, FileText, FolderKanban, Pencil, Pin, Plus, Target, Timer, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { newTask, saveProject, saveTask, setProjectStatus } from '../../data/actions';
import { useCategoryMap, useFocusSessions, useGoals, useNotes, useProjects, useTasks, useToday } from '../../data/hooks';
import type { Note } from '../../data/types';
import { formatDayMonth, formatDuration, relativeLabel } from '../../domain/dates';
import { daysLeftLabel } from '../../domain/goals';
import { checkCount, noteTitle, snippet, toggleCheckLine } from '../../domain/notes';
import { daysLeft, isUrgent, projectProgress, projectTasks, remainingTasks, STATUS_LABELS } from '../../domain/projects';
import { occurrence } from '../../domain/tasks';
import { Bar, Empty, useToast } from '../../ui/components';
import { TaskRow } from '../planning/TaskRow';
import { useTaskSheets } from '../planning/TaskSheets';
import { Markdown } from './Markdown';
import { goTo, rememberList } from './nav';
import { ProjectEditor } from './ProjectEditor';
import { createNoteAndOpen } from './ProjectsPage';

export function ProjectDetail({ id }: { id: string }) {
  const projects = useProjects();
  const allTasks = useTasks();
  const notes = useNotes();
  const goals = useGoals() ?? [];
  const sessions = useFocusSessions() ?? [];
  const cats = useCategoryMap();
  const today = useToday();
  const sheets = useTaskSheets();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [quick, setQuick] = useState('');

  useEffect(() => rememberList(`projects/p/${id}`), [id]);

  const p = projects?.find((x) => x.id === id);
  const tasks = useMemo(() => (allTasks ? projectTasks(allTasks, id) : []), [allTasks, id]);

  if (!projects || !allTasks || !notes) return null;
  if (!p) {
    return (
      <div className="page">
        <BackLink />
        <div className="card">
          <Empty title="Ce projet n'existe plus" text="Il a peut-être été supprimé." />
        </div>
      </div>
    );
  }

  const prog = projectProgress(tasks);
  const remaining = remainingTasks(tasks);
  const done = tasks.filter((t) => !t.repeat && t.kind === 'task' && t.status !== 'todo').sort((a, b) => (b.doneAt ?? b.updatedAt) - (a.doneAt ?? a.updatedAt));
  const events = tasks.filter((t) => t.kind === 'event' && t.date && t.date >= today).sort((a, b) => a.date!.localeCompare(b.date!));
  const pnotes = notes.filter((n) => n.projectId === id && (n.title.trim() || n.body.trim())).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  const cat = p.categoryId ? cats.get(p.categoryId) : undefined;
  const goal = p.goalId ? goals.find((g) => g.id === p.goalId) : undefined;
  const focusMin = sessions.filter((s) => s.projectId === id).reduce((n, s) => n + s.minutes, 0);
  const left = daysLeft(p, today);
  const urgent = isUrgent(p, prog, today);
  const allDone = prog.total > 0 && prog.done === prog.total && p.status !== 'done';

  const addQuick = async () => {
    const title = quick.trim();
    if (!title) return;
    await saveTask(newTask({ title, projectId: p.id, categoryId: p.categoryId }));
    setQuick('');
  };

  return (
    <div className="page project-page" style={{ ['--c' as string]: p.color }}>
      <BackLink />
      <div className="page-head">
        <div>
          <div className="eyebrow row" style={{ gap: 6 }}>
            <span className="dot" style={{ ['--c' as string]: p.color }} />
            {cat ? cat.name : 'Projet'}
            {p.status !== 'active' && <span className="chip project-status">{STATUS_LABELS[p.status]}</span>}
          </div>
          <h1>{p.title}</h1>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn" onClick={() => setEditing(true)}>
            <Pencil size={16} /> Modifier
          </button>
          <button className="btn primary" onClick={() => sheets.create({ projectId: p.id, categoryId: p.categoryId })}>
            <Plus size={18} /> Tâche
          </button>
        </div>
      </div>

      {allDone && (
        <div className="banner project-done-banner">
          <Trophy size={20} />
          <span className="grow">Toutes les tâches sont terminées. Tu peux clore le projet.</span>
          <button
            className="btn primary small"
            onClick={async () => {
              await setProjectStatus(p, 'done');
              toast('Projet terminé, bravo ! +50 XP');
            }}
          >
            Terminer le projet
          </button>
        </div>
      )}

      <div className="jlayout">
        <div className="jside">
          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
              <h2 className="card-title">Avancement</h2>
              {prog.total > 0 && <span className="goal-pct">{Math.round(prog.value * 100)} %</span>}
            </div>
            <div style={{ margin: '10px 0 8px' }}>
              <Bar value={prog.value} color={p.color} />
            </div>
            <div className="project-facts">
              <span>
                {prog.total > 0 ? `${prog.done} / ${prog.total} tâche${prog.total > 1 ? 's' : ''} terminée${prog.total > 1 ? 's' : ''}` : 'Aucune tâche pour l’instant'}
              </span>
              {p.deadline && (
                <span className={urgent ? 'pace pace-overdue' : ''}>
                  Échéance {formatDayMonth(p.deadline)} · {daysLeftLabel(left)}
                </span>
              )}
              {focusMin > 0 && (
                <span className="row" style={{ gap: 4 }}>
                  <Timer size={14} /> {formatDuration(focusMin)} de concentration
                </span>
              )}
              {goal && (
                <button className="link-btn row" style={{ gap: 4 }} onClick={() => goTo('goals')}>
                  <Target size={14} /> {goal.title}
                </button>
              )}
            </div>
            {p.status === 'done' && p.doneAt && <p className="small muted" style={{ marginTop: 8 }}>Terminé le {formatDayMonth(new Date(p.doneAt).toLocaleDateString('sv-SE'))}.</p>}
          </div>

          {p.description.trim() && (
            <div className="card">
              <Markdown body={p.description} onToggle={(line) => saveProject({ ...p, description: toggleCheckLine(p.description, line) })} />
            </div>
          )}

          <div className="card">
            <div className="card-head">
              <h2 className="card-title">
                <FileText size={18} /> Notes
              </h2>
              <button className="btn small" onClick={() => createNoteAndOpen({ projectId: p.id })}>
                <Plus size={16} /> Note
              </button>
            </div>
            {pnotes.length ? (
              <div className="list">
                {pnotes.map((n) => (
                  <NoteRow key={n.id} note={n} />
                ))}
              </div>
            ) : (
              <p className="small faint">Notes de réunion, idées, sources, brouillons… tout ce qui concerne ce projet.</p>
            )}
          </div>
        </div>

        <div className="card project-tasks">
          <div className="card-head">
            <h2 className="card-title">Tâches</h2>
            <span className="count">{remaining.length}</span>
          </div>
          <form
            className="row quick-add"
            onSubmit={(e) => {
              e.preventDefault();
              void addQuick();
            }}
          >
            <Plus size={18} className="faint" />
            <input className="input grow" placeholder="Ajouter une tâche puis Entrée" value={quick} onChange={(e) => setQuick(e.target.value)} aria-label="Nouvelle tâche" />
            {quick.trim() && <button className="btn small primary">Ajouter</button>}
          </form>
          {remaining.length ? (
            <div className="list">
              {remaining.map((t) => (
                <TaskRow key={t.id} occ={occurrence(t, t.repeat ? today : t.date ?? today)} showDate hideProject allowPlace />
              ))}
            </div>
          ) : (
            <p className="small faint" style={{ padding: '8px 0' }}>{tasks.length ? 'Plus rien à faire ici.' : 'Découpe le projet en petites tâches concrètes.'}</p>
          )}
          {events.length > 0 && (
            <>
              <h3 className="section-title" style={{ marginTop: 14 }}>Événements à venir</h3>
              <div className="list">
                {events.map((t) => (
                  <TaskRow key={t.id} occ={occurrence(t, t.date!)} showDate hideProject />
                ))}
              </div>
            </>
          )}
          {done.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <button className="btn ghost small" onClick={() => setShowDone(!showDone)}>
                <ChevronDown size={16} style={{ transform: showDone ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} />
                Terminées ou abandonnées ({done.length})
              </button>
              {showDone && (
                <div className="list">
                  {done.map((t) => (
                    <TaskRow key={t.id} occ={occurrence(t, t.date ?? today)} hideProject />
                  ))}
                </div>
              )}
            </div>
          )}
          {p.status !== 'active' && <p className="small faint" style={{ marginTop: 10 }}>Projet {STATUS_LABELS[p.status].toLowerCase()} : il n'apparaît plus sur l'accueil.</p>}
        </div>
      </div>

      {editing && <ProjectEditor project={p} isNew={false} onClose={() => setEditing(false)} />}
    </div>
  );
}

function BackLink() {
  return (
    <button className="back-link" onClick={() => goTo('projects')}>
      <ChevronLeft size={18} /> Projets
    </button>
  );
}

export function NoteRow({ note: n, folderName }: { note: Note; folderName?: { name: string; color: string; project?: boolean } }) {
  const today = useToday();
  const cc = checkCount(n.body);
  const text = snippet(n.body);
  const day = new Date(n.updatedAt).toLocaleDateString('sv-SE');
  const open = () => goTo(`projects/n/${n.id}`);
  return (
    <div className="list-item note-row" onClick={open} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && open()}>
      <div className="body">
        <div className="title row" style={{ gap: 6 }}>
          {n.pinned && <Pin size={13} className="note-pin" aria-label="Épinglée" />}
          {noteTitle(n)}
        </div>
        {text && <div className="note-snippet">{text}</div>}
        <div className="meta">
          <span>{relativeLabel(day, today)}</span>
          {folderName && (
            <span className="row" style={{ gap: 4 }}>
              {folderName.project ? <FolderKanban size={13} style={{ color: folderName.color }} /> : <span className="dot" style={{ ['--c' as string]: folderName.color }} />} {folderName.name}
            </span>
          )}
          {cc.total > 0 && (
            <span>
              ☑ {cc.done}/{cc.total}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
