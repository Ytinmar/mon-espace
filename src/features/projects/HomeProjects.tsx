import { FolderKanban } from 'lucide-react';
import { toggleTaskDone } from '../../data/actions';
import { useProjects, useToday } from '../../data/hooks';
import type { Task } from '../../data/types';
import { daysLeftLabel } from '../../domain/goals';
import { daysLeft, isUrgent, nextTask, projectProgress, projectTasks, sortProjects } from '../../domain/projects';
import { Bar, Check, useToast } from '../../ui/components';
import { goTo, projectHash } from './nav';

/** Bloc de l'accueil : projets en cours, avec la prochaine tâche à cocher directement. */
export function HomeProjects({ tasks }: { tasks: Task[] }) {
  const projects = useProjects();
  const today = useToday();
  const toast = useToast();
  if (!projects) return null;
  const active = sortProjects(projects, 'active');
  if (!active.length) return null;

  return (
    <div className="card">
      <div className="card-head">
        <h2 className="row" style={{ gap: 6 }}>
          <FolderKanban size={18} /> Projets en cours
        </h2>
        <span className="count">{active.length}</span>
      </div>
      {active.slice(0, 3).map((p) => {
        const mine = projectTasks(tasks, p.id);
        const prog = projectProgress(mine);
        const next = nextTask(mine);
        const urgent = isUrgent(p, prog, today);
        return (
          <div key={p.id} className="home-project">
            <div className="head" onClick={() => goTo(projectHash(p.id))} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && goTo(projectHash(p.id))}>
              <span className="title">{p.title}</span>
              <span className="small muted">
                {p.deadline && <span className={urgent ? 'pace pace-overdue' : ''}>{daysLeftLabel(daysLeft(p, today))}</span>}
                {prog.total > 0 && <b style={{ marginLeft: 8 }}>{Math.round(prog.value * 100)} %</b>}
              </span>
            </div>
            {prog.total > 0 && <Bar value={prog.value} color={p.color} />}
            {next && (
              <div className="home-next">
                <Check
                  on={false}
                  color={p.color}
                  label={`Terminer « ${next.title} »`}
                  onToggle={async () => {
                    await toggleTaskDone(next, next.date ?? today);
                    toast(`« ${next.title} » terminée`);
                  }}
                />
                <span>Ensuite : {next.title}</span>
              </div>
            )}
          </div>
        );
      })}
      {active.length > 3 && (
        <button className="btn ghost small" onClick={() => goTo('projects')}>
          Voir les {active.length}
        </button>
      )}
    </div>
  );
}
