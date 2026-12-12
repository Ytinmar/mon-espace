import { AlertCircle, CalendarClock, Layers, MapPin, Play } from 'lucide-react';
import { focusSetTask } from '../../data/actions';
import type { DayKey, Exam, FocusSession, Task } from '../../data/types';
import { formatLong, relativeLabel } from '../../domain/dates';
import { countdown, examProgress, formatHour } from '../../domain/exams';
import { formatMinutes } from '../../domain/focus';
import { Bar } from '../../ui/components';

/** Ouvre le mode Concentration sur cette séance de révision. */
export async function reviseNow(task: Task) {
  await focusSetTask(task.id);
  window.location.hash = 'focus';
}

export function ExamCard(props: {
  exam: Exam;
  tasks: Task[];
  sessions: FocusSession[];
  today: DayKey;
  compact?: boolean;
  onOpen?: () => void;
  onPlan?: () => void;
  cardsDue?: number; // fiches des paquets liés à revoir aujourd'hui
  onCards?: () => void;
}) {
  const { exam: e, today } = props;
  const cd = countdown(e.date, today);
  const p = examProgress(e, props.tasks, props.sessions, today);
  const past = cd.days < 0;
  const urgent = !past && cd.days <= 3;
  return (
    <div className={`exam-card ${past ? 'is-past' : ''}`} style={{ ['--exam' as string]: e.color }}>
      <button className="exam-count link-reset" onClick={props.onOpen} aria-label={`${e.subject} : ${cd.label}`}>
        <b>{cd.days > 1 ? cd.days : cd.short}</b>
        {cd.days > 1 && <span>jours</span>}
      </button>
      <div className="exam-body">
        <button className="link-reset exam-title" onClick={props.onOpen}>
          <b>{e.subject}</b>
          <span className={`small ${urgent ? 'exam-urgent' : 'muted'}`}>
            {formatLong(e.date)}
            {e.start ? ` · ${formatHour(e.start)}` : ''}
            {!past ? ` · ${cd.label.toLowerCase()}` : ''}
          </span>
          {!props.compact && e.location && (
            <span className="small muted row" style={{ gap: 4 }}>
              <MapPin size={13} /> {e.location}
            </span>
          )}
        </button>

        {p.total > 0 ? (
          <>
            <div className="exam-bar">
              <Bar value={p.done / p.total} color={e.color} />
            </div>
            <div className="small muted">
              {p.done} / {p.total} séance{p.total > 1 ? 's' : ''} de révision
              {p.focusMin > 0 ? ` · ${formatMinutes(p.focusMin)} en mode Focus` : ''}
            </div>
            {!past && p.next && (
              <div className="small row" style={{ gap: 4, marginTop: 2 }}>
                <CalendarClock size={13} /> Prochaine séance : {p.next.date ? relativeLabel(p.next.date, today).toLowerCase() : 'à planifier'} ({formatMinutes(p.next.duration)})
              </div>
            )}
            {!past && (p.late > 0 || p.afterExam > 0) && (
              <div className="small exam-warn row" style={{ gap: 4, marginTop: 2 }}>
                <AlertCircle size={13} />
                {p.afterExam > 0
                  ? `${p.afterExam} séance${p.afterExam > 1 ? 's' : ''} après l'examen : mets à jour le plan`
                  : `${p.late} séance${p.late > 1 ? 's' : ''} en retard : mets à jour le plan pour les répartir à nouveau`}
              </div>
            )}
          </>
        ) : (
          !past && <div className="small muted">Pas encore de plan de révision.</div>
        )}

        {!past && (
          <div className="row wrap" style={{ gap: 8, marginTop: 8 }}>
            {p.next && (
              <button className="btn small primary" onClick={() => void reviseNow(p.next!)}>
                <Play size={14} /> Réviser maintenant
              </button>
            )}
            {!!props.cardsDue && props.onCards && (
              <button className="btn small" onClick={props.onCards}>
                <Layers size={14} /> Fiches ({props.cardsDue})
              </button>
            )}
            {props.onPlan && (
              <button className="btn small" onClick={props.onPlan}>
                {e.plan ? 'Modifier le plan' : 'Créer le plan de révision'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
