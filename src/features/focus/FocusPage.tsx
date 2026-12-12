import { BellOff, Check, Coffee, Maximize2, Pause, Play, Plus, SkipForward, Sprout, Square, Timer, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteFocusPreset,
  deleteFocusSession,
  focusSetMode,
  focusSetPreset,
  focusSetTask,
  saveFocusPreset,
  toggleTaskDone,
  uid,
  updateFocusOptions,
} from '../../data/actions';
import { useFocusSessions, useProjects, useSettings, useTasks, useToday } from '../../data/hooks';
import type { AmbientSound, FocusMode, FocusPreset, FocusSession, Task } from '../../data/types';
import { addDays, formatDayMonth, formatShort, WEEKDAYS_ABBR, weekday } from '../../domain/dates';
import { CHRONO_GROW_MS, elapsedMs, extendable, extraMs, focusSummary, formatClock, formatElapsed, formatMinutes, growth, isChrono, minutesByDay, PHASE_LABELS, readyTimer, remainingMs, targetReached } from '../../domain/focus';
import { plantName, quoteFor, sessionStage, stageOf } from '../../domain/plants';
import { inboxTasks, occurrencesOn, overdueTasks } from '../../domain/tasks';
import { projectTasks, remainingTasks } from '../../domain/projects';
import { ConfirmButton, Ring, Segmented, Sheet, useToast } from '../../ui/components';
import { ambientPlaying, chime, startAmbient, stopAmbient, unlockAudio } from '../../ui/sound';
import { GardenCard, PlantSheet } from './Garden';
import { Plant } from './Plant';
import { BarChart } from '../stats/Charts';
import '../stats/stats.css';
import { useTicker } from './FocusEngine';
import { canUseShortcuts, DND_OFF, DND_ON, skipPhase, startOrPause, stopAll, stopMessage, takeBreak, takeBreakMessage } from './controls';
import './focus.css';

export function FocusPage() {
  const settings = useSettings();
  const tasks = useTasks();
  const sessions = useFocusSessions();
  const today = useToday();
  const toast = useToast();
  const [editing, setEditing] = useState<FocusPreset | null>(null);
  const preset = settings.focusPresets.find((p) => p.id === settings.focusPresetId) ?? settings.focusPresets[0];
  const mode: FocusMode = settings.focusMode ?? 'pomodoro';
  const t = settings.focusTimer ?? readyTimer(mode, preset);
  const chrono = isChrono(t);
  const [plantSheet, setPlantSheet] = useState(false);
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
  const elapsed = elapsedMs(t, now);
  const extra = extraMs(t, now);
  const reached = t.phaseStartedAt !== undefined && targetReached(t, now) && extendable(t);
  const progress = chrono ? Math.min(1, elapsed / CHRONO_GROW_MS) : 1 - left / t.durationMs;
  const grow = growth(t, now);
  const showPlant = settings.focusOptions.plant && t.phase === 'work';
  const species = t.plant ?? settings.focusPlant ?? 'oak';
  const isBreak = t.phase !== 'work';
  const cycles = Math.max(1, preset.cycles);
  const doneInSet = t.phase === 'long' ? cycles : t.cycle % cycles;

  const todaySessions = sessions.filter((s) => s.date === today).sort((a, b) => b.start - a.start);
  const todayMin = todaySessions.reduce((n, s) => n + s.minutes, 0);
  const weekFrom = addDays(today, -6);
  const week = minutesByDay(sessions, weekFrom, today);
  const sum = focusSummary(sessions, weekFrom, today, today);

  const main = () => startOrPause(t, settings.focusOptions);
  const hhmm = (ts: number) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="page focus-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Concentration</div>
          <h1>Mode focus</h1>
          <p className="sub">
            {todaySessions.length
              ? `Aujourd'hui : ${formatMinutes(todayMin)} de concentration en ${todaySessions.length} séance${todaySessions.length > 1 ? 's' : ''}.`
              : chrono
                ? 'Lance le chronomètre et arrête-le quand tu as fini.'
                : 'Une séance de concentration, puis une vraie pause.'}
          </p>
        </div>
      </div>

      <div className="focus-layout">
        <div className={`card focus-main ${isBreak ? 'is-break' : ''}`}>
          <div className="focus-modes">
            <Segmented<FocusMode>
              label="Type de séance"
              value={mode}
              options={[
                { value: 'pomodoro', label: 'Minuteur' },
                { value: 'chrono', label: 'Chronomètre' },
              ]}
              onChange={(m) => (started ? toast('Termine la séance en cours pour changer de mode') : void focusSetMode(m))}
            />
          </div>
          {chrono ? (
            <p className="small muted" style={{ textAlign: 'center', marginTop: 8 }}>
              Le temps défile jusqu'à ce que tu arrêtes. La plante est adulte à 25 min ; la séance rapporte de l'XP à partir de 10 min.
            </p>
          ) : (
            <>
              <div className="row wrap" style={{ justifyContent: 'center', gap: 8, marginTop: 10 }}>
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
            </>
          )}

          <div className={`focus-ring ${showPlant ? 'with-plant' : ''}`}>
            <Ring value={progress} size={280} stroke={14} color={isBreak ? 'var(--secondary)' : 'var(--accent)'}>
              <div className="fr-inner">
                {showPlant ? (
                  <Plant species={species} stage={stageOf(grow)} size={112} title={`${plantName(species)} : ${Math.round(grow * 100)} %`} />
                ) : (
                  <span className="fr-phase">
                    {isBreak ? <Coffee size={16} /> : <Timer size={16} />} {chrono ? 'Chronomètre' : PHASE_LABELS[t.phase]}
                  </span>
                )}
                <span className="fr-time" aria-live="off">
                  {chrono ? formatElapsed(elapsed) : extra > 0 ? `+${formatElapsed(extra)}` : formatClock(left)}
                </span>
                <span className="fr-sub">
                  {chrono
                    ? t.running
                      ? grow < 1
                        ? `Plante adulte dans ${Math.ceil((CHRONO_GROW_MS - elapsed) / 60_000)} min`
                        : `Depuis ${new Date(t.phaseStartedAt!).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
                      : started
                        ? 'En pause'
                        : 'Prêt'
                    : extra > 0
                      ? `Temps en plus · ${formatElapsed(elapsed)} au total`
                      : t.running
                      ? extendable(t)
                        ? `${Math.round(t.durationMs / 60_000)} min à ${hhmm(t.endAt!)}, puis temps en plus`
                        : `Fin à ${hhmm(t.endAt!)}`
                      : started
                        ? 'En pause'
                        : showPlant
                          ? PHASE_LABELS[t.phase]
                          : 'Prêt'}
                </span>
              </div>
            </Ring>
          </div>
          {settings.focusOptions.plant && (
            <div className="plant-pick">
              <button className="link-btn small" onClick={() => setPlantSheet(true)}>
                <Sprout size={14} /> {plantName(settings.focusPlant)} · changer de plante
              </button>
            </div>
          )}

          {!chrono && <div className="cycle-dots" aria-label={`${doneInSet} séance${doneInSet > 1 ? 's' : ''} sur ${cycles} avant la pause longue`}>
            {Array.from({ length: cycles }, (_, i) => (
              <i key={i} className={i < doneInSet ? 'on' : i === doneInSet && t.phase === 'work' ? 'cur' : ''} />
            ))}
          </div>}

          <div className="focus-controls">
            {started && (
              <button
                className={chrono ? 'btn focus-finish' : 'icon-btn filled big'}
                aria-label={chrono ? 'Terminer la séance' : 'Arrêter'}
                onClick={async () => toast(stopMessage(await stopAll(), chrono))}
              >
                {chrono ? (
                  <>
                    <Check size={18} /> Terminer
                  </>
                ) : (
                  <Square size={20} />
                )}
              </button>
            )}
            {reached ? (
              <>
                <button className="btn primary focus-go" onClick={async () => toast(takeBreakMessage(await takeBreak()))}>
                  <Coffee size={22} /> Prendre ma pause
                </button>
                <button className="icon-btn filled big" aria-label={t.running ? 'Pause' : 'Reprendre'} onClick={() => void main()}>
                  {t.running ? <Pause size={20} /> : <Play size={20} />}
                </button>
              </>
            ) : (
              <>
                <button className="btn primary focus-go" onClick={() => void main()}>
                  {t.running ? <Pause size={22} /> : <Play size={22} />}
                  {t.running ? 'Pause' : started ? 'Reprendre' : isBreak ? 'Commencer la pause' : 'Démarrer'}
                </button>
                {!chrono && (
                  <button className="icon-btn filled big" aria-label={isBreak ? 'Passer la pause' : 'Passer à la pause'} onClick={() => void skipPhase(t)}>
                    <SkipForward size={20} />
                  </button>
                )}
              </>
            )}
          </div>
          {t.phase === 'work' && started && settings.focusOptions.immersive !== false && (
            <div className="plant-pick" style={{ marginTop: 12 }}>
              <button
                className="link-btn small"
                onClick={() => {
                  localStorage.removeItem('mon-espace-zen-reduced');
                  window.dispatchEvent(new Event('zen-open'));
                }}
              >
                <Maximize2 size={14} /> Écran de concentration
              </button>
            </div>
          )}
          {t.running && t.phase === 'work' && t.phaseStartedAt && <p className="focus-quote">« {quoteFor(t.phaseStartedAt)} »</p>}
          {settings.focusOptions.strict && t.phase === 'work' && (t.running || started) && (
            <p className="small faint" style={{ textAlign: 'center', marginTop: 6 }}>
              Rester concentré est activé : quitter l'app plus de 10 s fait faner la plante.
            </p>
          )}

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

      <GardenCard sessions={sessions} today={today} />
      <History sessions={sessions} today={today} />
      {plantSheet && <PlantSheet sessions={sessions} current={settings.focusPlant ?? 'oak'} onClose={() => setPlantSheet(false)} />}
      {editing && <PresetSheet key={editing.id} preset={editing} canDelete={settings.focusPresets.length > 1} onClose={() => setEditing(null)} onNew={() => setEditing({ id: uid(), name: 'Perso', work: 30, short: 5, long: 15, cycles: 4 })} isNew={!settings.focusPresets.some((p) => p.id === editing.id)} />}
    </div>
  );
}

const AMBIENTS: { value: AmbientSound; label: string }[] = [
  { value: 'none', label: 'Aucune' },
  { value: 'rain', label: 'Pluie' },
  { value: 'waves', label: 'Vagues' },
  { value: 'brown', label: 'Bruit brun' },
];

/** iPhone / iPad : activer « Ne pas déranger » via deux raccourcis iOS (une app web ne peut pas le faire seule). */
function DndOption() {
  const { focusOptions: o } = useSettings();
  const [help, setHelp] = useState(false);
  return (
    <>
      <div className="toggle-row">
        <span>
          Activer « Ne pas déranger »
          <span className="small muted block">
            Bloque les notifications de tout l'appareil pendant la séance, grâce à l'app Raccourcis.{' '}
            <button className="link-btn small" onClick={() => setHelp(true)}>
              Comment l'installer
            </button>
          </span>
        </span>
        <input
          type="checkbox"
          className="switch"
          aria-label="Activer Ne pas déranger"
          checked={!!o.dnd}
          onChange={() => {
            if (!o.dnd) setHelp(true);
            void updateFocusOptions({ dnd: !o.dnd });
          }}
        />
      </div>
      {help && (
        <Sheet title="« Ne pas déranger » pendant la concentration" onClose={() => setHelp(false)} footer={<button className="btn primary" onClick={() => setHelp(false)}>J'ai compris</button>}>
          <p className="small" style={{ marginBottom: 12 }}>
            <BellOff size={14} style={{ verticalAlign: -2 }} /> Apple ne permet pas à une app web d'activer « Ne pas déranger » elle-même. L'app lance donc deux raccourcis que tu crées une seule fois (sur chaque appareil) dans l'app <b>Raccourcis</b>, déjà installée.
          </p>
          <ol className="sync-steps">
            <li>
              <b>Raccourci qui active :</b> ouvre Raccourcis → <b>+</b> → « Ajouter une action » → cherche <b>Concentration</b> et choisis l'action qui règle un mode de concentration (« Définir la concentration » ou « Activer/Désactiver la concentration » selon la version d'iOS). Règle-la sur <b>Activer</b> · <b>Ne pas déranger</b> · jusqu'à désactivation. Renomme le raccourci (en haut) exactement : <code>{DND_ON}</code>
            </li>
            <li>
              <b>Raccourci qui désactive :</b> même chose, réglé sur <b>Désactiver</b> · <b>Ne pas déranger</b>. Nom exact : <code>{DND_OFF}</code>
            </li>
            <li>
              <b>Pendant une séance :</b> quand tu appuies sur Démarrer, l'app Raccourcis s'ouvre une seconde et active « Ne pas déranger ». Reviens dans Mon espace (en haut à gauche, ou en glissant). Quand tu lances ta pause ou arrêtes, il est désactivé de la même façon.
            </li>
          </ol>
          <p className="small muted">
            Passer par Raccourcis ne fait pas faner la plante (1 minute est laissée pour revenir). Encore plus simple, sans raccourci : ouvre le centre de contrôle (glisser depuis le coin en haut à droite) → <b>Concentration</b> → <b>Ne pas déranger</b>.
          </p>
        </Sheet>
      )}
    </>
  );
}

function FocusOptionsCard() {
  const { focusOptions: o, focusTimer } = useSettings();
  const toast = useToast();
  const [preview, setPreview] = useState(false);
  const playingForReal = !!focusTimer?.running && focusTimer.phase === 'work';
  // l'écoute d'essai s'arrête en quittant la page (sauf si une séance la joue pour de vrai)
  const live = useRef({ preview, playingForReal });
  live.current = { preview, playingForReal };
  useEffect(() => () => void (live.current.preview && !live.current.playingForReal && stopAmbient()), []);
  const togglePreview = () => {
    unlockAudio();
    if (preview || ambientPlaying()) {
      setPreview(false);
      if (!playingForReal) stopAmbient();
      return;
    }
    if (o.ambient === 'none') return;
    startAmbient(o.ambient, o.ambientVolume);
    setPreview(true);
  };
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
          <span className="small muted block">
            {o.overtime !== false ? 'La séance suivante démarre seule à la fin de la pause.' : "La pause démarre seule à la fin d'une séance, et inversement."}
          </span>
        </span>
        <input type="checkbox" className="switch" checked={o.autoStart} onChange={() => void updateFocusOptions({ autoStart: !o.autoStart })} />
      </label>
      <label className="toggle-row">
        <span>
          Continuer après le temps prévu
          <span className="small muted block">
            Le minuteur ne s'arrête pas à la fin (ex. 45 min) : il affiche le temps en plus (+1:00…), qui est compté, et c'est toi qui lances la pause.
          </span>
        </span>
        <input type="checkbox" className="switch" checked={o.overtime !== false} onChange={() => void updateFocusOptions({ overtime: o.overtime === false })} />
      </label>
      <label className="toggle-row">
        <span>
          Écran de concentration
          <span className="small muted block">Pendant la séance, l'app n'affiche plus que le minuteur, sans aucun message (ils attendent la fin de la séance).</span>
        </span>
        <input type="checkbox" className="switch" checked={o.immersive !== false} onChange={() => void updateFocusOptions({ immersive: o.immersive === false })} />
      </label>
      {canUseShortcuts() && <DndOption />}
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
      <label className="toggle-row">
        <span>
          Rester concentré
          <span className="small muted block">Si tu quittes l'app plus de 10 s pendant une séance, ta plante fane (le temps déjà fait reste compté, sans XP). Verrouiller l'écran compte aussi comme quitter l'app.</span>
        </span>
        <input type="checkbox" className="switch" checked={o.strict} onChange={() => void updateFocusOptions({ strict: !o.strict })} />
      </label>
      <label className="toggle-row">
        <span>
          Faire pousser une plante
          <span className="small muted block">Elle grandit pendant la séance et rejoint ton jardin.</span>
        </span>
        <input type="checkbox" className="switch" checked={o.plant} onChange={() => void updateFocusOptions({ plant: !o.plant })} />
      </label>
      <div className="field" style={{ marginTop: 6 }}>
        <label htmlFor="focus-ambient">Ambiance sonore pendant la concentration</label>
        <div className="row" style={{ gap: 8 }}>
          <select
            id="focus-ambient"
            className="select grow"
            value={o.ambient}
            onChange={(e) => {
              const ambient = e.target.value as AmbientSound;
              void updateFocusOptions({ ambient });
              if (preview) {
                if (ambient === 'none') {
                  setPreview(false);
                  if (!playingForReal) stopAmbient();
                } else startAmbient(ambient, o.ambientVolume);
              }
            }}
          >
            {AMBIENTS.map((a) => (
              <option key={a.value} value={a.value}>{a.label}</option>
            ))}
          </select>
          {o.ambient !== 'none' && (
            <button className="btn" onClick={togglePreview} aria-label={preview ? 'Arrêter l’écoute' : 'Écouter l’ambiance'}>
              {preview ? <VolumeX size={17} /> : <Volume2 size={17} />}
              {preview ? 'Stop' : 'Écouter'}
            </button>
          )}
        </div>
        {o.ambient !== 'none' && (
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={o.ambientVolume}
            aria-label="Volume de l'ambiance"
            onChange={(e) => void updateFocusOptions({ ambientVolume: Number(e.target.value) })}
            style={{ marginTop: 8, width: '100%', accentColor: 'var(--accent)' }}
          />
        )}
      </div>
      <p className="small faint">
        L'ambiance s'arrête si l'écran se verrouille ou si tu changes d'app (limite d'iPadOS pour les apps web).
      </p>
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
              <Plant species={s.plant} stage={sessionStage(s)} withered={s.withered} size={36} title={plantName(s.plant)} />
              <div className="body">
                <div className="title">{s.taskTitle ?? 'Concentration'}</div>
                <div className="meta">
                  {s.date === props.today ? "Aujourd'hui" : formatDayMonth(s.date)} · {time(s.start)} – {time(s.end)} · {formatMinutes(s.minutes)}
                  {s.mode === 'chrono' ? ' · chronomètre' : s.completed ? '' : ` sur ${s.plannedMin} (arrêtée)`}
                  {s.withered && ' · plante fanée'}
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

