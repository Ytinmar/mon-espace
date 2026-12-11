import { AlertTriangle, CheckCircle2, Clock, FileText, Flame, FolderKanban, Minus, Pencil, Plus, RotateCcw, Trophy, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { saveGoal, setGoalStatus, toggleMilestone, uid } from '../../data/actions';
import { useCategoryMap, useGoalSnapshots, useHabits, useNotes, useProjects, useSettings, useTasks, useToday } from '../../data/hooks';
import type { Goal } from '../../data/types';
import { formatDayMonth, formatLong, toKey } from '../../domain/dates';
import { daysLeftLabel, goalPace, goalProgress, historySeries, type PaceStatus } from '../../domain/goals';
import { completionRate, currentStreak, isWeekly } from '../../domain/habits';
import { occurrence } from '../../domain/tasks';
import { noteTitle } from '../../domain/notes';
import { projectProgress, projectTasks, STATUS_LABELS } from '../../domain/projects';
import { goTo, noteHash, projectHash } from '../projects/nav';
import { Check, ConfirmButton, Ring, Sheet, useToast } from '../../ui/components';
import { useLogsByHabit } from '../habits/HabitsPage';
import { TaskRow } from '../planning/TaskRow';
import { useTaskSheets } from '../planning/TaskSheets';
import { ProgressChart } from './ProgressChart';

export function PaceBadge({ status, label }: { status: PaceStatus; label: string }) {
  if (status === 'none') return null;
  const Icon = status === 'behind' ? Clock : status === 'overdue' ? AlertTriangle : status === 'ahead' ? TrendingUp : CheckCircle2;
  return (
    <span className={`pace pace-${status}`}>
      <Icon size={13} /> {label}
    </span>
  );
}

export function GoalDetail(props: { goal: Goal; onClose: () => void; onEdit: () => void }) {
  const g = props.goal;
  const today = useToday();
  const tasks = useTasks() ?? [];
  const habits = useHabits(true) ?? [];
  const logs = useLogsByHabit();
  const settings = useSettings();
  const cats = useCategoryMap();
  const snapshots = useGoalSnapshots(g.id);
  const sheets = useTaskSheets();
  const toast = useToast();
  const [newStep, setNewStep] = useState('');
  const rest = useMemo(() => new Set(settings.restDates), [settings.restDates]);

  const progress = goalProgress(g, tasks);
  const pace = goalPace(g, progress.value, today);
  const linked = tasks.filter((t) => t.goalId === g.id).sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || (a.date ?? '9') .localeCompare(b.date ?? '9'));
  const linkedHabits = habits.filter((h) => g.habitIds.includes(h.id));
  const linkedProjects = (useProjects() ?? []).filter((p) => p.goalId === g.id);
  const linkedNotes = (useNotes() ?? []).filter((n) => n.goalId === g.id && (n.title.trim() || n.body.trim()));
  const cat = g.categoryId ? cats.get(g.categoryId) : undefined;
  const series = historySeries(snapshots, progress.value, today);
  const chartEnd = g.deadline && g.deadline > today ? g.deadline : today;
  const complete = progress.value >= 1 && g.status === 'active';

  // Historique réel : étapes cochées, tâches terminées, objectif atteint
  const events = [
    ...g.milestones.filter((m) => m.done && m.doneAt).map((m) => ({ at: m.doneAt!, text: `Étape franchie : ${m.title}` })),
    ...linked.filter((t) => t.status === 'done' && t.doneAt).map((t) => ({ at: t.doneAt!, text: `Tâche terminée : ${t.title}` })),
    ...(g.achievedAt ? [{ at: g.achievedAt, text: 'Objectif atteint' }] : []),
    { at: g.createdAt, text: 'Objectif créé' },
  ].sort((a, b) => b.at - a.at);

  const setNumeric = (v: number) => saveGoal({ ...g, current: Math.max(0, Math.round(v * 100) / 100) });

  return (
    <Sheet
      title={g.title}
      onClose={props.onClose}
      width={760}
      footer={
        <>
          <div className="row">
            <button className="btn" onClick={props.onEdit}>
              <Pencil size={16} /> Modifier
            </button>
            {g.status === 'active' && (
              <ConfirmButton
                className="btn"
                label="Abandonner"
                confirmLabel="Confirmer l'abandon"
                onConfirm={async () => {
                  await setGoalStatus(g, 'abandoned');
                  toast('Objectif mis de côté');
                }}
              />
            )}
          </div>
          {g.status === 'active' ? (
            <button
              className="btn primary"
              onClick={async () => {
                await setGoalStatus(g, 'achieved');
                toast('Bravo ! Objectif atteint (+100 XP)');
              }}
            >
              <Trophy size={16} /> Marquer comme atteint
            </button>
          ) : (
            <button
              className="btn"
              onClick={async () => {
                await setGoalStatus(g, 'active');
                toast('Objectif repris');
              }}
            >
              <RotateCcw size={16} /> Reprendre
            </button>
          )}
        </>
      }
    >
      <div className="goal-hero">
        <Ring value={progress.value} size={112} stroke={11} color={g.color}>
          <b style={{ fontSize: 24 }}>{Math.round(progress.value * 100)}%</b>
        </Ring>
        <div className="grow">
          <div className="row wrap" style={{ gap: 6, marginBottom: 6 }}>
            {cat && (
              <span className="chip tinted" style={{ ['--c' as string]: cat.color }}>
                {cat.name}
              </span>
            )}
            {g.status === 'achieved' && (
              <span className="pace pace-ahead">
                <Trophy size={13} /> Atteint le {formatDayMonth(toKey(new Date(g.achievedAt ?? Date.now())))}
              </span>
            )}
            {g.status === 'abandoned' && <span className="chip">Abandonné</span>}
            {g.status === 'active' && <PaceBadge status={pace.status} label={pace.label} />}
          </div>
          <p style={{ fontWeight: 600 }}>{progress.label}</p>
          <p className="muted small" style={{ marginTop: 2 }}>
            Depuis le {formatDayMonth(g.startDate)}
            {g.deadline && ` · date limite le ${formatDayMonth(g.deadline)} (${daysLeftLabel(pace.daysLeft)})`}
          </p>
          {g.description && <p className="muted" style={{ marginTop: 8 }}>{g.description}</p>}
        </div>
      </div>

      {complete && (
        <div className="banner" style={{ marginTop: 14 }}>
          <Trophy size={18} />
          <span className="grow">Tout est fait ! Marque l'objectif comme atteint pour le célébrer.</span>
        </div>
      )}

      {g.progressMode === 'numeric' && g.status === 'active' && (
        <div className="card goal-update">
          <span style={{ fontWeight: 600 }}>Mettre à jour</span>
          <div className="counter" style={{ ['--c' as string]: g.color }}>
            <button className="icon-btn" aria-label="Diminuer" onClick={() => setNumeric((g.current ?? 0) - 1)}>
              <Minus size={17} />
            </button>
            <input
              type="number"
              inputMode="decimal"
              className="input"
              style={{ width: 90, textAlign: 'center', minHeight: 38 }}
              value={g.current ?? 0}
              onChange={(e) => setNumeric(Number(e.target.value))}
              aria-label="Valeur actuelle"
            />
            <button className="icon-btn counter-plus" aria-label="Augmenter" onClick={() => setNumeric((g.current ?? 0) + 1)}>
              <Plus size={17} />
            </button>
          </div>
          <span className="muted">/ {g.target} {g.unit}</span>
        </div>
      )}
      {g.progressMode === 'manual' && g.status === 'active' && (
        <div className="card goal-update">
          <span style={{ fontWeight: 600 }}>Où en es-tu ?</span>
          <input type="range" className="grow" min={0} max={100} step={5} value={g.manualProgress ?? 0} onChange={(e) => saveGoal({ ...g, manualProgress: Number(e.target.value) })} style={{ accentColor: g.color }} aria-label="Progression" />
          <b>{Math.round(g.manualProgress ?? 0)} %</b>
        </div>
      )}

      <div className="section-title">Évolution</div>
      <ProgressChart points={series} start={g.startDate} end={chartEnd} deadline={g.deadline} color={g.color} />
      {series.length < 2 && <p className="small faint">Le graphique se remplira au fil de ta progression (un point par jour où elle change).</p>}

      <div className="section-title">Étapes {g.milestones.length > 0 && `(${g.milestones.filter((m) => m.done).length}/${g.milestones.length})`}</div>
      <div className="list">
        {g.milestones.map((m) => (
          <div key={m.id} className={`list-item ${m.done ? 'done' : ''}`}>
            <Check on={m.done} color={g.color} label={m.done ? `Décocher « ${m.title} »` : `Valider « ${m.title} »`} onToggle={() => toggleMilestone(g, m.id)} />
            <div className="body">
              <div className="title">{m.title}</div>
              {(m.dueDate || (m.done && m.doneAt)) && (
                <div className="meta">
                  {m.done && m.doneAt ? `Fait le ${formatDayMonth(toKey(new Date(m.doneAt)))}` : `Prévue le ${formatDayMonth(m.dueDate!)}`}
                  {!m.done && m.dueDate && m.dueDate < today && <span style={{ color: 'var(--danger)' }}>· en retard</span>}
                </div>
              )}
            </div>
          </div>
        ))}
        <form
          className="row"
          style={{ minHeight: 46 }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newStep.trim()) return;
            await saveGoal({ ...g, milestones: [...g.milestones, { id: uid(), title: newStep.trim(), done: false }] });
            setNewStep('');
          }}
        >
          <Plus size={18} className="faint" />
          <input className="input grow" style={{ minHeight: 38, padding: '6px 10px' }} placeholder="Ajouter une étape" value={newStep} onChange={(e) => setNewStep(e.target.value)} />
          <button className="btn small" type="submit" disabled={!newStep.trim()}>Ajouter</button>
        </form>
      </div>

      <div className="section-title">Tâches liées {linked.length > 0 && `(${linked.filter((t) => t.status === 'done').length}/${linked.length})`}</div>
      {linked.length > 0 ? (
        <div className="list">
          {linked.map((t) => (
            <TaskRow key={t.id} occ={t.repeat ? occurrence(t, today) : occurrence(t, t.date ?? today)} showDate />
          ))}
        </div>
      ) : (
        <p className="small muted">Aucune tâche liée pour l'instant.</p>
      )}
      <button className="btn ghost" onClick={() => sheets.create({ goalId: g.id, categoryId: g.categoryId })}>
        <Plus size={17} /> Ajouter une tâche liée
      </button>
      {linked.some((t) => t.repeat) && <p className="small faint">Les tâches récurrentes ne comptent pas dans le pourcentage.</p>}

      {linkedHabits.length > 0 && logs && (
        <>
          <div className="section-title">Habitudes liées</div>
          <div className="list">
            {linkedHabits.map((h) => {
              const l = logs.get(h.id) ?? new Map();
              const r = completionRate(h, l, today, 30, rest);
              const s = currentStreak(h, l, today, rest);
              return (
                <div key={h.id} className="list-item">
                  <span className="habit-swatch" style={{ background: h.color, width: 8, height: 28 }} />
                  <div className="body">
                    <div className="title">{h.name}</div>
                    <div className="meta">
                      {r.rate === null ? 'Pas encore de données' : `${Math.round(r.rate * 100)} % de réussite sur 30 jours`}
                      {s > 0 && (
                        <span className="streak">
                          <Flame size={13} /> {s} {isWeekly(h) ? 'sem.' : 'j'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {(linkedProjects.length > 0 || linkedNotes.length > 0) && (
        <>
          <div className="section-title">Projets et notes liés</div>
          <div className="list">
            {linkedProjects.map((p) => {
              const pr = projectProgress(projectTasks(tasks, p.id));
              return (
                <div key={p.id} className="list-item">
                  <FolderKanban size={20} style={{ color: p.color, flex: 'none' }} />
                  <div className="body" role="button" tabIndex={0} onClick={() => { props.onClose(); goTo(projectHash(p.id)); }}>
                    <div className="title">{p.title}</div>
                    <div className="meta">
                      {p.status !== 'active' && <span>{STATUS_LABELS[p.status]}</span>}
                      <span>{pr.total ? `${pr.done}/${pr.total} tâches · ${Math.round(pr.value * 100)} %` : 'Aucune tâche'}</span>
                    </div>
                  </div>
                </div>
              );
            })}
            {linkedNotes.map((n) => (
              <div key={n.id} className="list-item">
                <FileText size={20} className="faint" style={{ flex: 'none' }} />
                <div className="body" role="button" tabIndex={0} onClick={() => { props.onClose(); goTo(noteHash(n.id)); }}>
                  <div className="title">{noteTitle(n)}</div>
                </div>
              </div>
            ))}
          </div>
          <p className="small faint">Un projet lié ne change pas le pourcentage de l'objectif : il le détaille.</p>
        </>
      )}

      <div className="section-title">Historique</div>
      <div className="timeline-list">
        {events.slice(0, 12).map((e, i) => (
          <div key={i} className="tl-event">
            <span className="tl-dot" style={{ background: g.color }} />
            <span className="grow">{e.text}</span>
            <span className="faint small">{formatLong(toKey(new Date(e.at)))}</span>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
