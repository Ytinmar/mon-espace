import { Archive, Flame, Plus, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { newHabit } from '../../data/actions';
import { useCategoryMap, useHabitLogs, useHabits, useSettings, useToday } from '../../data/hooks';
import type { DayKey, Habit, HabitLog } from '../../data/types';
import { WEEKDAYS_SHORT, addDays, weekday } from '../../domain/dates';
import {
  completionRate, currentStreak, frequencyLabel, goalLabel, isWeekly, logMap, weekCount, type LogMap,
} from '../../domain/habits';
import { Empty } from '../../ui/components';
import { DayCell, HabitControl } from './HabitControls';
import { HabitDetail } from './HabitDetail';
import { HabitEditor } from './HabitEditor';
import './habits.css';

export const HABIT_TEMPLATES: Partial<Habit>[] = [
  { name: 'Lire', type: 'count', target: 20, unit: 'pages', color: '#9b4dca', schedule: { kind: 'daily' } },
  { name: 'Faire du sport', type: 'check', target: 1, color: '#e8603c', schedule: { kind: 'weekly', times: 3 } },
  { name: "Boire de l'eau", type: 'count', target: 2000, unit: 'ml', color: '#0b8bb3', schedule: { kind: 'daily' } },
  { name: 'Réviser', type: 'count', target: 30, unit: 'min', color: '#2f6fed', schedule: { kind: 'days', days: [0, 1, 2, 3, 4] } },
  { name: "Ranger l'appartement", type: 'check', target: 1, color: '#3f8f6b', schedule: { kind: 'weekly', times: 1 } },
];

/** Regroupe les journaux par habitude. */
export function useLogsByHabit(): Map<string, LogMap> | undefined {
  const logs = useHabitLogs();
  return useMemo(() => {
    if (!logs) return undefined;
    const by = new Map<string, HabitLog[]>();
    for (const l of logs) (by.get(l.habitId) ?? by.set(l.habitId, []).get(l.habitId)!).push(l);
    return new Map([...by].map(([id, ls]) => [id, logMap(ls)]));
  }, [logs]);
}

export function HabitsPage() {
  const habits = useHabits(true);
  const logs = useLogsByHabit();
  const settings = useSettings();
  const today = useToday();
  const cats = useCategoryMap();
  const [editing, setEditing] = useState<{ habit: Habit; isNew: boolean } | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const rest = useMemo(() => new Set(settings.restDates), [settings.restDates]);

  if (!habits || !logs) return null;
  const active = habits.filter((h) => !h.archived);
  const archived = habits.filter((h) => h.archived);
  const detailHabit = habits.find((h) => h.id === detail);
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Habitudes</div>
          <h1>Ta régularité</h1>
          {rest.has(today) && <p className="sub">Aujourd'hui est un jour de repos : rien n'est attendu.</p>}
        </div>
        <button className="btn primary" onClick={() => setEditing({ habit: newHabit(), isNew: true })}>
          <Plus size={18} /> Habitude
        </button>
      </div>

      {active.length === 0 ? (
        <div className="card">
          <Empty icon={<Sparkles size={28} />} title="Aucune habitude pour l'instant" text="Commence avec une suggestion, tu pourras tout modifier ensuite." />
          <div className="row wrap" style={{ justifyContent: 'center', paddingBottom: 12 }}>
            {HABIT_TEMPLATES.map((t) => (
              <button key={t.name} className="btn small suggestion" onClick={() => setEditing({ habit: newHabit(t), isNew: true })}>
                <span className="dot" style={{ ['--c' as string]: t.color }} /> {t.name}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="card habit-table">
          <div className="habit-row habit-header" aria-hidden="true">
            <span />
            <div className="habit-week">
              {week.map((d) => (
                <span key={d} className={`hw-label ${d === today ? 'is-today' : ''}`}>{WEEKDAYS_SHORT[weekday(d)]}</span>
              ))}
            </div>
            <span />
          </div>
          {active.map((h) => (
            <HabitLine key={h.id} habit={h} logs={logs.get(h.id) ?? new Map()} week={week} today={today} rest={rest} onOpen={() => setDetail(h.id)} categoryName={h.categoryId ? cats.get(h.categoryId)?.name : undefined} />
          ))}
        </div>
      )}

      {active.length > 0 && HABIT_TEMPLATES.some((t) => !habits.some((h) => h.name === t.name)) && (
        <div className="row wrap" style={{ marginTop: 12 }}>
          <span className="small muted">Idées :</span>
          {HABIT_TEMPLATES.filter((t) => !habits.some((h) => h.name === t.name)).map((t) => (
            <button key={t.name} className="btn small suggestion" onClick={() => setEditing({ habit: newHabit(t), isNew: true })}>
              <span className="dot" style={{ ['--c' as string]: t.color }} /> {t.name}
            </button>
          ))}
        </div>
      )}

      {archived.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <button className="btn ghost" onClick={() => setShowArchived(!showArchived)}>
            <Archive size={17} /> {showArchived ? 'Masquer' : 'Afficher'} les habitudes archivées ({archived.length})
          </button>
          {showArchived && (
            <div className="card list" style={{ marginTop: 8 }}>
              {archived.map((h) => (
                <div key={h.id} className="list-item">
                  <span className="dot" style={{ ['--c' as string]: h.color }} />
                  <div className="body" onClick={() => setDetail(h.id)} role="button" tabIndex={0}>
                    <div className="title">{h.name}</div>
                    <div className="meta">{frequencyLabel(h)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {detailHabit && !editing && (
        <HabitDetail
          habit={detailHabit}
          logs={logs.get(detailHabit.id) ?? new Map()}
          onClose={() => setDetail(null)}
          onEdit={() => setEditing({ habit: detailHabit, isNew: false })}
        />
      )}
      {editing && <HabitEditor key={editing.habit.id} habit={editing.habit} isNew={editing.isNew} onClose={() => setEditing(null)} />}
    </div>
  );
}

function HabitLine(props: {
  habit: Habit;
  logs: LogMap;
  week: DayKey[];
  today: DayKey;
  rest: Set<DayKey>;
  onOpen: () => void;
  categoryName?: string;
}) {
  const { habit: h, logs, today, rest } = props;
  const streak = currentStreak(h, logs, today, rest);
  const r30 = completionRate(h, logs, today, 30, rest);
  const value = logs.get(today) ?? 0;
  return (
    <div className="habit-row">
      <div className="habit-name" onClick={props.onOpen} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && props.onOpen()}>
        <span className="habit-swatch" style={{ background: h.color }} />
        <div style={{ overflow: 'hidden' }}>
          <div className="title">{h.name}</div>
          <div className="meta">
            <span>{frequencyLabel(h)}</span>
            {goalLabel(h) && <span>· {goalLabel(h)}</span>}
            {isWeekly(h) && <span>· {weekCount(h, logs, today)}/{h.schedule.times} cette semaine</span>}
            {streak > 0 && (
              <span className="streak">
                <Flame size={13} /> {streak} {isWeekly(h) ? 'sem.' : 'j'}
              </span>
            )}
            {r30.rate !== null && <span>· {Math.round(r30.rate * 100)} % sur 30 j</span>}
          </div>
        </div>
      </div>
      <div className="habit-week">
        {props.week.map((d) => (
          <DayCell key={d} habit={h} day={d} value={logs.get(d) ?? 0} today={today} rest={rest} />
        ))}
      </div>
      <div className="habit-today">
        <HabitControl habit={h} day={today} value={value} />
      </div>
    </div>
  );
}
