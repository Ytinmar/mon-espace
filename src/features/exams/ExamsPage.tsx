import { GraduationCap, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { newExam } from '../../data/actions';
import { useCards, useDecks, useExams, useFocusSessions, useTasks, useToday } from '../../data/hooks';
import type { Deck, Exam } from '../../data/types';
import { countdown, sortExams } from '../../domain/exams';
import { Empty, Segmented } from '../../ui/components';
import { CardsTab } from './CardsTab';
import { GradesTab } from './GradesTab';
import { SubjectsTab } from './SubjectsTab';
import { ReviewScreen } from './ReviewScreen';
import { deckStats } from '../../domain/cards';
import { ExamCard } from './ExamCard';
import { ExamEditor } from './ExamEditor';
import { PlanSheet } from './PlanSheet';
import './exams.css';

type Tab = 'exams' | 'cards' | 'grades' | 'bilan';
const SLUGS: Record<Tab, string> = { exams: '', cards: 'fiches', grades: 'notes', bilan: 'bilan' };
const readTab = (): Tab => {
  const slug = window.location.hash.replace('#', '').split('/')[1] ?? '';
  return (Object.keys(SLUGS) as Tab[]).find((t) => SLUGS[t] === slug) ?? 'exams';
};
const TITLES: Record<Tab, string> = { exams: 'Examens', cards: 'Fiches', grades: 'Notes', bilan: 'Bilan' };

export function ExamsPage() {
  const [tab, setTabState] = useState<Tab>(readTab);
  useEffect(() => {
    const on = () => setTabState(readTab());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const setTab = (t: Tab) => {
    window.location.hash = SLUGS[t] ? `exams/${SLUGS[t]}` : 'exams';
  };
  const decks = useDecks();
  const cards = useCards();
  const exams = useExams();
  const tasks = useTasks();
  const sessions = useFocusSessions();
  const today = useToday();
  const [edit, setEdit] = useState<{ exam: Exam; isNew: boolean } | null>(null);
  const [planFor, setPlanFor] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<Deck[] | null>(null);
  if (!exams || !tasks || !sessions) return null;
  const { upcoming, past } = sortExams(exams, today);
  const next = upcoming[0];
  const planExam = planFor ? exams.find((e) => e.id === planFor) : undefined;
  const cardsDue = (decks ?? []).reduce((n, d) => n + deckStats(d, cards ?? [], today).dueNow, 0);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Études</div>
          <h1>{TITLES[tab]}</h1>
          <p className="sub">
            {tab === 'grades'
              ? 'Tes moyennes par matière, et la note qu’il te faut aux prochains examens.'
              : tab === 'bilan'
              ? 'Où tu en es dans chaque matière, pour repérer celle que tu délaisses avant les examens.'
              : tab === 'cards'
              ? cardsDue
                ? `${cardsDue} fiche${cardsDue > 1 ? 's' : ''} à réviser aujourd'hui.`
                : 'Tes fiches de révision, reposées au bon moment pour bien les retenir.'
              : next
              ? `Prochain examen : ${next.subject}, ${countdown(next.date, today).label.toLowerCase()}.`
              : "Ajoute tes examens : l'app compte les jours et répartit tes révisions dans le planning."}
          </p>
        </div>
        {tab === 'exams' && (
          <button className="btn primary" onClick={() => setEdit({ exam: newExam(), isNew: true })}>
            <Plus size={17} /> Ajouter un examen
          </button>
        )}
      </div>
      <div style={{ marginBottom: 16 }}>
        <Segmented<Tab>
          value={tab}
          options={[
            { value: 'exams', label: 'Examens' },
            { value: 'cards', label: cardsDue ? `Fiches (${cardsDue})` : 'Fiches' },
            { value: 'grades', label: 'Notes' },
            { value: 'bilan', label: 'Bilan' },
          ]}
          onChange={setTab}
          label="Section"
        />
      </div>

      {tab === 'grades' ? (
        <GradesTab />
      ) : tab === 'bilan' ? (
        <SubjectsTab />
      ) : tab === 'cards' ? (
        <CardsTab />
      ) : upcoming.length === 0 ? (
        <div className="card">
          <Empty
            icon={<GraduationCap size={28} />}
            title="Aucun examen à venir"
            text="Indique la matière et la date : tu verras le nombre de jours restants, et l'app peut créer un plan de révision (séances réparties jusqu'à la veille)."
            action={
              <button className="btn primary" onClick={() => setEdit({ exam: newExam(), isNew: true })}>
                <Plus size={17} /> Ajouter un examen
              </button>
            }
          />
        </div>
      ) : (
        <div className="exam-list">
          {upcoming.map((e) => (
            <div className="card" key={e.id}>
              <ExamCard
                exam={e}
                tasks={tasks}
                sessions={sessions}
                today={today}
                onOpen={() => setEdit({ exam: e, isNew: false })}
                onPlan={() => setPlanFor(e.id)}
                cardsDue={(decks ?? []).filter((d) => d.examId === e.id).reduce((n, d) => n + deckStats(d, cards ?? [], today).dueNow, 0)}
                onCards={() => setReviewing((decks ?? []).filter((d) => d.examId === e.id))}
              />
            </div>
          ))}
        </div>
      )}

      {tab === 'exams' && past.length > 0 && (
        <details className="card exam-past" style={{ marginTop: 16 }}>
          <summary>
            <b>Examens passés</b> <span className="count">{past.length}</span>
          </summary>
          {past.map((e) => (
            <ExamCard key={e.id} exam={e} tasks={tasks} sessions={sessions} today={today} compact onOpen={() => setEdit({ exam: e, isNew: false })} />
          ))}
        </details>
      )}

      {edit && (
        <ExamEditor
          exam={edit.exam}
          isNew={edit.isNew}
          onClose={() => setEdit(null)}
          // un nouvel examen à venir : on propose tout de suite le plan de révision
          onSaved={(e) => edit.isNew && countdown(e.date, today).days >= 1 && setPlanFor(e.id)}
        />
      )}
      {reviewing && <ReviewScreen decks={reviewing} onClose={() => setReviewing(null)} />}
      {planExam && <PlanSheet key={planExam.id} exam={planExam} onClose={() => setPlanFor(null)} />}
    </div>
  );
}
