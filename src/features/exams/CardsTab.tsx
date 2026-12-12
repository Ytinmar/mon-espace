import { ClipboardCheck, FileUp, Layers, Play, Plus } from 'lucide-react';
import { useState } from 'react';
import { deleteQuiz, newDeck } from '../../data/actions';
import { useCards, useDecks, useExams, useQuizzes, useToday } from '../../data/hooks';
import type { Deck } from '../../data/types';
import { deckStats } from '../../domain/cards';
import { relativeLabel } from '../../domain/dates';
import { fmtNote } from '../../domain/grades';
import { scoreOn20 } from '../../domain/quiz';
import { Bar, ConfirmButton, Empty } from '../../ui/components';
import { DeckSheet } from './DeckSheet';
import { ImportSheet } from './ImportSheet';
import { QuizScreen } from './QuizScreen';
import { QuizSetup, type QuizConfig } from './QuizSetup';
import { ReviewScreen } from './ReviewScreen';

export function CardsTab() {
  const decks = useDecks();
  const cards = useCards();
  const exams = useExams() ?? [];
  const today = useToday();
  const [open, setOpen] = useState<{ deck: Deck; isNew: boolean } | null>(null);
  const [importFor, setImportFor] = useState<{ deckId?: string } | null>(null);
  const [reviewing, setReviewing] = useState<Deck[] | null>(null);
  const [quizSetup, setQuizSetup] = useState<{ deckIds?: string[] } | null>(null);
  const [quiz, setQuiz] = useState<{ config: QuizConfig; only?: string[]; n: number } | null>(null);
  const quizzes = useQuizzes() ?? [];
  if (!decks || !cards) return null;
  const sorted = [...decks].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const stats = new Map(sorted.map((d) => [d.id, deckStats(d, cards, today)]));
  const totalDue = [...stats.values()].reduce((n, s) => n + s.dueNow, 0);

  return (
    <>
      <div className="row wrap" style={{ gap: 8, marginBottom: 16 }}>
        <button className="btn primary" onClick={() => setImportFor({})}>
          <FileUp size={17} /> Importer des fiches (Claude)
        </button>
        <button className="btn" onClick={() => setOpen({ deck: newDeck(), isNew: true })}>
          <Plus size={17} /> Nouveau paquet
        </button>
        {cards.length > 0 && (
          <button className="btn" onClick={() => setQuizSetup({})}>
            <ClipboardCheck size={17} /> Examen blanc
          </button>
        )}
        {totalDue > 0 && sorted.length > 1 && (
          <button className="btn" onClick={() => setReviewing(sorted.filter((d) => (stats.get(d.id)?.dueNow ?? 0) > 0))}>
            <Play size={17} /> Tout réviser ({totalDue})
          </button>
        )}
      </div>

      {sorted.length === 0 ? (
        <div className="card">
          <Empty
            icon={<Layers size={28} />}
            title="Aucune fiche pour l'instant"
            text="Demande à Claude de transformer le PDF de ton cours en fiches, puis importe le fichier. L'app te repose chaque fiche au bon moment : souvent si tu te trompes, de plus en plus rarement si tu sais."
            action={
              <button className="btn primary" onClick={() => setImportFor({})}>
                <FileUp size={17} /> Importer des fiches
              </button>
            }
          />
        </div>
      ) : (
        <div className="exam-list">
          {sorted.map((d) => {
            const s = stats.get(d.id)!;
            const exam = d.examId ? exams.find((e) => e.id === d.examId) : undefined;
            return (
              <div className="card deck-card" key={d.id}>
                <button className="link-reset deck-head" onClick={() => setOpen({ deck: d, isNew: false })}>
                  <i className="deck-dot" style={{ background: d.color }} />
                  <b className="grow">{d.name}</b>
                  <span className="small muted">{s.total} fiche{s.total > 1 ? 's' : ''}</span>
                </button>
                {exam && <span className="small muted">Pour l'examen : {exam.subject}</span>}
                <div style={{ margin: '10px 0 4px' }}>
                  <Bar value={s.total ? s.mature / s.total : 0} color={d.color} />
                </div>
                <span className="small muted">
                  {s.mature} sue{s.mature > 1 ? 's' : ''} · {s.learning} en cours · {s.fresh} nouvelle{s.fresh > 1 ? 's' : ''}
                </span>
                <div className="row wrap" style={{ gap: 8, marginTop: 10 }}>
                  <button className="btn small primary" disabled={!s.dueNow} onClick={() => setReviewing([d])}>
                    <Play size={14} /> {s.dueNow ? `Réviser (${s.dueNow})` : 'À jour pour aujourd’hui'}
                  </button>
                  <button className="btn small" onClick={() => setOpen({ deck: d, isNew: false })}>Fiches</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {quizzes.length > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="card-head">
            <h2>Examens blancs <span className="count">{quizzes.length}</span></h2>
          </div>
          <div className="list">
            {quizzes.slice(0, 10).map((q) => {
              const names = q.deckIds.map((id) => decks.find((d) => d.id === id)?.name).filter(Boolean);
              return (
                <div className="list-item quiz-hist" key={q.id}>
                  <span className="quiz-hist-score">{fmtNote(scoreOn20(q.correct, q.total), 1)}</span>
                  <div className="body" style={{ cursor: 'default' }}>
                    <div className="title">{names.join(', ') || 'Paquets supprimés'}</div>
                    <div className="meta">
                      <span>{relativeLabel(q.date, today)}</span>
                      <span>{q.correct}/{q.total}</span>
                      <span>{q.mode === 'mcq' ? 'QCM' : 'Réponse libre'}</span>
                      <span>{Math.floor(q.seconds / 60)} min {String(q.seconds % 60).padStart(2, '0')}</span>
                    </div>
                  </div>
                  <ConfirmButton className="btn small ghost" label="Effacer" confirmLabel="Confirmer" onConfirm={() => void deleteQuiz(q.id)} />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {quizSetup && (
        <QuizSetup
          deckIds={quizSetup.deckIds}
          onClose={() => setQuizSetup(null)}
          onStart={(config) => {
            setQuizSetup(null);
            setQuiz({ config, n: 0 });
          }}
        />
      )}
      {quiz && (
        <QuizScreen
          key={quiz.n}
          config={quiz.config}
          only={quiz.only}
          onClose={() => setQuiz(null)}
          onRetry={(ids) => setQuiz({ config: { ...quiz.config, count: 0 }, only: ids, n: quiz.n + 1 })}
        />
      )}
      {open && <DeckSheet deck={open.deck} isNew={open.isNew} onClose={() => setOpen(null)} onImport={() => { const id = open.deck.id; setOpen(null); setImportFor({ deckId: id }); }} />}
      {importFor && <ImportSheet deckId={importFor.deckId} onClose={() => setImportFor(null)} />}
      {reviewing && <ReviewScreen decks={reviewing} onClose={() => setReviewing(null)} />}
    </>
  );
}
