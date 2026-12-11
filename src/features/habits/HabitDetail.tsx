import { Flame, Pencil, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSettings, useToday } from '../../data/hooks';
import type { DayKey, Habit } from '../../data/types';
import { WEEKDAYS_SHORT, addDays, formatLong, startOfWeek } from '../../domain/dates';
import { bestStreak, completionRate, currentStreak, frequencyLabel, goalLabel, isWeekly, type LogMap } from '../../domain/habits';
import { Sheet } from '../../ui/components';
import { DayCell, HabitControl } from './HabitControls';

const WEEKS = 18;

export function HabitDetail(props: { habit: Habit; logs: LogMap; onClose: () => void; onEdit: () => void }) {
  const { habit: h, logs } = props;
  const today = useToday();
  const settings = useSettings();
  const rest = useMemo(() => new Set(settings.restDates), [settings.restDates]);
  const [selected, setSelected] = useState<DayKey>(today);

  const unit = isWeekly(h) ? 'semaines' : 'jours';
  const streak = currentStreak(h, logs, today, rest);
  const best = bestStreak(h, logs, today, rest);
  const rates = [7, 30, 90].map((d) => ({ d, r: completionRate(h, logs, today, d, rest) }));
  const total = [...logs.values()].filter((v) => v >= h.target).length;

  const firstWeek = addDays(startOfWeek(today), -7 * (WEEKS - 1));
  const columns = Array.from({ length: WEEKS }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(firstWeek, w * 7 + d)));

  return (
    <Sheet
      title={h.name}
      onClose={props.onClose}
      width={680}
      footer={
        <>
          <span className="muted small" style={{ alignSelf: 'center' }}>
            {frequencyLabel(h)}
            {goalLabel(h) ? ` · ${goalLabel(h)}` : ''}
          </span>
          <button className="btn" onClick={props.onEdit}>
            <Pencil size={16} /> Modifier
          </button>
        </>
      }
    >
      {h.description && <p className="muted" style={{ marginBottom: 14 }}>{h.description}</p>}

      <div className="stat-tiles">
        <div className="stat-tile">
          <Flame size={18} style={{ color: h.color }} />
          <b>{streak}</b>
          <span>série en cours ({unit})</span>
        </div>
        <div className="stat-tile">
          <Trophy size={18} style={{ color: h.color }} />
          <b>{best}</b>
          <span>meilleure série</span>
        </div>
        <div className="stat-tile">
          <b>{total}</b>
          <span>jours réussis au total</span>
        </div>
      </div>

      <div className="section-title">Taux de réussite</div>
      <div className="grid" style={{ gap: 10 }}>
        {rates.map(({ d, r }) => (
          <div key={d} className="rate-row">
            <span className="muted small" style={{ width: 70 }}>{d} jours</span>
            <div className="bar grow" style={{ ['--c' as string]: h.color }}>
              <i style={{ width: `${Math.round((r.rate ?? 0) * 100)}%` }} />
            </div>
            <b style={{ width: 120, textAlign: 'right', fontSize: 14 }}>
              {r.rate === null ? '—' : `${Math.round(r.rate * 100)} %`}
              <span className="faint small" style={{ fontWeight: 400 }}> {r.expected ? `(${r.done}/${r.expected})` : ''}</span>
            </b>
          </div>
        ))}
      </div>
      <p className="small faint" style={{ marginTop: 6 }}>
        Seuls les jours où l'habitude était prévue sont comptés. Les jours de repos et la journée en cours ne sont jamais des échecs.
      </p>

      <div className="section-title">Historique — touche un jour pour le modifier</div>
      <div className="heatmap" role="grid" aria-label="Historique">
        <div className="hm-col hm-labels" aria-hidden="true">
          {WEEKDAYS_SHORT.map((l, i) => (
            <span key={i}>{i % 2 === 0 ? l : ''}</span>
          ))}
        </div>
        {columns.map((col, i) => (
          <div key={i} className="hm-col">
            {col.map((d) => (
              <div key={d} className={d === selected ? 'hm-selected' : ''}>
                <DayCell habit={h} day={d} value={logs.get(d) ?? 0} today={today} rest={rest} onSelect={() => setSelected(d)} />
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="card" style={{ background: 'var(--surface-2)', boxShadow: 'none', marginTop: 12, padding: 12 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span style={{ fontWeight: 600 }}>{selected === today ? "Aujourd'hui" : formatLong(selected)}</span>
          <HabitControl habit={h} day={selected} value={logs.get(selected) ?? 0} />
        </div>
      </div>
    </Sheet>
  );
}
