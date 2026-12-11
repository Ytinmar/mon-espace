import { Check, Coffee, Pause, Play, Plus, SkipForward, Square, Timer, Volume2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  deleteFocusPreset,
  deleteFocusSession,
  focusPause,
  focusSetPreset,
  focusSetTask,
  focusSkip,
  focusStart,
  focusStop,
  saveFocusPreset,
  toggleTaskDone,
  uid,
  updateFocusOptions,
} from '../../data/actions';
import { useFocusSessions, useProjects, useSettings, useTasks, useToday } from '../../data/hooks';
import type { FocusPreset, FocusSession, Task } from '../../data/types';
import { addDays, formatDayMonth, formatShort, WEEKDAYS_ABBR, weekday } from '../../domain/dates';
import { focusSummary, formatClock, formatMinutes, idleTimer, minutesByDay, PHASE_LABELS, remainingMs } from '../../domain/focus';
import { inboxTasks, occurrencesOn, overdueTasks } from '../../domain/tasks';
import { projectTasks, remainingTasks } from '../../domain/projects';
import { ConfirmButton, Ring, Segmented, Sheet, useToast } from '../../ui/components';
import { chime, unlockAudio } from '../../ui/sound';
import { BarChart } from '../stats/Charts';
import '../stats/stats.css';
import { useTicker } from './FocusEngine';
import './focus.css';

export function FocusPage() {
  const settings = useSettings();
  const tasks = useTasks();
  const sessions = useFocusSessions();
  const today = useToday();
  const toast = useToast();
  const [editing, setEditing] = useState<FocusPreset | null>(null);
  const preset = settings.focusPresets.find((p) => p.id === settings.focusPresetId) ?? settings.focusPresets[0];
  const t = settings.focusTimer ?? idleTimer(preset);
  const now = useTicker(t.running);
  const started = t.running || !!t.phaseStartedAt;

  const projects = useProjects();
  const { choices, groups } = useMemo(() => {
    if (!tasks) return { choices: [], groups: [] };
    const seen = new Set<string>();
    const out: Task[] = [];
    const add = (x: Task, list = out) => {
      if (x.kind !== 'task' || seen.has(x.id)) return;
      seen.add(x.id);
      list.push(x);
    };
    occurrencesOn(tasks, today).filter((o) => !o.done && !o.abandoned).forEach((o) => add(o.task));
    overdueTasks(tasks, today).forEach((x) => add(x));
    inboxTasks(tasks).forEach((x) => add(x));
    const cur = t.taskId ? tasks.find((x) => x.id === t.taskId) : undefined;
    if (cur && !cur.projectId) add(cur);
    // projets en cours : le projet entier, ou une de ses tâches restantes
    const groups = (projects ?? [])
      .filter((p) => p.status === 'active' || p.id === t.projectId || p.id === cur?.projectId)
      .map((p) => {
        const list: Task[] = [];
        remainingTasks(projectTasks(tasks, p.id))
          .filter((x) => !x.repeat)
          .forEach((x) => add(x, list));
        if (cur?.projectId === p.id) add(cur, list);
        return { project: p, tasks: list };
      });
    return { choices: out, groups };
  }, [tasks, today, t.taskId, t.projectId, projects]);
  const current = t.taskId ? tasks?.find((x) => x.id === t.taskId) : undefined;
  const currentDone = current ? (current.repeat ? current.doneDates.includes(today) : current.status === 'done') : false;

  if (!sessions || !tasks) return null;
  const left = remainingMs(t, now);
  const progress = 1 - left / t.durationMs;
  const isBreak = t.phase !== 'work';
  const cycles = Math.max(1, preset.cycles);
  const doneInSet = t.phase === 'long' ? cycles : t.cycle % cycles;

  const todaySessions = sessions.filter((s) => s.date === today).sort((a, b) => b.start - a.start);
  const todayMin = todaySessions.reduce((n, s) => n + s.minutes, 0);
  const weekFrom = addDays(today, -6);
  const week = minutesByDay(sessions, weekFrom, today);
  const sum = focusSummary(sessions, weekFrom, today, today);

  const main = async () => {
    unlockAudio();
    await (t.running ? focusPause() : focusStart());
  };

  return (
    <div className="page focus-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Concentration</div>
          <h1>Mode focus</h1>
          <p className="sub">
            {todaySessions.length
              ? `Aujourd'hui : ${formatMinutes(todayMin)} de concentration en ${todaySessions.length} séance${todaySessions.length > 1 ? 's' : ''}.`
              : 'Une séance de concentration, puis une vraie pause.'}
          </p>
        </div>
      </div>

      <div className="focus-layout">
        <div className={`card focus-main ${isBreak ? 'is-break' : ''}`}>
          <div className="row wrap" style={{ justifyContent: 'center', gap: 8 }}>
            <Segmented
              value={preset.id}
              options={settings.focusPresets.map((p) => ({ value: p.id, label: p.name }))}
              onChange={(id) => (started ? toast('Arrête le minuteur pour changer de préréglage') : void focusSetPreset(id))}
              label="Préréglage"
            />
          </div>
          <p className="small muted" style={{ textAlign: 'center', marginTop: 8 }}>
            {preset.work} min de concentration · pauses de {preset.short} et {preset.long} min · pause longue toutes les {preset.cycles} séances{' '}
            <button className="link-btn" onClick={() => setEditing(preset)}>
              Modifier
            </button>
          </p>

          <div className="focus-ring">
            <Ring value={progress} size={260} stroke={14} color={isBreak ? 'var(--secondary)' : 'var(--accent)'}>
              <div className="fr-inner">
                <span className="fr-phase">
                  {isBreak ? <Coffee size={16} /> : <Timer size={16} />} {PHASE_LABELS[t.phase]}
                </span>
                <span className="fr-time" aria-live="off">
                  {formatClock(left)}
                </span>
                <span className="fr-sub">{t.running ? `Fin à ${new Date(t.endAt!).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : started ? 'En pause' : 'Prêt'}</span>
              </div>
            </Ring>
          </div>

          <div className="cycle-dots" aria-label={`${doneInSet} séance${doneInSet > 1 ? 's' : ''} sur ${cycles} avant la pause longue`}>
            {Array.from({ length: cycles }, (_, i) => (
              <i key={i} className={i < doneInSet ? 'on' : i === doneInSet && t.phase === 'work' ? 'cur' : ''} />
            ))}
          </div>

          <div className="focus-controls">
            {started && (
              <button
                className="icon-btn filled big"
                aria-label="Arrêter"
                onClick={async () => {
                  const s = await focusStop();
                  toast(s ? `Séance arrêtée : ${s.minutes} min comptées` : 'Minuteur arrêté');
                }}
              >
                <Square size={20} />
              </button>
            )}
            <button className="btn primary focus-go" onClick={main}>
              {t.running ? <Pause size={22} /> : <Play size={22} />}
              {t.running ? 'Pause' : started ? 'Reprendre' : isBreak ? 'Commencer la pause' : 'Démarrer'}
            </button>
            <button className="icon-btn filled big" aria-label={isBreak ? 'Passer la pause' : 'Passer à la pause'} onClick={() => void focusSkip()}>
              <SkipForward size={20} />
            </button>
          </div>

          <div className="field" style={{ marginTop: 18 }}>
            <label htmlFor="focus-task">Sur quoi travailles-tu ?</label>
            <div className="row" style={{ gap: 8 }}>
              <select
                id="focus-task"
                className="select grow"
                value={t.taskId ?? (t.projectId ? `project:${t.projectId}` : '')}
                onChange={(e) => {
                  const v = e.target.value;
                  void (v.startsWith('project:') ? focusSetTask(undefined, v.slice(8)) : focusSetTask(v || undefined));
                }}
              >
                <option value="">Rien de précis</option>
                {choices.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                    {x.date && x.date < today && !x.repeat ? ' (en retard)' : !x.date ? ' (à planifier)' : ''}
                  </option>
                ))}
                {groups.map((g) => (
                  <optgroup key={g.project.id} label={`Projet : ${g.project.title}`}>
                    <option value={`project:${g.project.id}`}>{g.project.title} (tout le projet)</option>
                    {g.tasks.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.title}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {current && !currentDone && (
                <button
                  className="btn"
                  onClick={async () => {
                    await toggleTaskDone(current, today);
                    toast('Tâche terminée, bravo !');
                  }}
                >
                  <Check size={16} /> Terminée
                </button>
              )}
            </div>
            {current && currentDone && <p className="small muted" style={{ marginTop: 4 }}>Cette tâche est terminée.</p>}
          </div>
        </div>

        <div className="focus-side">
          <FocusOptionsCard />
          <div className="card">
            <div className="card-head">
              <h2>7 derniers jours</h2>
              <span className="small muted">{formatMinutes(sum.minutes)}</span>
            </div>
            <BarChart
              labels={week.map((d) => WEEKDAYS_ABBR[weekday(d.day)])}
              titles={week.map((d) => `${formatShort(d.day)} · ${d.sessions} séance${d.sessions > 1 ? 's' : ''}`)}
              series={[{ name: 'Minutes', color: 'var(--accent)' }]}
              values={week.map((d) => [d.minutes])}
              height={150}
              ariaLabel={`${sum.minutes} minutes de concentration sur 7 jours`}
            />
            <div className="rtiles" style={{ marginTop: 12 }}>
              <div className="stat-tile">
                <span>Séances</span>
                <b>{sum.sessions}</b>
                <span>dont {sum.completed} complète{sum.completed > 1 ? 's' : ''}</span>
              </div>
              <div className="stat-tile">
                <span>Par jour actif</span>
                <b>{sum.avgPerActiveDay === null ? '—' : formatMinutes(sum.avgPerActiveDay)}</b>
              </div>
              <div className="stat-tile">
                <span>Série</span>
                <b>
                  {sum.streak} j
                </b>
                <span>jours d'affilée</span>
              </div>
            </div>
            {sum.topTask && (
              <p className="small muted" style={{ marginTop: 10 }}>
                Tâche la plus travaillée : <b style={{ color: 'var(--ink)' }}>{sum.topTask.title}</b> ({formatMinutes(sum.topTask.minutes)})
              </p>
            )}
          </div>
        </div>
      </div>

      <History sessions={sessions} today={today} />
      {editing && <PresetSheet key={editing.id} preset={editing} canDelete={settings.focusPresets.length > 1} onClose={() => setEditing(null)} onNew={() => setEditing({ id: uid(), name: 'Perso', work: 30, short: 5, long: 15, cycles: 4 })} isNew={!settings.focusPresets.some((p) => p.id === editing.id)} />}
    </div>
  );
}

function FocusOptionsCard() {
  const { focusOptions: o } = useSettings();
  const toast = useToast();
  const hasWakeLock = 'wakeLock' in navigator;
  const hasNotif = typeof Notification !== 'undefined';
  return (
    <div className="card">
      <div className="card-head">
        <h2>Options</h2>
      </div>
      <label className="toggle-row">
        <span>
          Enchaîner automatiquement
          <span className="small muted block">La pause démarre seule à la fin d'une séance, et inversement.</span>
        </span>
        <input type="checkbox" className="switch" checked={o.autoStart} onChange={() => void updateFocusOptions({ autoStart: !o.autoStart })} />
      </label>
      <div className="toggle-row">
        <span>
          Son de fin
          <button
            className="link-btn small"
            style={{ marginLeft: 8 }}
            onClick={() => {
              unlockAudio();
              chime('work-done');
            }}
          >
            <Volume2 size={13} /> Écouter
          </button>
        </span>
        <input type="checkbox" className="switch" aria-label="Son de fin" checked={o.sound} onChange={() => void updateFocusOptions({ sound: !o.sound })} />
      </div>
      {hasWakeLock && (
        <label className="toggle-row">
          <span>
            Garder l'écran allumé
            <span className="small muted block">Pendant le minuteur, pour que le son de fin puisse jouer.</span>
          </span>
          <input type="checkbox" className="switch" checked={o.keepAwake} onChange={() => void updateFocusOptions({ keepAwake: !o.keepAwake })} />
        </label>
      )}
      {hasNotif && (
        <label className="toggle-row">
          <span>
            Notification
            <span className="small muted block">Si l'app est ouverte mais pas au premier plan.</span>
          </span>
          <input
            type="checkbox"
            className="switch"
            checked={o.notify && Notification.permission === 'granted'}
            onChange={async () => {
              if (o.notify) return void updateFocusOptions({ notify: false });
              const p = await Notification.requestPermission();
              if (p === 'granted') await updateFocusOptions({ notify: true });
              else toast('Notifications refusées (modifiable dans les réglages de l’appareil)');
            }}
          />
        </label>
      )}
      <p className="small faint">
        Une app web ne peut pas sonner quand elle est fermée. Le minuteur reste exact : en revenant dans l'app, la séance est comptée à l'heure prévue.
      </p>
    </div>
  );
}

function History(props: { sessions: FocusSession[]; today: string }) {
  const [all, setAll] = useState(false);
  const toast = useToast();
  const list = [...props.sessions].sort((a, b) => b.start - a.start);
  const shown = all ? list.slice(0, 100) : list.slice(0, 8);
  const time = (ts: number) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="card-head">
        <h2>Historique</h2>
        <span className="small muted">{list.length} séance{list.length > 1 ? 's' : ''} au total</span>
      </div>
      {list.length === 0 ? (
        <p className="small muted">Tes séances apparaîtront ici (une séance arrêtée avant 1 minute n'est pas comptée).</p>
      ) : (
        <div className="list">
          {shown.map((s) => (
            <div key={s.id} className="list-item">
              <span className={`fs-dot ${s.completed ? 'ok' : ''}`} aria-hidden="true" />
              <div className="body">
                <div className="title">{s.taskTitle ?? 'Concentration'}</div>
                <div className="meta">
                  {s.date === props.today ? "Aujourd'hui" : formatDayMonth(s.date)} · {time(s.start)} – {time(s.end)} · {formatMinutes(s.minutes)}
                  {s.completed ? '' : ` sur ${s.plannedMin} (arrêtée)`}
                </div>
              </div>
              <ConfirmButton
                className="btn ghost small"
                label="Supprimer"
                confirmLabel="Confirmer"
                onConfirm={async () => {
                  await deleteFocusSession(s.id);
                  toast('Séance supprimée');
                }}
              />
            </div>
          ))}
        </div>
      )}
      {list.length > 8 && (
        <button className="btn ghost small" onClick={() => setAll(!all)}>
          {all ? 'Voir moins' : `Voir tout (${Math.min(list.length, 100)})`}
        </button>
      )}
    </div>
  );
}

function PresetSheet(props: { preset: FocusPreset; isNew: boolean; canDelete: boolean; onClose: () => void; onNew: () => void }) {
  const [p, setP] = useState(props.preset);
  const set = (patch: Partial<FocusPreset>) => setP({ ...p, ...patch });
  const num = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(v) || min)));
  const valid = p.name.trim().length > 0;
  return (
    <Sheet
      title={props.isNew ? 'Nouveau préréglage' : 'Durées'}
      onClose={props.onClose}
      footer={
        <>
          <div className="row">
            {!props.isNew && props.canDelete && (
              <ConfirmButton
                className="btn"
                label="Supprimer"
                confirmLabel="Confirmer"
                onConfirm={async () => {
                  await deleteFocusPreset(p.id);
                  props.onClose();
                }}
              />
            )}
            {!props.isNew && (
              <button className="btn ghost" onClick={props.onNew}>
                <Plus size={16} /> Nouveau
              </button>
            )}
          </div>
          <button
            className="btn primary"
            disabled={!valid}
            onClick={async () => {
              await saveFocusPreset({ ...p, name: p.name.trim() });
              props.onClose();
            }}
          >
            {props.isNew ? 'Créer' : 'Enregistrer'}
          </button>
        </>
      }
    >
      <div className="field">
        <label>Nom</label>
        <input className="input" value={p.name} maxLength={20} onChange={(e) => set({ name: e.target.value })} />
      </div>
      <div className="preset-grid">
        <div className="field">
          <label>Concentration (min)</label>
          <input className="input" type="number" inputMode="numeric" min={1} max={180} value={p.work} onChange={(e) => set({ work: num(e.target.value, 1, 180) })} />
        </div>
        <div className="field">
          <label>Pause courte (min)</label>
          <input className="input" type="number" inputMode="numeric" min={1} max={60} value={p.short} onChange={(e) => set({ short: num(e.target.value, 1, 60) })} />
        </div>
        <div className="field">
          <label>Pause longue (min)</label>
          <input className="input" type="number" inputMode="numeric" min={1} max={90} value={p.long} onChange={(e) => set({ long: num(e.target.value, 1, 90) })} />
        </div>
        <div className="field">
          <label>Séances avant la pause longue</label>
          <input className="input" type="number" inputMode="numeric" min={1} max={12} value={p.cycles} onChange={(e) => set({ cycles: num(e.target.value, 1, 12) })} />
        </div>
      </div>
      <p className="small muted">
        Un cycle complet : {p.cycles} × {p.work} min de concentration, soit {formatMinutes(p.cycles * p.work + (p.cycles - 1) * p.short + p.long)} avec les pauses.
      </p>
    </Sheet>
  );
}

