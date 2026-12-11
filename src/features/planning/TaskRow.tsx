import { CalendarClock, FolderKanban, ListChecks, Repeat as RepeatIcon } from 'lucide-react';
import { toggleTaskDone } from '../../data/actions';
import { useCategoryMap, useProjects } from '../../data/hooks';
import { formatDuration, fromMinutes, relativeLabel, todayKey, toMinutes } from '../../domain/dates';
import type { Occurrence } from '../../domain/tasks';
import { Check } from '../../ui/components';
import { useTaskSheets } from './TaskSheets';

/** Ligne de tâche ou d'événement, utilisée dans le tableau de bord et le planning. */
export function TaskRow(props: { occ: Occurrence; showDate?: boolean; allowPlace?: boolean; hideProject?: boolean }) {
  const { task, day, done, abandoned } = props.occ;
  const cats = useCategoryMap();
  const sheets = useTaskSheets();
  const projects = useProjects();
  const cat = task.categoryId ? cats.get(task.categoryId) : undefined;
  const project = task.projectId && !props.hideProject ? projects?.find((p) => p.id === task.projectId) : undefined;
  const color = cat?.color;
  const isEvent = task.kind === 'event';
  const subDone = task.subtasks.filter((s) => s.done).length;
  const today = todayKey();
  const overdueDue = task.dueDate && !done && task.dueDate < today;

  return (
    <div className={`list-item ${done ? 'done' : ''} ${abandoned ? 'abandoned' : ''}`}>
      {isEvent ? (
        <span style={{ width: 26, display: 'grid', placeItems: 'center' }}>
          <span style={{ width: 4, height: 30, borderRadius: 4, background: color ?? 'var(--accent)' }} />
        </span>
      ) : (
        <Check on={done} color={color} label={done ? `Marquer « ${task.title} » comme non fait` : `Terminer « ${task.title} »`} onToggle={() => toggleTaskDone(task, day)} />
      )}
      <div className="body" onClick={() => sheets.edit(task, day)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && sheets.edit(task, day)}>
        <div className="title">{task.title}</div>
        <div className="meta">
          {task.start && (
            <span>
              {task.start} – {fromMinutes(toMinutes(task.start) + task.duration)}
            </span>
          )}
          {!task.start && !isEvent && task.date && <span>{formatDuration(task.duration)}</span>}
          {props.showDate && task.date && <span>{relativeLabel(day, today)}</span>}
          {cat && (
            <span className="row" style={{ gap: 4 }}>
              <span className="dot" style={{ ['--c' as string]: cat.color }} />
              {cat.name}
            </span>
          )}
          {project && (
            <span className="row" style={{ gap: 3 }}>
              <FolderKanban size={13} style={{ color: project.color }} /> {project.title}
            </span>
          )}
          {task.priority > 0 && !isEvent && <span className={`prio-${task.priority}`}>{'!'.repeat(task.priority)}</span>}
          {task.subtasks.length > 0 && (
            <span className="row" style={{ gap: 3 }}>
              <ListChecks size={13} /> {subDone}/{task.subtasks.length}
            </span>
          )}
          {task.repeat && <RepeatIcon size={13} aria-label="Récurrent" />}
          {task.dueDate && !done && (
            <span style={{ color: overdueDue ? 'var(--danger)' : undefined }}>Échéance {relativeLabel(task.dueDate, today).toLowerCase()}</span>
          )}
          {abandoned && <span>Abandonnée</span>}
        </div>
      </div>
      {props.allowPlace && !isEvent && !task.start && !task.repeat && !done && !abandoned && (
        <button className="icon-btn" aria-label={`Placer « ${task.title} » dans un créneau libre`} title="Placer dans un créneau libre" onClick={() => sheets.place(task, task.date)}>
          <CalendarClock size={19} />
        </button>
      )}
    </div>
  );
}
