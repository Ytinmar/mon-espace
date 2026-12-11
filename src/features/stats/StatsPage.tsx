import { BarChart3, Flame, Lightbulb, Minus, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useCategoryMap, useFocusSessions, useGoals, useHabitLogs, useHabits, useSettings, useTasks, useToday, useXpEvents } from '../../data/hooks';
import { addDays, diffDays, formatDayMonth, formatDuration, WEEKDAYS_ABBR } from '../../domain/dates';
import { isWeekly } from '../../domain/habits';
import { minutesBetween } from '../../domain/focus';
import {
  activityByDay,
  bucketValues,
  completions,
  habitStats,
  insights,
  logsByHabit,
  MOMENTS,
  momentCounts,
  pct,
  periodDef,
  summarize,
  timeByCategory,
  weekdayAverages,
  type StatsInput,
  type StatsPeriod,
} from '../../domain/stats';
import { Bar, Empty, Ring, Segmented } from '../../ui/components';
import { ActivityCalendar, BarChart, Legend, type Series } from './Charts';
import './stats.css';

const PERIODS: { value: StatsPeriod; label: string }[] = [
  { value: 'week', label: '7 jours' },
  { value: 'month', label: '30 jours' },
  { value: 'quarter', label: '3 mois' },
  { value: 'year', label: '12 mois' },
];

const PREV_LABEL: Record<StatsPeriod, string> = {
  week: '7 j. préc.',
  month: '30 j. préc.',
  quarter: '3 mois préc.',
  year: 'année préc.',
};

export function StatsPage() {
  const tasks = useTasks();
  const habits = useHabits(true);
  const logs = useHabitLogs();
  const xp = useXpEvents();
  const focus = useFocusSessions();
  const goals = useGoals();
  const settings = useSettings();
  const cats = useCategoryMap();
  const today = useToday();
  const [period, setPeriod] = useState<StatsPeriod>('month');
  const rest = useMemo(() => new Set(settings.restDates), [settings.restDates]);

  const data = useMemo(() => {
    if (!tasks || !habits || !logs || !xp || !goals) return null;
    const input: StatsInput = { tasks, habits, logs, xp, goals, restDates: rest, today };
    const def = periodDef(period, today);
    const comps = completions(tasks);
    const activity = activityByDay(comps, habits, logs);
    const lbh = logsByHabit(logs);
    const cur = summarize(input, def.from, def.to, activity, lbh);
    const prev = summarize(input, def.prevFrom, def.prevTo, activity, lbh);
    // Première utilisation réelle : avant, rien ne peut être compté comme « inactif ».
    const firstUse = [...activity.keys()].reduce((m, d) => (d < m ? d : m), def.to);
    const usedDays = diffDays(firstUse > def.from ? firstUse : def.from, def.to) + 1;
    // On ne compare que si l'app était déjà utilisée pendant (presque) toute la période précédente.
    const prevHasData = prev.tasksDone + prev.habitsDone > 0 && firstUse <= addDays(def.prevFrom, Math.floor(def.days / 10));
    const weekdays = weekdayAverages(activity, def.from, def.to);
    const moments = momentCounts(comps, def.from, def.to);
    const hstats = habitStats(input, lbh, def.from, def.to);
    const time = [...timeByCategory(input, comps, def.from, def.to)].sort((a, b) => b[1] - a[1]);
    const buckets = bucketValues(def.buckets, activity);
    const postponed = tasks
      .filter((t) => t.kind === 'task' && t.status === 'todo' && !t.repeat && t.postponedCount >= 2)
      .sort((a, b) => b.postponedCount - a.postponedCount)
      .slice(0, 3);
    return {
      def,
      usedDays,
      cur,
      prev,
      prevHasData,
      weekdays,
      moments,
      hstats,
      time,
      buckets,
      postponed,
      activity,
      hasAny: comps.length > 0 || logs.length > 0,
      tips: insights({ cur, prev, prevHasData, weekdays, moments, habits: hstats, tasks, period }),
    };
  }, [tasks, habits, logs, xp, goals, rest, today, period]);

  if (!data) return null;
  const { def, cur, prev } = data;
  const series: Series[] = [
    { name: 'Tâches', color: 'var(--accent)' },
    { name: 'Habitudes', color: 'var(--secondary)' },
  ];
  const momentTotal = data.moments.reduce((a, b) => a + b, 0);
  const timeTotal = data.time.reduce((s, [, m]) => s + m, 0);
  const goalsExist = (goals?.length ?? 0) > 0;
  const focusMin = {
    cur: minutesBetween(focus ?? [], def.from, def.to),
    prev: minutesBetween(focus ?? [], def.prevFrom, def.prevTo),
  };

  return (
    <div className="page stats-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Statistiques</div>
          <h1>Ton bilan</h1>
          <p className="sub">
            Du {formatDayMonth(def.from)} au {formatDayMonth(def.to)}
          </p>
        </div>
        <Segmented value={period} options={PERIODS} onChange={setPeriod} label="Période" />
      </div>

      {!data.hasAny && !(focus?.length) ? (
        <div className="card">
          <Empty
            icon={<BarChart3 size={28} />}
            title="Pas encore de statistiques"
            text="Elles se construisent à partir de ce que tu coches : tâches terminées et habitudes réussies. Reviens après quelques jours d'utilisation."
          />
        </div>
      ) : (
        <>
          <div className="kpis">
            <Kpi
              label="Tâches terminées"
              value={String(cur.tasksDone)}
              delta={data.prevHasData ? deltaCount(cur.tasksDone, prev.tasksDone) : undefined}
              prevLabel={PREV_LABEL[period]}
            />
            <Kpi
              label="Réussite des habitudes"
              value={cur.habitRate === null ? '—' : pct(cur.habitRate)}
              delta={data.prevHasData && cur.habitRate !== null && prev.habitRate !== null ? deltaPoints(cur.habitRate, prev.habitRate) : undefined}
              prevLabel={PREV_LABEL[period]}
              note={cur.habitRate === null ? 'Aucune habitude prévue' : undefined}
            />
            <Kpi
              label="Jours actifs"
              value={`${cur.activeDays}`}
              suffix={` / ${data.usedDays}`}
              note={data.usedDays < cur.days ? "depuis ta première utilisation" : 'au moins une chose cochée'}
            />
            <Kpi label="XP gagnés" value={String(cur.xp)} delta={data.prevHasData ? deltaCount(cur.xp, prev.xp) : undefined} prevLabel={PREV_LABEL[period]} />
            {focusMin.cur + focusMin.prev > 0 && (
              <Kpi
                label="Concentration"
                value={formatDuration(focusMin.cur)}
                delta={data.prevHasData ? deltaMinutes(focusMin.cur, focusMin.prev) : undefined}
                prevLabel={PREV_LABEL[period]}
              />
            )}
            {goalsExist && (
              <Kpi
                label="Étapes d'objectifs"
                value={String(cur.milestones)}
                note={cur.goalsAchieved ? `${cur.goalsAchieved} objectif${cur.goalsAchieved > 1 ? 's' : ''} atteint${cur.goalsAchieved > 1 ? 's' : ''}` : 'franchies'}
              />
            )}
          </div>

          {data.tips.length > 0 && (
            <div className="card">
              <div className="card-head">
                <h2 className="row" style={{ gap: 6 }}>
                  <Lightbulb size={18} /> À retenir
                </h2>
              </div>
              <ul className="tips">
                {data.tips.map((t, i) => (
                  <li key={i} className={`tip-${t.tone}`}>
                    {t.tone === 'good' ? <TrendingUp size={16} /> : t.tone === 'tip' ? <Sparkles size={16} /> : <BarChart3 size={16} />}
                    <span>{t.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="card">
            <div className="card-head">
              <h2>Activité</h2>
              <Legend series={series} />
            </div>
            <BarChart
              labels={def.buckets.map((b) => b.label)}
              titles={def.buckets.map((b) => b.title)}
              series={series}
              values={data.buckets.map((b) => [b.tasks, b.habits])}
              ariaLabel={`Activité : ${cur.tasksDone} tâches terminées et ${cur.habitsDone} habitudes réussies sur la période`}
            />
            <details className="sc-table">
              <summary>Voir les chiffres</summary>
              <table>
                <thead>
                  <tr>
                    <th>{period === 'year' ? 'Mois' : period === 'quarter' ? 'Semaine' : 'Jour'}</th>
                    <th>Tâches</th>
                    <th>Habitudes</th>
                  </tr>
                </thead>
                <tbody>
                  {def.buckets.map((b, i) => (
                    <tr key={b.from}>
                      <td>{b.title}</td>
                      <td>{data.buckets[i].tasks}</td>
                      <td>{data.buckets[i].habits}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </div>

          <div className="stats-grid">
            <div className="card">
              <div className="card-head">
                <h2>Habitudes</h2>
                <span className="small muted">réussite sur la période</span>
              </div>
              {data.hstats.length === 0 ? (
                <p className="small muted">Aucune habitude active.</p>
              ) : (
                <div className="hstats">
                  {data.hstats.map((s) => (
                    <div key={s.habit.id} className="hstat">
                      <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                        <span className="row" style={{ gap: 8, minWidth: 0 }}>
                          <i className="sc-key" style={{ background: s.habit.color }} />
                          <span className="ellipsis">{s.habit.name}</span>
                        </span>
                        <b>{s.rate === null ? '—' : pct(s.rate)}</b>
                      </div>
                      <Bar value={s.rate ?? 0} color={s.habit.color} />
                      <div className="meta">
                        {s.expected ? `${s.done} / ${s.expected} ${isWeekly(s.habit) ? 'fois' : 'jours'}` : 'Pas encore prévue sur cette période'}
                        {s.streak > 0 && (
                          <span className="streak">
                            <Flame size={13} /> {s.streak} {isWeekly(s.habit) ? 'sem.' : 'j'}
                          </span>
                        )}
                        {s.best > 1 && <span>record {s.best} {isWeekly(s.habit) ? 'sem.' : 'j'}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-head">
                <h2>Tâches</h2>
              </div>
              {cur.planned > 0 ? (
                <div className="row" style={{ gap: 16, marginBottom: 6 }}>
                  <Ring value={cur.plannedDone / cur.planned} size={76} stroke={8}>
                    <b>{pct(cur.plannedDone / cur.planned)}</b>
                  </Ring>
                  <div>
                    <p style={{ fontWeight: 600 }}>
                      {cur.plannedDone} sur {cur.planned} tâches prévues réalisées
                    </p>
                    <p className="small muted">
                      {cur.abandoned ? `${cur.abandoned} abandonnée${cur.abandoned > 1 ? 's' : ''} (non comptée${cur.abandoned > 1 ? 's' : ''})` : 'Aucune abandonnée'}
                      {' · '}les tâches du jour comptent une fois faites
                    </p>
                  </div>
                </div>
              ) : (
                <p className="small muted">Aucune tâche datée sur cette période.</p>
              )}
              {data.postponed.length > 0 && (
                <>
                  <div className="section-title">Souvent reportées</div>
                  {data.postponed.map((t) => (
                    <div key={t.id} className="row small" style={{ justifyContent: 'space-between', minHeight: 30 }}>
                      <span className="ellipsis">{t.title}</span>
                      <span className="muted">{t.postponedCount} fois</span>
                    </div>
                  ))}
                </>
              )}

              <div className="section-title">Temps par catégorie</div>
              {timeTotal === 0 ? (
                <p className="small muted">Rien à afficher : ce temps vient des événements du planning et des tâches terminées.</p>
              ) : (
                <>
                  <div className="hstats">
                    {data.time.map(([catId, min]) => {
                      const c = cats.get(catId);
                      const color = c?.color ?? 'var(--ink-3)';
                      return (
                        <div key={catId || 'none'} className="hstat">
                          <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                            <span className="row" style={{ gap: 8 }}>
                              <i className="sc-key" style={{ background: color }} />
                              {c?.name ?? 'Sans catégorie'}
                            </span>
                            <span>
                              <b>{formatDuration(min)}</b> <span className="muted small">· {Math.round((min / timeTotal) * 100)} %</span>
                            </span>
                          </div>
                          <Bar value={min / data.time[0][1]} color={color} />
                        </div>
                      );
                    })}
                  </div>
                  <p className="small faint" style={{ marginTop: 8 }}>Durées prévues des événements et des tâches terminées.</p>
                </>
              )}
            </div>

            {period !== 'week' && (
              <div className="card">
                <div className="card-head">
                  <h2>Jours de la semaine</h2>
                  <span className="small muted">moyenne par jour</span>
                </div>
                <BarChart
                  labels={WEEKDAYS_ABBR}
                  titles={['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']}
                  series={[{ name: 'Actions en moyenne', color: 'var(--accent)' }]}
                  values={data.weekdays.avg.map((v) => [v])}
                  height={160}
                  ariaLabel="Moyenne d'actions par jour de la semaine"
                />
              </div>
            )}

            <div className="card">
              <div className="card-head">
                <h2>Moments de la journée</h2>
                <span className="small muted">tâches cochées</span>
              </div>
              {momentTotal >= 3 ? (
                <div className="hstats">
                  {MOMENTS.map((m, i) => (
                    <div key={m} className="hstat">
                      <div className="row" style={{ justifyContent: 'space-between' }}>
                        <span>
                          {m} <span className="faint small">{['5 h – 12 h', '12 h – 18 h', '18 h – 23 h', '23 h – 5 h'][i]}</span>
                        </span>
                        <b>{data.moments[i]}</b>
                      </div>
                      <Bar value={data.moments[i] / Math.max(...data.moments)} color="var(--accent)" />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="small muted">Pas assez de tâches cochées sur la période pour le dire (il en faut au moins 3, hors tâches récurrentes).</p>
              )}
            </div>
          </div>

          {period === 'year' && (
            <div className="card">
              <div className="card-head">
                <h2>Calendrier d'activité</h2>
              </div>
              <ActivityCalendar activity={data.activity} today={today} from={def.from} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface Delta {
  dir: 'up' | 'down' | 'same';
  text: string;
}

function deltaCount(cur: number, prev: number): Delta {
  const d = cur - prev;
  if (d === 0) return { dir: 'same', text: 'stable' };
  return { dir: d > 0 ? 'up' : 'down', text: `${d > 0 ? '+' : '−'}${Math.abs(d)}` };
}

function deltaMinutes(cur: number, prev: number): Delta {
  const d = cur - prev;
  if (d === 0) return { dir: 'same', text: 'stable' };
  return { dir: d > 0 ? 'up' : 'down', text: `${d > 0 ? '+' : '−'}${formatDuration(Math.abs(d))}` };
}

function deltaPoints(cur: number, prev: number): Delta {
  const d = Math.round((cur - prev) * 100);
  if (d === 0) return { dir: 'same', text: 'stable' };
  return { dir: d > 0 ? 'up' : 'down', text: `${d > 0 ? '+' : '−'}${Math.abs(d)} pts` };
}

function Kpi(props: { label: string; value: string; suffix?: string; delta?: Delta; prevLabel?: string; note?: ReactNode }) {
  const Icon = props.delta?.dir === 'up' ? TrendingUp : props.delta?.dir === 'down' ? TrendingDown : Minus;
  return (
    <div className="card kpi">
      <span className="kpi-label">{props.label}</span>
      <b className="kpi-value">
        {props.value}
        {props.suffix && <small>{props.suffix}</small>}
      </b>
      {props.delta ? (
        <span className={`kpi-delta ${props.delta.dir}`} title="par rapport à la période précédente de même durée">
          <Icon size={14} /> {props.delta.text} <span className="faint">vs {props.prevLabel}</span>
        </span>
      ) : (
        <span className="kpi-delta same">{props.note ?? ''}</span>
      )}
    </div>
  );
}
