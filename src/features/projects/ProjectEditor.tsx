import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { createProject, deleteProject, saveProject, setProjectStatus } from '../../data/actions';
import { useCategories, useGoals, useTasks } from '../../data/hooks';
import type { Project, ProjectStatus } from '../../data/types';
import { linesOf } from '../../domain/journal';
import { projectTasks, STATUS_LABELS } from '../../domain/projects';
import { ColorPicker, ConfirmButton, Segmented, Sheet, useToast } from '../../ui/components';
import { goTo, projectHash } from './nav';

export function ProjectEditor(props: { project: Project; isNew: boolean; initialTasks?: string[]; onClose: () => void }) {
  const [p, setP] = useState<Project>(props.project);
  const [tasksText, setTasksText] = useState((props.initialTasks ?? []).join('\n'));
  const [colorTouched, setColorTouched] = useState(!props.isNew);
  const categories = useCategories();
  const goals = (useGoals() ?? []).filter((g) => g.status === 'active' || g.id === props.project.goalId);
  const taskCount = projectTasks(useTasks() ?? [], p.id).length;
  const toast = useToast();
  const set = (patch: Partial<Project>) => setP((prev) => ({ ...prev, ...patch }));
  const valid = p.title.trim().length > 0;

  async function save() {
    if (!valid) return;
    if (props.isNew) {
      await createProject(p, linesOf(tasksText));
      toast('Projet créé');
      props.onClose();
      goTo(projectHash(p.id));
      return;
    }
    const statusChanged = p.status !== props.project.status;
    await saveProject({ ...p, status: props.project.status });
    if (statusChanged) await setProjectStatus(p, p.status);
    toast(statusChanged && p.status === 'done' ? 'Projet terminé, bravo ! +50 XP' : 'Projet enregistré');
    props.onClose();
  }

  return (
    <Sheet
      title={props.isNew ? 'Nouveau projet' : 'Modifier le projet'}
      onClose={props.onClose}
      footer={
        <>
          {props.isNew ? (
            <span />
          ) : (
            <ConfirmButton
              label="Supprimer"
              confirmLabel={taskCount ? `Supprimer le projet et ses ${taskCount} tâche${taskCount > 1 ? 's' : ''} ?` : 'Supprimer le projet ?'}
              onConfirm={async () => {
                await deleteProject(p.id);
                toast('Projet supprimé (ses notes sont conservées)');
                props.onClose();
                goTo('projects');
              }}
            />
          )}
          <div className="row">
            <button className="btn" onClick={props.onClose}>Annuler</button>
            <button className="btn primary" disabled={!valid} onClick={save}>{props.isNew ? 'Créer' : 'Enregistrer'}</button>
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
        <input className="input title-input" placeholder="Ex. Mémoire, Déménagement, Site perso…" value={p.title} autoFocus={props.isNew} onChange={(e) => set({ title: e.target.value })} aria-label="Nom du projet" />
        <div className="field" style={{ marginTop: 8 }}>
          <label htmlFor="project-desc">Description (facultatif)</label>
          <textarea id="project-desc" className="textarea" style={{ minHeight: 64 }} value={p.description} onChange={(e) => set({ description: e.target.value })} placeholder="Le but du projet, ce qui compte, les liens utiles…" />
        </div>

        {props.isNew && (
          <div className="field">
            <label htmlFor="project-tasks">Premières tâches <span className="faint">(une par ligne, facultatif)</span></label>
            <textarea id="project-tasks" className="textarea" style={{ minHeight: 96 }} value={tasksText} onChange={(e) => setTasksText(e.target.value)} placeholder={'Choisir le sujet\nFaire le plan\nRédiger l’introduction'} />
            <span className="small faint">Tu pourras ensuite leur donner une date, une priorité, une échéance et des sous-tâches.</span>
          </div>
        )}

        <div className="field">
          <label>Catégorie</label>
          <div className="row wrap">
            <button type="button" className={`chip ${!p.categoryId ? 'tinted' : ''}`} style={{ ['--c' as string]: 'var(--ink-2)', minHeight: 32, border: 0 }} onClick={() => set({ categoryId: undefined })}>
              Aucune
            </button>
            {categories.map((c) => (
              <button
                type="button"
                key={c.id}
                className={`chip ${p.categoryId === c.id ? 'tinted' : ''}`}
                style={{ ['--c' as string]: c.color, minHeight: 32, border: 0 }}
                onClick={() => set({ categoryId: c.id, color: colorTouched ? p.color : c.color })}
              >
                <span className="dot" style={{ ['--c' as string]: c.color }} /> {c.name}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label>Couleur</label>
          <ColorPicker
            value={p.color}
            onChange={(color) => {
              setColorTouched(true);
              set({ color });
            }}
          />
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="project-deadline">Date limite (facultatif)</label>
            <div className="row">
              <input id="project-deadline" type="date" className="input" value={p.deadline ?? ''} onChange={(e) => set({ deadline: e.target.value || undefined })} />
              {p.deadline && (
                <button type="button" className="icon-btn" aria-label="Retirer la date limite" onClick={() => set({ deadline: undefined })}>
                  <Trash2 size={17} />
                </button>
              )}
            </div>
          </div>
          {goals.length > 0 && (
            <div className="field">
              <label htmlFor="project-goal">Objectif (facultatif)</label>
              <select id="project-goal" className="select" value={p.goalId ?? ''} onChange={(e) => set({ goalId: e.target.value || undefined })}>
                <option value="">Aucun</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>{g.title}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        {!props.isNew && (
          <div className="field">
            <label>État</label>
            <Segmented<ProjectStatus>
              label="État du projet"
              value={p.status}
              onChange={(status) => set({ status })}
              options={(['active', 'paused', 'done'] as const).map((v) => ({ value: v, label: STATUS_LABELS[v] }))}
            />
            {p.status === 'paused' && <span className="small faint">Un projet en pause n'apparaît plus sur l'accueil ; ses tâches datées restent dans le planning.</span>}
          </div>
        )}
      </form>
    </Sheet>
  );
}
