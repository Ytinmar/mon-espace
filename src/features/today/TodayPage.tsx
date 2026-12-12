import { AlertCircle, Award, GraduationCap, Layers, Play, Flag, CalendarDays, CloudDownload, Coffee, Inbox, Plus, Sparkles, Star, Target, Settings as SettingsIcon, NotebookPen, ClipboardList, Check as CheckIcon, Lightbulb } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { postponeTask, toggleRestDay, updateSettings } from '../../data/actions';
import { exportBackup } from '../../data/backup';
import { useSync } from '../../data/sync';
import { useCards, useDecks, useExams, useFocusSessions, useGoals, useHabits, useProjects, useJournalEntry, useReviews, useXpEvents, useNowMinutes, useSettings, useTasks, useToday, useTotalXp, useXpOn } from '../../data/hooks';
import type { DashboardBlockId, Deck, Goal } from '../../data/types';
import { addDays, formatLong, fromKey, toMinutes, weekday } from '../../domain/dates';
import { entryHasWriting, linesOf, periodTitle, suggestedPeriods } from '../../domain/journal';
import { isDone, isRelevantToday, isWeekly, weekCount } from '../../domain/habits';
import { inboxTasks, occurrencesOn, overdueTasks } from '../../domain/tasks';
import { DAILY_XP_CAP, levelFromXp, levelTitle } from '../../domain/xp';
import { Bar, Ring, useToast } from '../../ui/components';
import { GoalDetail } from '../goals/GoalDetail';
import { GoalEditor } from '../goals/GoalEditor';
import { GoalCard, sortActive } from '../goals/GoalsPage';
import { HomeProjects } from '../projects/HomeProjects';
import { ExamCard } from '../exams/ExamCard';
import { ReviewScreen } from '../exams/ReviewScreen';
import { deckStats } from '../../domain/cards';
import { sortExams } from '../../domain/exams';
import '../exams/exams.css';
import { ChallengeCard } from '../rewards/ChallengeCard';
import { ChallengeEditor } from '../rewards/ChallengeEditor';
import { Medal } from '../rewards/Medal';
import { useRewards } from '../rewards/RewardsProvider';
import type { Challenge } from '../../data/types';
import { HabitControl } from '../habits/HabitControls';
import { useLogsByHabit } from '../habits/HabitsPage';
import { TaskRow } from '../planning/TaskRow';
import { useTaskSheets } from '../planning/TaskSheets';
import './today.css';

function greeting(min: number): string {
  if (min < 5 * 60) return 'Bonne nuit';
  if (min < 12 * 60) return 'Bonjour';
  if (min < 18 * 60) return 'Bon après-midi';
  return 'Bonsoir';
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export function TodayPage(props: { onNavigate: (route: string) => void }) {
  const today = useToday();
  const now = useNowMinutes();
  const settings = useSettings();
  const tasks = useTasks();
  const habits = useHabits();
  const logs = useLogsByHabit();
  const totalXp = useTotalXp();
  const xpToday = useXpOn(today);
  const sheets = useTaskSheets();
  const toast = useToast();
  const [nameDraft, setNameDraft] = useState('');
  const rest = useMemo(() => new Set(settings.restDates), [settings.restDates]);
  const goals = useGoals();
  const exams = useExams();
  const focusSessions = useFocusSessions();
  const decks = useDecks();
  const cards = useCards();
  const [reviewing, setReviewing] = useState<Deck[] | null>(null);
  const projects = useProjects();
  const [goalOpen, setGoalOpen] = useState<string | null>(null);
  const [goalEdit, setGoalEdit] = useState<Goal | null>(null);
  const yesterdayEntry = useJournalEntry(addDays(today, -1));
  const todayEntry = useJournalEntry(today);
  const reviews = useReviews();
  const xpEvents = useXpEvents();
  const rewards = useRewards();
  const sync = useSync();
  const [chEdit, setChEdit] = useState<Challenge | null>(null);

  if (!tasks || !habits || !logs) return null;

  const occs = occurrencesOn(tasks, today);
  const timed = occs.filter((o) => o.task.start);
  const flexible = occs.filter((o) => !o.task.start && o.task.kind === 'task');
  const todoTasks = occs.filter((o) => o.task.kind === 'task' && !o.abandoned);
  const overdue = overdueTasks(tasks, today);
  const inbox = inboxTasks(tasks);
  const relevantHabits = habits.filter((h) => isRelevantToday(h, logs.get(h.id) ?? new Map(), today, rest));
  const dailyHabits = relevantHabits.filter((h) => !isWeekly(h));
  const habitsDone = dailyHabits.filter((h) => isDone(h, logs.get(h.id)?.get(today))).length;
  const tasksDone = todoTasks.filter((o) => o.done).length;
  const total = todoTasks.length + dailyHabits.length;
  const doneCount = tasksDone + habitsDone;
  const level = levelFromXp(totalXp);
  const isRest = rest.has(today);
  const firstRun = tasks.length === 0 && habits.length === 0 && (goals?.length ?? 0) === 0 && !projects?.length && !yesterdayEntry && !todayEntry;
  const remainingTimed = timed.filter((o) => toMinutes(o.task.start!) + o.task.duration > now);

  const summaryParts: string[] = [];
  const evCount = occs.filter((o) => o.task.kind === 'event').length;
  if (evCount) summaryParts.push(plural(evCount, 'événement', 'événements'));
  if (todoTasks.length) summaryParts.push(plural(todoTasks.length, 'tâche', 'tâches'));
  if (dailyHabits.length) summaryParts.push(plural(dailyHabits.length, 'habitude', 'habitudes'));
  const summary = summaryParts.length
    ? `Au programme : ${summaryParts.join(', ').replace(/, ([^,]*)$/, ' et $1')}.`
    : isRest
      ? 'Jour de repos. Profite !'
      : 'Rien de prévu pour le moment.';

  // avec la synchronisation, une copie à jour est déjà dans le dépôt : pas besoin de rappel de sauvegarde
  const synced = !!sync.config && !!sync.state.lastSyncAt && Date.now() - sync.state.lastSyncAt < 7 * 86_400_000;
  const exportDue = !firstRun && !synced && (!settings.lastExportAt || Date.now() - settings.lastExportAt > 7 * 86_400_000);
  const syncProblem = sync.config && sync.state.lastError && ['auth', 'notfound', 'public', 'other'].includes(sync.state.lastError.kind) ? sync.state.lastError : null;

  const blocks: Record<DashboardBlockId, ReactNode> = {
    progress:
      total > 0 ? (
        <div className="card progress-card">
          <Ring value={total ? doneCount / total : 0} size={104} stroke={10}>
            <b style={{ fontSize: 24 }}>{Math.round((doneCount / total) * 100)}%</b>
          </Ring>
          <div className="grow">
            <h2 style={{ fontSize: 17 }}>Progression du jour</h2>
            <p className="muted" style={{ marginTop: 4 }}>
              {doneCount === total ? 'Tout est fait. Bravo !' : `${doneCount} sur ${total} terminés`}
            </p>
            <div className="progress-split">
              {todoTasks.length > 0 && <span>Tâches {tasksDone}/{todoTasks.length}</span>}
              {dailyHabits.length > 0 && <span>Habitudes {habitsDone}/{dailyHabits.length}</span>}
            </div>
          </div>
        </div>
      ) : null,

    journal: (() => {
      const intentions = yesterdayEntry ? linesOf(yesterdayEntry.intentions) : [];
      const evening = now >= 18 * 60 && !(todayEntry && entryHasWriting(todayEntry));
      // bilans de la période qui vient de se terminer : proposés en début de semaine / de mois
      const pending =
        reviews && xpEvents
          ? suggestedPeriods(today, reviews, (f, t) => xpEvents.some((e) => e.date >= f && e.date <= t)).filter(
              (p) => p.overdue && (p.kind === 'week' ? weekday(today) <= 2 : fromKey(today).getDate() <= 5),
            )
          : [];
      if (!intentions.length && !evening && !pending.length) return null;
      const planned = (line: string) => tasks.some((t) => t.date === today && t.title.trim().toLowerCase() === line.toLowerCase());
      return (
        <div className="card">
          <div className="card-head">
            <h2 className="row" style={{ gap: 6 }}>
              <NotebookPen size={18} /> Journal
            </h2>
          </div>
          {intentions.length > 0 && (
            <>
              <p className="small muted row" style={{ gap: 6, marginBottom: 6 }}>
                <Lightbulb size={14} /> Tes intentions d'hier pour aujourd'hui
              </p>
              <div className="list">
                {intentions.map((line, i) => (
                  <div key={i} className="list-item">
                    <div className="body">
                      <div className="title">{line}</div>
                    </div>
                    {planned(line) ? (
                      <span className="small muted row" style={{ gap: 4 }}>
                        <CheckIcon size={15} /> Planifiée
                      </span>
                    ) : (
                      <button className="btn small" onClick={() => sheets.create({ title: line, date: today })} aria-label={`Ajouter « ${line} » aux tâches du jour`}>
                        <Plus size={15} /> Tâche
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
          {evening && (
            <div className="row" style={{ justifyContent: 'space-between', gap: 10, marginTop: intentions.length ? 12 : 0, flexWrap: 'wrap' }}>
              <span>Comment s'est passée ta journée ?</span>
              <button className="btn primary small" onClick={() => props.onNavigate('journal')}>
                <NotebookPen size={15} /> Écrire
              </button>
            </div>
          )}
          {pending.map((p) => (
            <div key={p.kind + p.from} className="row" style={{ justifyContent: 'space-between', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
              <span>
                Le bilan {p.kind === 'week' ? 'de la semaine dernière' : 'du mois dernier'} t'attend
                <span className="small faint"> · {periodTitle(p.kind, p.from, p.to)}</span>
              </span>
              <button className="btn small" onClick={() => props.onNavigate('journal/bilans')}>
                <ClipboardList size={15} /> Faire le bilan
              </button>
            </div>
          ))}
        </div>
      );
    })(),

    overdue:
      overdue.length > 0 ? (
        <div className="card">
          <div className="card-head">
            <h2 className="row" style={{ gap: 6 }}>
              <AlertCircle size={18} style={{ color: 'var(--danger)' }} /> En retard
            </h2>
            <button
              className="btn small"
              onClick={async () => {
                for (const t of overdue) await postponeTask(t, today);
                toast(`${plural(overdue.length, 'tâche reportée', 'tâches reportées')} à aujourd'hui`);
              }}
            >
              Tout mettre à aujourd'hui
            </button>
          </div>
          <div className="list">
            {overdue.slice(0, 6).map((t) => (
              <TaskRow key={t.id} occ={{ task: t, day: t.date!, done: false, abandoned: false }} showDate />
            ))}
          </div>
          {overdue.length > 6 && <p className="small muted">et {overdue.length - 6} autres…</p>}
        </div>
      ) : null,

    schedule:
      timed.length > 0 ? (
        <div className="card">
          <div className="card-head">
            <h2>Planning du jour</h2>
            <button className="btn ghost small" onClick={() => props.onNavigate('planning')}>Voir</button>
          </div>
          <div className="list">
            {(remainingTimed.length ? remainingTimed : timed).map((o) => {
              const s = toMinutes(o.task.start!);
              const live = s <= now && now < s + o.task.duration;
              return (
                <div key={o.task.id} className={live ? 'live' : ''}>
                  {live && <span className="live-tag">En ce moment</span>}
                  <TaskRow occ={o} />
                </div>
              );
            })}
          </div>
          {remainingTimed.length < timed.length && remainingTimed.length > 0 && (
            <p className="small faint">{plural(timed.length - remainingTimed.length, 'élément passé', 'éléments passés')} masqué{timed.length - remainingTimed.length > 1 ? 's' : ''}</p>
          )}
          {remainingTimed.length === 0 && <p className="small faint">Tout est passé pour aujourd'hui.</p>}
        </div>
      ) : null,

    habits:
      relevantHabits.length > 0 || isRest ? (
        <div className="card">
          <div className="card-head">
            <h2>Habitudes</h2>
            <button
              className={`btn small ${isRest ? 'primary' : ''}`}
              onClick={() => {
                toggleRestDay(today);
                toast(isRest ? 'Jour de repos annulé' : "Jour de repos : aucune habitude n'est attendue aujourd'hui");
              }}
              title="Un jour de repos ne casse aucune série"
            >
              <Coffee size={15} /> {isRest ? 'Jour de repos' : 'Repos'}
            </button>
          </div>
          {isRest && relevantHabits.length === 0 ? (
            <p className="muted small">Aucune habitude attendue aujourd'hui. Tes séries sont préservées.</p>
          ) : (
            <div className="list">
              {[...relevantHabits]
                .sort((a, b) => Number(isDone(a, logs.get(a.id)?.get(today))) - Number(isDone(b, logs.get(b.id)?.get(today))))
                .map((h) => {
                  const v = logs.get(h.id)?.get(today) ?? 0;
                  const done = isDone(h, v);
                  return (
                    <div key={h.id} className={`list-item ${done ? 'done' : ''}`}>
                      <span className="habit-swatch" style={{ background: h.color, width: 8, height: 28 }} />
                      <div className="body" onClick={() => props.onNavigate('habits')}>
                        <div className="title">{h.name}</div>
                        {isWeekly(h) && (
                          <div className="meta">
                            {weekCount(h, logs.get(h.id) ?? new Map(), today)}/{h.schedule.times} cette semaine · jour libre
                          </div>
                        )}
                      </div>
                      <HabitControl habit={h} day={today} value={v} />
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      ) : null,

    flexible: (
      <div className="card">
        <div className="card-head">
          <h2>À faire aujourd'hui</h2>
          <span className="count">
            {flexible.filter((o) => o.done).length}/{flexible.length}
          </span>
        </div>
        {flexible.length ? (
          <div className="list">
            {[...flexible]
              .sort((a, b) => Number(a.done || a.abandoned) - Number(b.done || b.abandoned) || b.task.priority - a.task.priority)
              .map((o) => (
                <TaskRow key={o.task.id} occ={o} allowPlace />
              ))}
          </div>
        ) : (
          <p className="muted small" style={{ padding: '4px 0 8px' }}>Aucune tâche flexible pour aujourd'hui.</p>
        )}
        <button className="btn ghost" style={{ marginTop: 4 }} onClick={() => sheets.create({ date: today })}>
          <Plus size={17} /> Ajouter une tâche
        </button>
      </div>
    ),

    inbox:
      inbox.length > 0 ? (
        <div className="card">
          <div className="card-head">
            <h2 className="row" style={{ gap: 6 }}>
              <Inbox size={18} /> À planifier
            </h2>
            <span className="count">{inbox.length}</span>
          </div>
          <div className="list">
            {inbox.slice(0, 4).map((t) => (
              <div key={t.id} className="list-item">
                <div className="body" onClick={() => sheets.edit(t)}>
                  <div className="title">{t.title}</div>
                  {t.priority > 0 && <div className={`meta prio-${t.priority}`}>{'!'.repeat(t.priority)} priorité</div>}
                </div>
                <button className="btn small" onClick={() => sheets.place(t, today)}>Placer</button>
              </div>
            ))}
          </div>
          {inbox.length > 4 && (
            <button className="btn ghost small" onClick={() => props.onNavigate('planning')}>Voir les {inbox.length}</button>
          )}
        </div>
      ) : null,

    goals:
      goals && sortActive(goals).length > 0 ? (
        <div className="card">
          <div className="card-head">
            <h2 className="row" style={{ gap: 6 }}>
              <Target size={18} /> Objectifs en cours
            </h2>
            <span className="count">{sortActive(goals).length}</span>
          </div>
          {sortActive(goals)
            .slice(0, 3)
            .map((g) => (
              <GoalCard key={g.id} goal={g} compact onOpen={() => setGoalOpen(g.id)} />
            ))}
          {sortActive(goals).length > 3 && (
            <button className="btn ghost small" onClick={() => props.onNavigate('goals')}>Voir les {sortActive(goals).length}</button>
          )}
        </div>
      ) : null,

    projects: projects?.some((p) => p.status === 'active') ? <HomeProjects tasks={tasks} /> : null,

    exams: (() => {
      if (!exams || !tasks || !focusSessions) return null;
      // examens des 60 prochains jours
      const soon = sortExams(exams, today).upcoming.filter((e) => e.date <= addDays(today, 60));
      if (!soon.length) return null;
      return (
        <div className="card">
          <div className="card-head">
            <h2 className="row" style={{ gap: 6 }}>
              <GraduationCap size={18} /> Examens à venir
            </h2>
            <button className="btn ghost small" onClick={() => props.onNavigate('exams')}>Tout voir</button>
          </div>
          {soon.slice(0, 3).map((e) => (
            <ExamCard key={e.id} exam={e} tasks={tasks} sessions={focusSessions} today={today} compact onOpen={() => props.onNavigate('exams')} />
          ))}
        </div>
      );
    })(),

    cards: (() => {
      if (!decks || !cards) return null;
      const due = decks.map((d) => ({ d, n: deckStats(d, cards, today).dueNow })).filter((x) => x.n > 0);
      if (!due.length) return null;
      const total = due.reduce((n, x) => n + x.n, 0);
      return (
        <div className="card">
          <div className="card-head">
            <h2 className="row" style={{ gap: 6 }}>
              <Layers size={18} /> Fiches à réviser
            </h2>
            <span className="count">{total}</span>
          </div>
          <div className="row wrap" style={{ gap: 6, marginBottom: 12 }}>
            {due.map(({ d, n }) => (
              <span key={d.id} className="plan-day row" style={{ gap: 6 }}>
                <i className="deck-dot" style={{ background: d.color }} /> {d.name} · {n}
              </span>
            ))}
          </div>
          <button className="btn primary small" onClick={() => setReviewing(due.map((x) => x.d))}>
            <Play size={14} /> Réviser ({total})
          </button>
        </div>
      );
    })(),

    challenges: (() => {
      const running = (rewards?.challenges ?? []).filter(({ c, p }) => p.state === 'active' || (p.state === 'success' && c.start <= today && today <= c.end));
      if (!running.length) return null;
      return (
        <div className="card">
          <div className="card-head">
            <h2 className="row" style={{ gap: 6 }}>
              <Flag size={18} /> Défis en cours
            </h2>
            <button className="btn ghost small" onClick={() => props.onNavigate('rewards')}>Tout voir</button>
          </div>
          {running.slice(0, 3).map(({ c, p }) => (
            <ChallengeCard key={c.id} c={c} p={p} compact onOpen={() => setChEdit(c)} />
          ))}
        </div>
      );
    })(),

    level: (
      <div className="card level-card">
        <div className="level-badge">
          <Star size={18} />
          <b>{level.level}</b>
        </div>
        <div className="grow">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2 style={{ fontSize: 16 }}>Niveau {level.level} · {levelTitle(level.level)}</h2>
            <span className="small muted">+{xpToday} XP aujourd'hui</span>
          </div>
          <div style={{ margin: '8px 0 4px' }}>
            <Bar value={level.progress} color="var(--secondary)" />
          </div>
          <p className="small faint">
            {level.current} / {level.needed} XP vers le niveau {level.level + 1}
            {xpToday >= DAILY_XP_CAP ? ' · plafond du jour atteint' : ''}
          </p>
          {rewards && (
            <button className="home-badge-line link-reset" onClick={() => props.onNavigate('rewards/badges')}>
              {rewards.badges.earned.slice(0, 4).map((e) => (
                <Medal key={e.id} icon={e.icon} color={e.color} size={26} label={e.name} />
              ))}
              <span className="small muted row" style={{ gap: 4 }}>
                {rewards.badges.earned.length ? null : <Award size={14} />}
                {rewards.badges.earned.length
                  ? `${rewards.badges.earned.length} badge${rewards.badges.earned.length > 1 ? 's' : ''} · voir`
                  : 'Badges et défis'}
              </span>
            </button>
          )}
        </div>
      </div>
    ),
  };

  const visible = settings.dashboard.filter((b) => b.visible && blocks[b.id]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">{formatLong(today)}</div>
          <h1>
            {greeting(now)}
            {settings.name ? `, ${settings.name}` : ''}
          </h1>
          <p className="sub">{summary}</p>
        </div>
        <div className="fab-row">
          <button className="icon-btn filled phone-only" aria-label="Réglages" onClick={() => props.onNavigate('settings')}>
            <SettingsIcon size={19} />
          </button>
          <button className="btn" onClick={() => props.onNavigate('planning')}>
            <CalendarDays size={18} /> Planning
          </button>
          <button className="btn primary" onClick={() => sheets.create({ date: today })}>
            <Plus size={18} /> Tâche
          </button>
        </div>
      </div>

      {syncProblem && (
        <div className="banner warn">
          <AlertCircle size={20} />
          <span className="grow">Synchronisation en panne : {syncProblem.message}</span>
          <button className="btn small primary" onClick={() => props.onNavigate('settings')}>Réglages</button>
        </div>
      )}

      {exportDue && (
        <div className="banner warn">
          <CloudDownload size={20} />
          <span className="grow">
            Tes données ne sont enregistrées que sur cet appareil.{' '}
            {settings.lastExportAt ? 'Ta dernière sauvegarde date de plus de 7 jours.' : "Tu n'as encore fait aucune sauvegarde."}
          </span>
          <button
            className="btn small primary"
            onClick={async () => {
              const r = await exportBackup();
              if (r !== 'cancelled') toast('Sauvegarde créée');
            }}
          >
            Sauvegarder
          </button>
        </div>
      )}

      {firstRun && (
        <div className="card welcome">
          <Sparkles size={26} style={{ color: 'var(--accent)' }} />
          <h2>Bienvenue dans ton espace</h2>
          <p className="muted">Commence par ajouter une tâche ou une habitude. Le tableau de bord n'affichera que ce qui compte pour ta journée.</p>
          {!settings.name && (
            <form
              className="row wrap"
              style={{ justifyContent: 'center', marginTop: 12 }}
              onSubmit={(e) => {
                e.preventDefault();
                if (nameDraft.trim()) updateSettings({ name: nameDraft.trim() });
              }}
            >
              <input className="input" style={{ maxWidth: 240 }} placeholder="Ton prénom (facultatif)" value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} />
              <button className="btn" type="submit" disabled={!nameDraft.trim()}>OK</button>
            </form>
          )}
          <div className="row wrap" style={{ justifyContent: 'center', marginTop: 12 }}>
            <button className="btn primary" onClick={() => sheets.create({ date: today })}>
              <Plus size={18} /> Première tâche
            </button>
            <button className="btn" onClick={() => props.onNavigate('habits')}>
              Créer une habitude
            </button>
          </div>
        </div>
      )}

      <div className="dash" hidden={firstRun}>
        {visible.map((b) => (
          <div key={b.id} className="dash-item">
            {blocks[b.id]}
          </div>
        ))}
      </div>

      {goalOpen && goals?.find((g) => g.id === goalOpen) && !goalEdit && (
        <GoalDetail goal={goals.find((g) => g.id === goalOpen)!} onClose={() => setGoalOpen(null)} onEdit={() => setGoalEdit(goals.find((g) => g.id === goalOpen)!)} />
      )}
      {goalEdit && <GoalEditor key={goalEdit.id} goal={goalEdit} isNew={false} onClose={() => setGoalEdit(null)} onDeleted={() => setGoalOpen(null)} />}
      {chEdit && <ChallengeEditor challenge={chEdit} onClose={() => setChEdit(null)} />}
      {reviewing && <ReviewScreen decks={reviewing} onClose={() => setReviewing(null)} />}
    </div>
  );
}
