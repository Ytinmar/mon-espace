import { Minus, Plus } from 'lucide-react';
import { setHabitValue } from '../../data/actions';
import type { DayKey, Habit } from '../../data/types';
import { isDone, isScheduled, isWeekly } from '../../domain/habits';
import { Check } from '../../ui/components';

export function stepFor(h: Habit): number {
  if (h.target <= 10) return 1;
  if (h.target <= 60) return 5;
  return Math.round(h.target / 8 / 10) * 10 || 10; // ex. 2000 ml -> pas de 250
}

/** Contrôle de validation d'une habitude pour un jour : case simple ou compteur. */
export function HabitControl({ habit, day, value }: { habit: Habit; day: DayKey; value: number }) {
  if (habit.type === 'check') {
    const on = isDone(habit, value);
    return <Check on={on} color={habit.color} label={on ? `Annuler « ${habit.name} »` : `Valider « ${habit.name} »`} onToggle={() => setHabitValue(habit, day, on ? 0 : 1)} />;
  }
  const step = stepFor(habit);
  const done = isDone(habit, value);
  return (
    <div className="counter" style={{ ['--c' as string]: habit.color }}>
      <button className="icon-btn" aria-label="Diminuer" disabled={value <= 0} onClick={() => setHabitValue(habit, day, Math.max(0, value - step))}>
        <Minus size={17} />
      </button>
      <span className={`counter-val ${done ? 'done' : ''}`}>
        {fmt(value)}
        <span className="faint">/{fmt(habit.target)}</span>
        {habit.unit ? <span className="faint"> {habit.unit}</span> : null}
      </span>
      <button className="icon-btn counter-plus" aria-label={`Ajouter ${step}`} onClick={() => setHabitValue(habit, day, value + step)}>
        <Plus size={17} />
      </button>
    </div>
  );
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','));

/** Pastille d'un jour : pleine = réussi, anneau = partiel, tiret = non prévu, vide = prévu et non fait. */
export function DayCell(props: { habit: Habit; day: DayKey; value: number; today: DayKey; rest: Set<DayKey>; onSelect?: () => void }) {
  const { habit: h, day, value, today, rest } = props;
  const done = isDone(h, value);
  const partial = !done && value > 0;
  const beforeStart = day < h.startDate;
  const scheduled = isWeekly(h) ? !rest.has(day) : isScheduled(h, day, rest);
  const future = day > today;
  const state = done ? 'done' : partial ? 'partial' : beforeStart || future ? 'off' : rest.has(day) ? 'rest' : scheduled ? (isWeekly(h) ? 'open' : day === today ? 'open' : 'missed') : 'off';
  const label = `${day} : ${done ? 'réussi' : partial ? 'partiel' : state === 'rest' ? 'repos' : state === 'off' ? 'non prévu' : state === 'missed' ? 'non fait' : 'à faire'}`;
  const clickable = !future && !beforeStart;
  const onClick = () => {
    if (!clickable) return;
    if (props.onSelect) return props.onSelect();
    if (h.type === 'check') setHabitValue(h, day, done ? 0 : 1);
    else setHabitValue(h, day, done ? 0 : h.target);
  };
  return (
    <button className={`hw-cell ${state} ${day === today ? 'is-today' : ''}`} style={{ ['--c' as string]: h.color }} onClick={onClick} disabled={!clickable} aria-label={label} title={label}>
      {state === 'partial' && <i style={{ height: `${Math.min(100, (value / h.target) * 100)}%` }} />}
    </button>
  );
}
