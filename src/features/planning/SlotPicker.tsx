import { CalendarClock } from 'lucide-react';
import { useMemo, useState } from 'react';
import { postponeTask } from '../../data/actions';
import { useNowMinutes, useSettings, useTasks, useToday } from '../../data/hooks';
import type { DayKey, Task } from '../../data/types';
import { addDays, formatDuration, relativeLabel, toMinutes } from '../../domain/dates';
import { freeSlots } from '../../domain/slots';
import { occurrencesOn } from '../../domain/tasks';
import { Empty, Sheet, useToast } from '../../ui/components';

/** Propose les créneaux libres d'un jour pour y placer une tâche flexible. */
export function SlotPicker(props: { task: Task; initialDay?: DayKey; onClose: () => void }) {
  const today = useToday();
  const now = useNowMinutes();
  const settings = useSettings();
  const tasks = useTasks() ?? [];
  const toast = useToast();
  const [day, setDay] = useState<DayKey>(() => {
    const d = props.initialDay && props.initialDay >= today ? props.initialDay : today;
    // journée déjà terminée : on propose directement le lendemain
    if (d === today && now + props.task.duration > toMinutes(settings.dayEnd)) return addDays(today, 1);
    return d;
  });

  const slots = useMemo(() => {
    const busy = occurrencesOn(tasks, day)
      .filter((o) => o.task.start && o.task.id !== props.task.id && !o.abandoned)
      .map((o) => ({ start: toMinutes(o.task.start!), end: toMinutes(o.task.start!) + o.task.duration }));
    return freeSlots(busy, settings.dayStart, settings.dayEnd, props.task.duration, day === today ? now : 0);
  }, [tasks, day, settings.dayStart, settings.dayEnd, props.task, today, now]);

  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(today, i));

  return (
    <Sheet title={`Placer « ${props.task.title} »`} onClose={props.onClose}>
      <p className="muted small" style={{ marginBottom: 12 }}>
        Créneaux libres d'au moins {formatDuration(props.task.duration)}, entre {settings.dayStart} et {settings.dayEnd}.
      </p>
      <div className="row wrap" style={{ marginBottom: 14 }}>
        {days.map((d) => (
          <button key={d} className={`btn small ${d === day ? 'primary' : ''}`} onClick={() => setDay(d)}>
            {relativeLabel(d, today)}
          </button>
        ))}
      </div>
      {slots.length === 0 ? (
        <Empty icon={<CalendarClock size={28} />} title="Aucun créneau libre assez long ce jour-là" text="Essaie un autre jour ou réduis la durée estimée." />
      ) : (
        <div className="list">
          {slots.map((s) => (
            <div key={s.start} className="list-item">
              <div className="body">
                <div className="title">{s.start} – {s.end}</div>
                <div className="meta">{formatDuration(s.minutes)} disponibles</div>
              </div>
              <button
                className="btn small primary"
                onClick={async () => {
                  await postponeTask(props.task, day, s.start);
                  toast(`Placée ${relativeLabel(day, today).toLowerCase()} à ${s.start}`);
                  props.onClose();
                }}
              >
                Placer à {s.start}
              </button>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
}
