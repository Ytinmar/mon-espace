import { AlertTriangle, BarChart3, Layers, Play } from 'lucide-react';
import { useState } from 'react';
import { useCards, useCourses, useDecks, useExams, useFocusSessions, useGrades, useQuizzes, useSemesters, useTasks, useToday } from '../../data/hooks';
import type { Deck } from '../../data/types';
import { diffDays, formatDuration } from '../../domain/dates';
import { fmtNote } from '../../domain/grades';
import { subjectSummaries, type Period, type SubjectSummary } from '../../domain/subjects';
import { Empty, Segmented } from '../../ui/components';
import { reviseNow } from './ExamCard';
import { ReviewScreen } from './ReviewScreen';

const PERIOD_KEY = 'mon-espace-bilan-period';
const PERIOD_LABEL: Record<Period, string> = { 7: '7 derniers jours', 30: '30 derniers jours', 0: 'depuis le début' };

function ago(day: string | undefined, today: string): string {
  if (!day) return 'jamais';
  const n = diffDays(day, today);
  return n <= 0 ? "aujourd'hui" : n === 1 ? 'hier' : `il y a ${n} jours`;
}

/** Bilan de révision par matière : temps Focus, plan, fiches, examens blancs, moyenne. */
export function SubjectsTab() {
  const today = useToday();
  const exams = useExams();
  const semesters = useSemesters();
  const courses = useCourses();
  const grades = useGrades();
  const decks = useDecks();
  const cards = useCards();
  const tasks = useTasks();
  const sessions = useFocusSessions();
  const quizzes = useQuizzes();
  const [period, setPeriodState] = useState<Period>(() => {
    const v = Number(localStorage.getItem(PERIOD_KEY) ?? 7);
    return v === 30 || v === 0 ? v : 7;
  });
  const setPeriod = (p: Period) => {
    localStorage.setItem(PERIOD_KEY, String(p));
    setPeriodState(p);
  };
  const [reviewing, setReviewing] = useState<Deck[] | null>(null);
  if (!exams || !semesters || !courses || !grades || !decks || !cards || !tasks || !sessions || !quizzes) return null;

  const list = subjectSummaries({ exams, semesters, courses, grades, decks, cards, tasks, sessions, quizzes }, today, period);
  if (list.length === 0)
    return (
      <div className="card">
        <Empty
          icon={<BarChart3 size={28} />}
          title="Pas encore de matière"
          text="Ajoute un examen (onglet Examens) ou une matière (onglet Notes) : le bilan rassemble ici, pour chaque matière, ton temps de concentration, tes fiches, tes examens blancs et ta moyenne."
        />
      </div>
    );

  const neglected = list.filter((s) => s.neglected);
  const byTime = [...list].sort((a, b) => b.focusMin - a.focusMin || a.name.localeCompare(b.name, 'fr'));
  const max = Math.max(1, ...byTime.map((s) => s.focusMin));
  const total = list.reduce((n, s) => n + s.focusMin, 0);

  return (
    <>
      <div style={{ marginBottom: 16 }}>
        <Segmented<Period>
          value={period}
          onChange={setPeriod}
          label="Période"
          options={[
            { value: 7, label: '7 jours' },
            { value: 30, label: '30 jours' },
            { value: 0, label: 'Tout' },
          ]}
        />
      </div>

      {neglected.length > 0 && (
        <div className="card bilan-alert" role="status">
          <AlertTriangle size={20} aria-hidden />
          <div>
            <b>À ne pas laisser de côté</b>
            {neglected.map((s) => (
              <p key={s.key} className="small">
                <b>{s.name}</b> : examen {s.daysLeft === 0 ? "aujourd'hui" : `dans ${s.daysLeft} jour${s.daysLeft! > 1 ? 's' : ''}`}, dernière révision {ago(s.lastActivity, today)}.
              </p>
            ))}
          </div>
        </div>
      )}

      <div className="card" style={{ marginTop: neglected.length ? 16 : 0 }}>
        <div className="card-head">
          <h2>Temps de concentration</h2>
          <span className="count">{total ? formatDuration(total) : '0 min'}</span>
        </div>
        <p className="small muted" style={{ marginTop: -6, marginBottom: 12 }}>Par matière, {PERIOD_LABEL[period]}.</p>
        <div className="hbars" role="table" aria-label="Temps de concentration par matière">
          {byTime.map((s) => (
            <div className="hbar" role="row" key={s.key} title={`${s.name} : ${formatDuration(s.focusMin)}`}>
              <span className="hbar-label" role="rowheader">{s.name}</span>
              <span className="hbar-track" role="cell" aria-hidden>
                {s.focusMin > 0 && <i style={{ width: `${(s.focusMin / max) * 100}%` }} />}
              </span>
              <span className="hbar-value" role="cell">{s.focusMin ? formatDuration(s.focusMin) : '—'}</span>
            </div>
          ))}
        </div>
        {total === 0 && (
          <p className="small muted" style={{ marginTop: 10 }}>
            Aucune séance Focus reliée à une matière sur cette période. Une séance compte pour une matière quand sa tâche est une séance du plan de révision, ou quand son titre contient le nom de la matière (ex. « Réviser Droit civil »).
          </p>
        )}
      </div>

      <div className="exam-list" style={{ marginTop: 16 }}>
        {list.map((s) => (
          <SubjectCard key={s.key} s={s} today={today} onCards={() => setReviewing(decks.filter((d) => s.deckIds.includes(d.id)))} />
        ))}
      </div>

      <p className="small faint" style={{ marginTop: 12 }}>
        Les matières sont reliées par leur nom (sans tenir compte des majuscules ni des accents) : donne le même nom à l'examen, à la matière dans Notes et au paquet de fiches (ou relie le paquet à l'examen).
      </p>
      {reviewing && <ReviewScreen decks={reviewing} onClose={() => setReviewing(null)} />}
    </>
  );
}

function SubjectCard({ s, today, onCards }: { s: SubjectSummary; today: string; onCards: () => void }) {
  const c = s.cards;
  return (
    <div className="card subject-card">
      <div className="subject-head">
        <i className="deck-dot" style={{ background: s.color }} />
        <b className="grow">{s.name}</b>
        {s.neglected && (
          <span className="chip bilan-chip">
            <AlertTriangle size={12} aria-hidden /> Délaissée
          </span>
        )}
        {s.daysLeft !== undefined && <span className="chip">{s.daysLeft === 0 ? "Aujourd'hui" : `J-${s.daysLeft}`}</span>}
      </div>
      <dl className="subject-stats">
        <div>
          <dt>Concentration</dt>
          <dd>{s.focusMin ? formatDuration(s.focusMin) : '—'}</dd>
        </div>
        <div>
          <dt>Plan de révision</dt>
          <dd>{s.plan.total ? `${s.plan.done}/${s.plan.total} séances` : '—'}</dd>
        </div>
        <div>
          <dt>Fiches sues</dt>
          <dd>{c.total ? `${c.mature}/${c.total}` : '—'}</dd>
        </div>
        <div>
          <dt>Examens blancs</dt>
          <dd>{s.quiz.last !== undefined ? `${fmtNote(s.quiz.last, 1)}/20` : '—'}</dd>
        </div>
        <div>
          <dt>Moyenne</dt>
          <dd>{s.average !== null ? `${fmtNote(s.average, 1)}/20` : '—'}</dd>
        </div>
        <div>
          <dt>Dernière révision</dt>
          <dd>{ago(s.lastActivity, today)}</dd>
        </div>
      </dl>
      {(c.total > 0 || s.quiz.count > 1) && (
        <p className="small muted">
          {c.total > 0 && `${c.learning} fiche${c.learning > 1 ? 's' : ''} en cours, ${c.fresh} nouvelle${c.fresh > 1 ? 's' : ''}${c.lapses ? `, ${c.lapses} oubli${c.lapses > 1 ? 's' : ''} au total` : ''}.`}
          {s.quiz.count > 1 && ` ${s.quiz.count} examens blancs, moyenne ${fmtNote(s.quiz.average!, 1)}/20.`}
        </p>
      )}
      {(s.nextTask || c.due > 0) && (
        <div className="row wrap" style={{ gap: 8, marginTop: 4 }}>
          {s.nextTask && (
            <button className="btn small primary" onClick={() => void reviseNow(s.nextTask!)}>
              <Play size={14} /> Réviser maintenant
            </button>
          )}
          {c.due > 0 && (
            <button className="btn small" onClick={onCards}>
              <Layers size={14} /> Fiches ({c.due})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
