import { GraduationCap, Plus } from 'lucide-react';
import { useState } from 'react';
import { newExam } from '../../data/actions';
import { useExams, useFocusSessions, useTasks, useToday } from '../../data/hooks';
import type { Exam } from '../../data/types';
import { countdown, sortExams } from '../../domain/exams';
import { Empty } from '../../ui/components';
import { ExamCard } from './ExamCard';
import { ExamEditor } from './ExamEditor';
import { PlanSheet } from './PlanSheet';
import './exams.css';

export function ExamsPage() {
  const exams = useExams();
  const tasks = useTasks();
  const sessions = useFocusSessions();
  const today = useToday();
  const [edit, setEdit] = useState<{ exam: Exam; isNew: boolean } | null>(null);
  const [planFor, setPlanFor] = useState<string | null>(null);
  if (!exams || !tasks || !sessions) return null;
  const { upcoming, past } = sortExams(exams, today);
  const next = upcoming[0];
  const planExam = planFor ? exams.find((e) => e.id === planFor) : undefined;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Révisions</div>
          <h1>Examens</h1>
          <p className="sub">
            {next
              ? `Prochain examen : ${next.subject}, ${countdown(next.date, today).label.toLowerCase()}.`
              : "Ajoute tes examens : l'app compte les jours et répartit tes révisions dans le planning."}
          </p>
        </div>
        <button className="btn primary" onClick={() => setEdit({ exam: newExam(), isNew: true })}>
          <Plus size={17} /> Ajouter un examen
        </button>
      </div>

      {upcoming.length === 0 ? (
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
              <ExamCard exam={e} tasks={tasks} sessions={sessions} today={today} onOpen={() => setEdit({ exam: e, isNew: false })} onPlan={() => setPlanFor(e.id)} />
            </div>
          ))}
        </div>
      )}

      {past.length > 0 && (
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
      {planExam && <PlanSheet key={planExam.id} exam={planExam} onClose={() => setPlanFor(null)} />}
    </div>
  );
}
