import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { deleteTask, postponeTask, saveTask, setTaskAbandoned, uid } from '../../data/actions';
import { useCategories, useGoals, useProjects } from '../../data/hooks';
import type { DayKey, Priority, Repeat, Task } from '../../data/types';
import { addDays, formatLong, todayKey, weekday } from '../../domain/dates';
import { occurrence } from '../../domain/tasks';
import { ConfirmButton, DaysPicker, Segmented, Sheet, useToast } from '../../ui/components';

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];

type RepeatChoice = 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly';

function repeatChoice(r?: Repeat): RepeatChoice {
  if (!r) return 'none';
  if (r.freq === 'weekly') return r.interval === 2 ? 'biweekly' : 'weekly';
  return r.freq;
}

/**
 * Création / modification d'une tâche ou d'un événement.
 * `day` : l'occurrence concernée (pour les actions « cette fois-ci » des éléments récurrents).
 */
export function TaskEditor(props: { task: Task; isNew: boolean; day?: DayKey; onClose: () => void }) {
  const [t, setT] = useState<Task>(props.task);
  const [newSub, setNewSub] = useState('');
  const categories = useCategories();
  const goals = useGoals() ?? [];
  const goalChoices = goals.filter((g) => g.status === 'active' || g.id === props.task.goalId);
  const projectChoices = (useProjects() ?? []).filter((p) => p.status !== 'done' || p.id === props.task.projectId);
  const toast = useToast();
  const set = (patch: Partial<Task>) => setT((prev) => ({ ...prev, ...patch }));
  const isEvent = t.kind === 'event';
  const rc = repeatChoice(t.repeat);
  const day = props.day ?? t.date;
  const occ = day ? occurrence(props.task, day) : undefined;

  const valid = t.title.trim().length > 0 && (!isEvent || (!!t.date && !!t.start));

  async function save() {
    if (!valid) return;
    let task = { ...t };
    if (task.kind === 'event') task.goalId = undefined;
    if (newSub.trim()) task.subtasks = [...task.subtasks, { id: uid(), title: newSub.trim(), done: false }];
    if (!task.date) task.repeat = undefined;
    if (task.repeat?.freq === 'weekly' && !task.repeat.byDay?.length && task.date)
      task.repeat = { ...task.repeat, byDay: [weekday(task.date)] };
    // une tâche déplacée à une date ultérieure compte comme « reportée »
    if (!props.isNew && !task.repeat && props.task.date && task.date && task.date > props.task.date && task.status === 'todo')
      task.postponedCount = props.task.postponedCount + 1;
    await saveTask(task);
    toast(props.isNew ? (isEvent ? 'Événement ajouté' : 'Tâche ajoutée') : 'Modifications enregistrées');
    props.onClose();
  }

  function setRepeat(choice: RepeatChoice) {
    if (choice === 'none') return set({ repeat: undefined });
    const base = t.date ?? todayKey();
    if (!t.date) set({ date: base });
    const until = t.repeat?.until;
    if (choice === 'daily') set({ repeat: { freq: 'daily', interval: 1, until } });
    if (choice === 'monthly') set({ repeat: { freq: 'monthly', interval: 1, until } });
    if (choice === 'weekly' || choice === 'biweekly')
      set({ repeat: { freq: 'weekly', interval: choice === 'biweekly' ? 2 : 1, byDay: t.repeat?.byDay?.length ? t.repeat.byDay : [weekday(base)], until } });
  }

  const footer = (
    <>
      {props.isNew ? (
        <span />
      ) : (
        <ConfirmButton
          label="Supprimer"
          confirmLabel={t.repeat ? 'Supprimer toute la série ?' : 'Confirmer la suppression'}
          onConfirm={async () => {
            await deleteTask(t.id);
            toast('Supprimé');
            props.onClose();
          }}
        />
      )}
      <div className="row">
        <button className="btn" onClick={props.onClose}>Annuler</button>
        <button className="btn primary" disabled={!valid} onClick={save}>
          {props.isNew ? 'Ajouter' : 'Enregistrer'}
        </button>
      </div>
    </>
  );

  return (
    <Sheet title={props.isNew ? (isEvent ? 'Nouvel événement' : 'Nouvelle tâche') : isEvent ? "Modifier l'événement" : 'Modifier la tâche'} onClose={props.onClose} footer={footer}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input
          className="input title-input"
          placeholder={isEvent ? 'Ex. Cours de droit, rendez-vous…' : 'Ex. Réviser le chapitre 3…'}
          value={t.title}
          autoFocus={props.isNew}
          onChange={(e) => set({ title: e.target.value })}
          aria-label="Titre"
        />

        <div className="field" style={{ marginTop: 8 }}>
          <Segmented
            label="Type"
            value={t.kind}
            onChange={(kind) => set(kind === 'event' ? { kind, start: t.start ?? '09:00', date: t.date ?? todayKey(), duration: t.duration || 60 } : { kind })}
            options={[
              { value: 'task', label: 'Tâche à faire' },
              { value: 'event', label: 'Événement à horaire fixe' },
            ]}
          />
        </div>

        <div className="field">
          <label>Jour</label>
          <div className="row wrap">
            <input
              type="date"
              className="input"
              style={{ maxWidth: 200 }}
              value={t.date ?? ''}
              onChange={(e) => set({ date: e.target.value || undefined })}
            />
            <button type="button" className="btn small" onClick={() => set({ date: todayKey() })}>Aujourd'hui</button>
            <button type="button" className="btn small" onClick={() => set({ date: addDays(todayKey(), 1) })}>Demain</button>
            {!isEvent && (
              <button type="button" className="btn small" onClick={() => set({ date: undefined, start: undefined, repeat: undefined })}>
                À planifier plus tard
              </button>
            )}
          </div>
        </div>

        {t.date && (
          <>
            {!isEvent && (
              <div className="toggle-row">
                <span>
                  <b style={{ fontWeight: 600 }}>Horaire précis</b>
                  <span className="muted small" style={{ display: 'block' }}>
                    Sinon, la tâche reste flexible dans la journée
                  </span>
                </span>
                <input
                  type="checkbox"
                  className="switch"
                  checked={!!t.start}
                  onChange={(e) => set({ start: e.target.checked ? '09:00' : undefined })}
                  aria-label="Horaire précis"
                />
              </div>
            )}
            <div className="field-row">
              {t.start && (
                <div className="field">
                  <label>Début</label>
                  <input type="time" className="input" value={t.start} step={300} onChange={(e) => set({ start: e.target.value || '09:00' })} />
                </div>
              )}
              <div className="field">
                <label>{t.start ? 'Durée' : 'Durée estimée'}</label>
                <select className="select" value={t.duration} onChange={(e) => set({ duration: Number(e.target.value) })}>
                  {[...new Set([...DURATIONS, t.duration])].sort((a, b) => a - b).map((d) => (
                    <option key={d} value={d}>{d < 60 ? `${d} min` : `${Math.floor(d / 60)} h${d % 60 ? ` ${d % 60}` : ''}`}</option>
                  ))}
                </select>
              </div>
            </div>
          </>
        )}
        {!t.date && !isEvent && (
          <div className="field">
            <label>Durée estimée</label>
            <select className="select" value={t.duration} onChange={(e) => set({ duration: Number(e.target.value) })}>
              {DURATIONS.map((d) => (
                <option key={d} value={d}>{d < 60 ? `${d} min` : `${Math.floor(d / 60)} h${d % 60 ? ` ${d % 60}` : ''}`}</option>
              ))}
            </select>
          </div>
        )}

        <div className="field">
          <label>Répétition</label>
          <select className="select" value={rc} onChange={(e) => setRepeat(e.target.value as RepeatChoice)}>
            <option value="none">Jamais</option>
            <option value="daily">Tous les jours</option>
            <option value="weekly">Chaque semaine</option>
            <option value="biweekly">Toutes les 2 semaines</option>
            <option value="monthly">Tous les mois</option>
          </select>
        </div>
        {t.repeat?.freq === 'weekly' && (
          <div className="field">
            <label>Jours</label>
            <DaysPicker value={t.repeat.byDay ?? []} onChange={(byDay) => set({ repeat: { ...t.repeat!, byDay } })} />
          </div>
        )}
        {t.repeat && (
          <div className="field">
            <label>Jusqu'au (facultatif)</label>
            <input
              type="date"
              className="input"
              style={{ maxWidth: 200 }}
              value={t.repeat.until ?? ''}
              min={t.date}
              onChange={(e) => set({ repeat: { ...t.repeat!, until: e.target.value || undefined } })}
            />
          </div>
        )}

        {!isEvent && (
          <>
            <div className="field">
              <label>Priorité</label>
              <Segmented<Priority>
                label="Priorité"
                value={t.priority}
                onChange={(priority) => set({ priority })}
                options={[
                  { value: 0, label: 'Aucune' },
                  { value: 1, label: 'Basse' },
                  { value: 2, label: 'Moyenne' },
                  { value: 3, label: 'Haute' },
                ]}
              />
            </div>
            {!t.repeat && (
              <div className="field">
                <label>Échéance (facultatif)</label>
                <input type="date" className="input" style={{ maxWidth: 200 }} value={t.dueDate ?? ''} onChange={(e) => set({ dueDate: e.target.value || undefined })} />
              </div>
            )}
          </>
        )}

        <div className="field">
          <label>Catégorie</label>
          <div className="row wrap">
            <button type="button" className={`chip ${!t.categoryId ? 'tinted' : ''}`} style={{ ['--c' as string]: 'var(--ink-2)', minHeight: 32, border: 0 }} onClick={() => set({ categoryId: undefined })}>
              Aucune
            </button>
            {categories.map((c) => (
              <button
                type="button"
                key={c.id}
                className={`chip ${t.categoryId === c.id ? 'tinted' : ''}`}
                style={{ ['--c' as string]: c.color, minHeight: 32, border: 0 }}
                onClick={() => set({ categoryId: c.id })}
              >
                <span className="dot" style={{ ['--c' as string]: c.color }} /> {c.name}
              </button>
            ))}
          </div>
        </div>

        {projectChoices.length > 0 && (
          <div className="field">
            <label htmlFor="task-project">Projet</label>
            <select
              id="task-project"
              className="select"
              style={{ maxWidth: 360 }}
              value={t.projectId ?? ''}
              onChange={(e) => {
                const p = projectChoices.find((x) => x.id === e.target.value);
                set({ projectId: p?.id, categoryId: t.categoryId ?? p?.categoryId });
              }}
            >
              <option value="">Aucun</option>
              {projectChoices.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            {t.projectId && !t.date && !isEvent && <p className="small faint" style={{ marginTop: 4 }}>Sans date, la tâche reste rangée dans son projet (elle n'apparaît pas dans « À planifier »).</p>}
          </div>
        )}

        {!isEvent && goalChoices.length > 0 && (
          <div className="field">
            <label htmlFor="task-goal">Objectif</label>
            <select id="task-goal" className="select" style={{ maxWidth: 360 }} value={t.goalId ?? ''} onChange={(e) => set({ goalId: e.target.value || undefined })}>
              <option value="">Aucun</option>
              {goalChoices.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
            {t.goalId && t.repeat && <p className="small faint" style={{ marginTop: 4 }}>Une tâche récurrente reste liée mais ne compte pas dans le pourcentage.</p>}
          </div>
        )}

        {!isEvent && (
          <div className="field">
            <label>Sous-tâches</label>
            <div className="list">
              {t.subtasks.map((s) => (
                <div key={s.id} className="row" style={{ minHeight: 40 }}>
                  <input
                    type="checkbox"
                    checked={s.done}
                    onChange={() => set({ subtasks: t.subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) })}
                    style={{ width: 20, height: 20, accentColor: 'var(--accent)' }}
                    aria-label={`Sous-tâche ${s.title}`}
                  />
                  <input
                    className="input grow"
                    style={{ minHeight: 36, padding: '6px 10px' }}
                    value={s.title}
                    onChange={(e) => set({ subtasks: t.subtasks.map((x) => (x.id === s.id ? { ...x, title: e.target.value } : x)) })}
                  />
                  <button type="button" className="icon-btn" aria-label="Retirer" onClick={() => set({ subtasks: t.subtasks.filter((x) => x.id !== s.id) })}>
                    <Trash2 size={17} />
                  </button>
                </div>
              ))}
              <div className="row" style={{ minHeight: 40 }}>
                <Plus size={18} className="faint" />
                <input
                  className="input grow"
                  style={{ minHeight: 36, padding: '6px 10px' }}
                  placeholder="Ajouter une sous-tâche"
                  value={newSub}
                  onChange={(e) => setNewSub(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (!newSub.trim()) return;
                      set({ subtasks: [...t.subtasks, { id: uid(), title: newSub.trim(), done: false }] });
                      setNewSub('');
                    }
                  }}
                />
              </div>
            </div>
          </div>
        )}

        <div className="field">
          <label>Notes</label>
          <textarea className="textarea" value={t.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} placeholder="Détails, liens, idées…" />
        </div>

        {!props.isNew && !isEvent && occ && day && (
          <div className="card" style={{ background: 'var(--surface-2)', boxShadow: 'none', padding: 12 }}>
            <p className="small muted" style={{ marginBottom: 8 }}>
              {t.repeat ? `Occurrence du ${formatLong(day).toLowerCase()}` : 'Actions rapides'}
            </p>
            <div className="row wrap">
              {!t.repeat && occ && !occ.done && (
                <button
                  type="button"
                  className="btn small"
                  onClick={async () => {
                    await postponeTask(props.task, addDays(day < todayKey() ? todayKey() : day, day < todayKey() ? 0 : 1), undefined);
                    toast(day < todayKey() ? "Reportée à aujourd'hui" : 'Reportée à demain');
                    props.onClose();
                  }}
                >
                  {day < todayKey() ? "Reporter à aujourd'hui" : 'Reporter à demain'}
                </button>
              )}
              <button
                type="button"
                className="btn small"
                onClick={async () => {
                  await setTaskAbandoned(props.task, day, !occ.abandoned);
                  toast(occ.abandoned ? 'Tâche rétablie' : 'Tâche abandonnée');
                  props.onClose();
                }}
              >
                {occ.abandoned ? 'Rétablir' : t.repeat ? 'Abandonner cette fois-ci' : 'Abandonner'}
              </button>
            </div>
          </div>
        )}
        {t.repeat && !props.isNew && (
          <p className="small faint" style={{ marginTop: 10 }}>Les modifications s'appliquent à toutes les occurrences.</p>
        )}
      </form>
    </Sheet>
  );
}
