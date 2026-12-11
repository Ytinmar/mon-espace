import { CalendarPlus, ChevronLeft, ChevronRight, Inbox, Plus, Sun } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { toggleTaskDone } from '../../data/actions';
import { useCategoryMap, useNowMinutes, useSettings, useTasks, useToday } from '../../data/hooks';
import type { DayKey, Task } from '../../data/types';
import {
  WEEKDAYS_ABBR, addDays, addMonths, formatLong, formatMonth, fromKey, fromMinutes, startOfMonth,
  startOfWeek, toMinutes, weekday,
} from '../../domain/dates';
import { inboxTasks, occurrencesOn, type Occurrence } from '../../domain/tasks';
import { Check, Empty, Segmented } from '../../ui/components';
import { TaskRow } from './TaskRow';
import { useTaskSheets } from './TaskSheets';
import './planning.css';

type View = 'day' | 'week' | 'month';

export function PlanningPage() {
  const today = useToday();
  const [view, setView] = useState<View>(() => (window.innerWidth < 700 ? 'day' : 'week'));
  const [cursor, setCursor] = useState<DayKey>(today);
  const tasks = useTasks();
  const sheets = useTaskSheets();

  const step = (dir: number) => {
    if (view === 'day') setCursor(addDays(cursor, dir));
    if (view === 'week') setCursor(addDays(cursor, dir * 7));
    if (view === 'month') setCursor(addMonths(cursor, dir));
  };
  const title =
    view === 'day'
      ? formatLong(cursor)
      : view === 'week'
        ? weekTitle(startOfWeek(cursor))
        : formatMonth(cursor);

  const openDay = (d: DayKey) => {
    setCursor(d);
    setView('day');
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Planning</div>
          <h1>{title}</h1>
        </div>
        <div className="fab-row">
          <button className="btn" onClick={() => sheets.create({ kind: 'event', date: cursor, start: '09:00', duration: 60 })}>
            <CalendarPlus size={18} /> Événement
          </button>
          <button className="btn primary" onClick={() => sheets.create({ date: cursor })}>
            <Plus size={18} /> Tâche
          </button>
        </div>
      </div>

      <div className="row wrap" style={{ justifyContent: 'space-between', marginBottom: 16 }}>
        <Segmented<View>
          label="Vue"
          value={view}
          onChange={setView}
          options={[
            { value: 'day', label: 'Jour' },
            { value: 'week', label: 'Semaine' },
            { value: 'month', label: 'Mois' },
          ]}
        />
        <div className="row">
          <button className="icon-btn filled" aria-label="Précédent" onClick={() => step(-1)}>
            <ChevronLeft size={20} />
          </button>
          <button className="btn small" onClick={() => setCursor(today)} disabled={cursor === today}>
            Aujourd'hui
          </button>
          <button className="icon-btn filled" aria-label="Suivant" onClick={() => step(1)}>
            <ChevronRight size={20} />
          </button>
        </div>
      </div>

      {!tasks ? null : view === 'day' ? (
        <DayView day={cursor} tasks={tasks} />
      ) : view === 'week' ? (
        <WeekView start={startOfWeek(cursor)} tasks={tasks} onOpenDay={openDay} />
      ) : (
        <MonthView month={startOfMonth(cursor)} tasks={tasks} onOpenDay={openDay} />
      )}
    </div>
  );
}

function weekTitle(start: DayKey): string {
  const end = addDays(start, 6);
  const s = fromKey(start);
  const e = fromKey(end);
  const month = (d: Date) => d.toLocaleDateString('fr-FR', { month: 'short' });
  if (s.getMonth() === e.getMonth()) return `${s.getDate()} – ${e.getDate()} ${month(e)}`;
  return `${s.getDate()} ${month(s)} – ${e.getDate()} ${month(e)}`;
}

// ================= Vue jour =================

const HOUR_PX = 60;

function DayView({ day, tasks }: { day: DayKey; tasks: Task[] }) {
  const settings = useSettings();
  const today = useToday();
  const now = useNowMinutes();
  const sheets = useTaskSheets();
  const occs = useMemo(() => occurrencesOn(tasks, day), [tasks, day]);
  const timed = occs.filter((o) => o.task.start);
  const flexible = occs.filter((o) => !o.task.start);
  const inbox = useMemo(() => inboxTasks(tasks), [tasks]);

  // plage horaire affichée : réglages, élargie si un élément en sort
  let startH = Math.floor(toMinutes(settings.dayStart) / 60);
  let endH = Math.ceil(toMinutes(settings.dayEnd) / 60);
  for (const o of timed) {
    const s = toMinutes(o.task.start!);
    startH = Math.min(startH, Math.floor(s / 60));
    endH = Math.max(endH, Math.ceil((s + o.task.duration) / 60));
  }
  endH = Math.min(24, Math.max(endH, startH + 1));
  const hours = Array.from({ length: endH - startH }, (_, i) => startH + i);
  const lanes = layoutLanes(timed);

  return (
    <div className="day-layout">
      <div className="card timeline-card">
        <div className="timeline" style={{ height: hours.length * HOUR_PX }}>
          {hours.map((h, i) => (
            <button
              key={h}
              className="hour-row"
              style={{ top: i * HOUR_PX, height: HOUR_PX }}
              onClick={() => sheets.create({ date: day, start: fromMinutes(h * 60), duration: 60 })}
              aria-label={`Ajouter à ${h} h`}
            >
              <span className="hour-label">{String(h).padStart(2, '0')}:00</span>
            </button>
          ))}
          {timed.map((o) => {
            const s = toMinutes(o.task.start!);
            const top = ((s - startH * 60) / 60) * HOUR_PX;
            const height = Math.max(26, (o.task.duration / 60) * HOUR_PX - 3);
            const { lane, of } = lanes.get(o.task.id)!;
            return (
              <TimelineBlock key={o.task.id} occ={o} style={{ top, height, left: `calc(58px + (100% - 62px) * ${lane / of})`, width: `calc((100% - 62px) / ${of} - 4px)` }} />
            );
          })}
          {day === today && now >= startH * 60 && now <= endH * 60 && (
            <div className="now-line" style={{ top: ((now - startH * 60) / 60) * HOUR_PX }} />
          )}
        </div>
      </div>

      <div className="grid" style={{ alignContent: 'start' }}>
        <div className="card">
          <div className="card-head">
            <h2>Dans la journée, sans horaire</h2>
            <span className="count">{flexible.length}</span>
          </div>
          {flexible.length ? (
            <div className="list">
              {flexible.map((o) => (
                <TaskRow key={o.task.id} occ={o} allowPlace />
              ))}
            </div>
          ) : (
            <Empty icon={<Sun size={26} />} title="Rien de flexible ce jour-là" text="Les tâches sans horaire apparaissent ici." />
          )}
          <button className="btn ghost" style={{ marginTop: 6 }} onClick={() => sheets.create({ date: day })}>
            <Plus size={17} /> Ajouter une tâche
          </button>
        </div>

        <div className="card">
          <div className="card-head">
            <h2>À planifier</h2>
            <span className="count">{inbox.length}</span>
          </div>
          {inbox.length ? (
            <div className="list">
              {inbox.map((t) => (
                <InboxRow key={t.id} task={t} day={day} />
              ))}
            </div>
          ) : (
            <Empty icon={<Inbox size={26} />} title="Aucune tâche en attente" text="Les tâches sans date atterrissent ici." />
          )}
          <button className="btn ghost" style={{ marginTop: 6 }} onClick={() => sheets.create({})}>
            <Plus size={17} /> Ajouter sans date
          </button>
        </div>
      </div>
    </div>
  );
}

function InboxRow({ task, day }: { task: Task; day: DayKey }) {
  const sheets = useTaskSheets();
  const cats = useCategoryMap();
  const cat = task.categoryId ? cats.get(task.categoryId) : undefined;
  return (
    <div className="list-item">
      <div className="body" onClick={() => sheets.edit(task)} role="button" tabIndex={0}>
        <div className="title">{task.title}</div>
        <div className="meta">
          {cat && (
            <span className="row" style={{ gap: 4 }}>
              <span className="dot" style={{ ['--c' as string]: cat.color }} />
              {cat.name}
            </span>
          )}
          {task.priority > 0 && <span className={`prio-${task.priority}`}>{'!'.repeat(task.priority)}</span>}
        </div>
      </div>
      <button className="btn small" onClick={() => sheets.place(task, day)}>
        Placer
      </button>
    </div>
  );
}

function TimelineBlock({ occ, style }: { occ: Occurrence; style: CSSProperties }) {
  const cats = useCategoryMap();
  const sheets = useTaskSheets();
  const { task, day, done, abandoned } = occ;
  const cat = task.categoryId ? cats.get(task.categoryId) : undefined;
  const color = cat?.color ?? 'var(--accent)';
  const end = fromMinutes(toMinutes(task.start!) + task.duration);
  return (
    <div
      className={`tl-block ${done ? 'done' : ''} ${abandoned ? 'abandoned' : ''} ${task.kind}`}
      style={{ ...style, ['--c' as string]: color }}
      onClick={() => sheets.edit(task, day)}
      role="button"
      tabIndex={0}
    >
      {task.kind === 'task' && (
        <Check on={done} color={color} label={`Terminer « ${task.title} »`} onToggle={() => toggleTaskDone(task, day)} />
      )}
      <div style={{ overflow: 'hidden' }}>
        <div className="tl-title">{task.title}</div>
        {task.duration >= 40 && (
          <div className="tl-time">
            {task.start} – {end}
          </div>
        )}
      </div>
    </div>
  );
}

/** Répartit les éléments qui se chevauchent en colonnes. */
function layoutLanes(occs: Occurrence[]): Map<string, { lane: number; of: number }> {
  const items = occs
    .map((o) => ({ id: o.task.id, s: toMinutes(o.task.start!), e: toMinutes(o.task.start!) + Math.max(o.task.duration, 25) }))
    .sort((a, b) => a.s - b.s || b.e - a.e);
  const out = new Map<string, { lane: number; of: number }>();
  let group: { id: string; s: number; e: number; lane: number }[] = [];
  let groupEnd = -1;
  const flush = () => {
    const of = Math.max(1, ...group.map((g) => g.lane + 1));
    for (const g of group) out.set(g.id, { lane: g.lane, of });
    group = [];
  };
  for (const it of items) {
    if (it.s >= groupEnd && group.length) flush();
    const laneEnds: number[] = [];
    for (const g of group) laneEnds[g.lane] = Math.max(laneEnds[g.lane] ?? -1, g.e);
    let lane = 0;
    while (laneEnds[lane] !== undefined && laneEnds[lane] > it.s) lane++;
    group.push({ ...it, lane });
    groupEnd = Math.max(groupEnd, it.e);
  }
  if (group.length) flush();
  return out;
}

// ================= Vue semaine =================

function WeekView({ start, tasks, onOpenDay }: { start: DayKey; tasks: Task[]; onOpenDay: (d: DayKey) => void }) {
  const today = useToday();
  const cats = useCategoryMap();
  const sheets = useTaskSheets();
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <div className="week-grid">
      {days.map((d) => {
        const occs = occurrencesOn(tasks, d);
        const date = fromKey(d);
        return (
          <div key={d} className={`card week-col ${d === today ? 'is-today' : ''}`}>
            <button className="week-head" onClick={() => onOpenDay(d)}>
              <span className="muted small">{WEEKDAYS_ABBR[weekday(d)]}</span>
              <span className="week-num">{date.getDate()}</span>
            </button>
            <div className="week-items">
              {occs.map((o) => {
                const cat = o.task.categoryId ? cats.get(o.task.categoryId) : undefined;
                return (
                  <div
                    key={o.task.id}
                    className={`week-item ${o.done ? 'done' : ''} ${o.abandoned ? 'abandoned' : ''}`}
                    style={{ ['--c' as string]: cat?.color ?? 'var(--accent)' }}
                    onClick={() => sheets.edit(o.task, d)}
                    role="button"
                    tabIndex={0}
                  >
                    {o.task.kind === 'task' && (
                      <Check on={o.done} color={cat?.color} label={`Terminer « ${o.task.title} »`} onToggle={() => toggleTaskDone(o.task, d)} />
                    )}
                    <div style={{ overflow: 'hidden' }}>
                      {o.task.start && <div className="wi-time">{o.task.start}</div>}
                      <div className="wi-title">{o.task.title}</div>
                    </div>
                  </div>
                );
              })}
              <button className="week-add" onClick={() => sheets.create({ date: d })} aria-label="Ajouter ce jour-là">
                <Plus size={16} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ================= Vue mois =================

function MonthView({ month, tasks, onOpenDay }: { month: DayKey; tasks: Task[]; onOpenDay: (d: DayKey) => void }) {
  const today = useToday();
  const cats = useCategoryMap();
  const first = startOfWeek(month);
  const lastOfMonth = addDays(addMonths(month, 1), -1);
  const weeks = Math.ceil((weekday(month) + fromKey(lastOfMonth).getDate()) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i));
  const monthPrefix = month.slice(0, 7);
  return (
    <div className="card" style={{ padding: 10 }}>
      <div className="month-grid head">
        {WEEKDAYS_ABBR.map((w) => (
          <div key={w} className="muted small center" style={{ padding: 6 }}>{w}</div>
        ))}
      </div>
      <div className="month-grid">
        {cells.map((d) => {
          const occs = d.startsWith(monthPrefix) ? occurrencesOn(tasks, d) : [];
          return (
            <button key={d} className={`month-cell ${d.startsWith(monthPrefix) ? '' : 'out'} ${d === today ? 'is-today' : ''}`} onClick={() => onOpenDay(d)}>
              <span className="mc-num">{fromKey(d).getDate()}</span>
              <span className="mc-items">
                {occs.slice(0, 3).map((o) => {
                  const c = o.task.categoryId ? cats.get(o.task.categoryId)?.color : undefined;
                  return (
                    <span key={o.task.id} className={`mc-item ${o.done ? 'done' : ''}`} style={{ ['--c' as string]: c ?? 'var(--accent)' }}>
                      {o.task.title}
                    </span>
                  );
                })}
                {occs.length > 3 && <span className="mc-more">+{occs.length - 3}</span>}
              </span>
              {occs.length > 0 && (
                <span className="mc-dots">
                  {occs.slice(0, 4).map((o) => (
                    <span key={o.task.id} className="dot" style={{ ['--c' as string]: (o.task.categoryId && cats.get(o.task.categoryId)?.color) || 'var(--accent)' }} />
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
