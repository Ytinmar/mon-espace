import { Check, RotateCcw, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { requeueCards, saveQuiz } from '../../data/actions';
import { useCards, useDecks } from '../../data/hooks';
import { todayKey } from '../../domain/dates';
import { fmtNote } from '../../domain/grades';
import { buildQuiz, scoreOn20, type QuizQuestion } from '../../domain/quiz';
import { Bar, useToast } from '../../ui/components';
import type { QuizConfig } from './QuizSetup';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const LETTERS = ['A', 'B', 'C', 'D'];

/** Examen blanc plein écran. `only` : rejouer seulement ces fiches (les ratées). */
export function QuizScreen(props: { config: QuizConfig; only?: string[]; onClose: () => void; onRetry: (ids: string[]) => void }) {
  const cards = useCards();
  const decks = useDecks() ?? [];
  const toast = useToast();
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null);
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<(boolean | undefined)[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [typed, setTyped] = useState('');
  const [quit, setQuit] = useState(false);
  const [result, setResult] = useState<{ correct: number; total: number; seconds: number; missed: string[]; byDeck: { deckId: string; total: number; correct: number }[]; xp: boolean } | null>(null);
  const [requeued, setRequeued] = useState(false);
  const startAt = useRef(Date.now());
  const [now, setNow] = useState(Date.now());

  // questions tirées une seule fois, à l'ouverture
  useEffect(() => {
    if (!cards || questions) return;
    const ids = new Set(props.config.deckIds);
    const only = props.only ? new Set(props.only) : null;
    const chosen = cards.filter((c) => (only ? only.has(c.id) : ids.has(c.deckId)));
    const pool = cards.filter((c) => ids.has(c.deckId) || (only && only.has(c.id)));
    // complète les mauvais choix avec tous les paquets si besoin
    setQuestions(buildQuiz(chosen, only ? 0 : props.config.count, props.config.mode, pool.length >= 4 ? pool : cards));
    startAt.current = Date.now();
  }, [cards]);

  const limit = props.config.minutes * 60;
  const elapsed = Math.round((now - startAt.current) / 1000);
  const left = limit ? Math.max(0, limit - elapsed) : 0;

  useEffect(() => {
    if (result || !questions) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [result, questions]);

  const finish = async (final = answers) => {
    if (!questions || result) return;
    const seconds = Math.min(Math.round((Date.now() - startAt.current) / 1000), limit || Infinity);
    const byDeck = new Map<string, { deckId: string; total: number; correct: number }>();
    questions.forEach((q, k) => {
      const d = byDeck.get(q.card.deckId) ?? { deckId: q.card.deckId, total: 0, correct: 0 };
      d.total++;
      if (final[k]) d.correct++;
      byDeck.set(q.card.deckId, d);
    });
    const correct = final.filter(Boolean).length;
    const missed = questions.filter((_, k) => !final[k]).map((q) => q.card.id);
    const r = { correct, total: questions.length, seconds, missed, byDeck: [...byDeck.values()] };
    let xp = false;
    const answeredCount = final.filter((a) => a !== undefined).length;
    if (answeredCount) {
      const saved = await saveQuiz({ date: todayKey(), deckIds: [...new Set(questions.map((q) => q.card.deckId))], mode: props.config.mode, ...r }, answeredCount);
      xp = saved.xp;
    }
    setResult({ ...r, xp });
  };

  // fin du chrono
  useEffect(() => {
    if (limit && questions && !result && left <= 0) void finish();
  }, [left]);

  const q = questions?.[i];
  const answered = answers[i] !== undefined;
  const answer = (ok: boolean) => {
    if (answered) return;
    const next = [...answers];
    next[i] = ok;
    setAnswers(next);
    return next;
  };
  const choose = (opt: string) => {
    if (!q || answered) return;
    setPicked(opt);
    answer(opt === q.card.back);
  };
  const selfGrade = (ok: boolean) => {
    const next = answer(ok);
    if (next) goNext(next);
  };
  const goNext = (final = answers) => {
    if (!questions) return;
    setPicked(null);
    setShown(false);
    setTyped('');
    if (i + 1 >= questions.length) void finish(final);
    else setI(i + 1);
  };

  // clavier : 1-4 ou A-D pour choisir, Entrée pour continuer, Échap pour quitter
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return result ? props.onClose() : setQuit(true);
      if (!q || result || quit) return;
      if ((e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (q.options && !answered) {
        const k = ['1', '2', '3', '4'].indexOf(e.key) >= 0 ? Number(e.key) - 1 : LETTERS.indexOf(e.key.toUpperCase());
        if (k >= 0 && q.options[k]) choose(q.options[k]);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (q.options && answered) goNext();
        else if (!q.options && !shown) setShown(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const deckOf = (id: string) => decks.find((d) => d.id === id);
  const byId = useMemo(() => new Map((cards ?? []).map((c) => [c.id, c])), [cards]);

  return createPortal(
    <div className="review quiz" role="dialog" aria-modal="true" aria-label="Examen blanc">
      <div className="review-top">
        <span className="small muted">{result ? 'Examen blanc terminé' : questions ? `Question ${Math.min(i + 1, questions.length)} / ${questions.length}` : 'Examen blanc'}</span>
        <div className="row" style={{ gap: 6 }}>
          {!result && questions && (
            <span className={`quiz-timer ${limit && left <= 60 ? 'urgent' : ''}`} aria-label={limit ? 'Temps restant' : 'Temps écoulé'}>
              {mmss(limit ? left : elapsed)}
            </span>
          )}
          <button className="icon-btn" onClick={() => (result || !questions?.length || answers.every((a) => a === undefined) ? props.onClose() : setQuit(true))} aria-label="Fermer l'examen blanc">
            <X size={20} />
          </button>
        </div>
      </div>
      {!result && questions && questions.length > 0 && (
        <div className="quiz-progress">
          <Bar value={answers.filter((a) => a !== undefined).length / questions.length} />
        </div>
      )}

      {quit && !result && (
        <div className="quiz-quit card">
          <b>Arrêter l'examen blanc ?</b>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn small primary" onClick={() => { setQuit(false); void finish(); }}>Voir ma note</button>
            <button className="btn small danger" onClick={props.onClose}>Quitter sans enregistrer</button>
            <button className="btn small" onClick={() => setQuit(false)}>Continuer</button>
          </div>
          <span className="small muted">« Voir ma note » compte les questions restantes comme fausses.</span>
        </div>
      )}

      {result ? (
        <div className="review-body quiz-result">
          <div className="quiz-score">
            <b>{fmtNote(scoreOn20(result.correct, result.total), 1)}</b>
            <span className="muted">/20</span>
          </div>
          <p className="muted" style={{ textAlign: 'center' }}>
            {result.correct} bonne{result.correct > 1 ? 's' : ''} réponse{result.correct > 1 ? 's' : ''} sur {result.total} · {mmss(result.seconds)}
            {result.xp ? ' · +10 XP' : ''}
          </p>
          {result.byDeck.length > 1 && (
            <div className="card quiz-decks-result">
              <div className="section-title" style={{ marginTop: 0 }}>Par paquet</div>
              {result.byDeck.map((d) => {
                const deck = deckOf(d.deckId);
                return (
                  <div key={d.deckId} className="quiz-deck-row" title={`${deck?.name ?? 'Paquet'} : ${d.correct}/${d.total}`}>
                    <span className="grow">
                      <i className="deck-dot" style={{ background: deck?.color }} /> {deck?.name ?? 'Paquet supprimé'}
                    </span>
                    <span className="small">{fmtNote(scoreOn20(d.correct, d.total), 1)}/20</span>
                    <div className="quiz-deck-bar"><Bar value={d.correct / d.total} /></div>
                  </div>
                );
              })}
            </div>
          )}
          {result.missed.length > 0 ? (
            <div className="card">
              <div className="section-title" style={{ marginTop: 0 }}>
                Fiches ratées ({result.missed.length})
              </div>
              <div className="card-list">
                {result.missed.map((id) => {
                  const c = byId.get(id);
                  return c ? (
                    <div className="card-row" key={id}>
                      <div className="grow">
                        <b>{c.front}</b>
                        <span className="small muted">{c.back}</span>
                      </div>
                    </div>
                  ) : null;
                })}
              </div>
              <div className="row wrap" style={{ gap: 8, marginTop: 12 }}>
                <button
                  className="btn small primary"
                  disabled={requeued}
                  onClick={async () => {
                    const n = await requeueCards(result.missed);
                    setRequeued(true);
                    toast(`${n} fiche${n > 1 ? 's' : ''} à revoir aujourd’hui`);
                  }}
                >
                  {requeued ? <><Check size={14} /> Ajoutées aux révisions</> : 'Les revoir dans mes révisions'}
                </button>
                <button className="btn small" onClick={() => props.onRetry(result.missed)}>
                  <RotateCcw size={14} /> Refaire les ratées
                </button>
              </div>
            </div>
          ) : (
            <p style={{ textAlign: 'center' }}>Aucune erreur, bravo !</p>
          )}
          <button className="btn primary review-show" onClick={props.onClose}>Fermer</button>
        </div>
      ) : !questions ? null : questions.length === 0 ? (
        <div className="review-end">
          <h2>Aucune fiche</h2>
          <p className="muted">Ces paquets sont vides.</p>
          <button className="btn primary" onClick={props.onClose}>Fermer</button>
        </div>
      ) : q ? (
        <div className="review-body">
          <div className="flashcard quiz-question">
            <span className="fc-label">
              {deckOf(q.card.deckId)?.name ?? 'Question'}
            </span>
            <span className="fc-text">{q.card.front}</span>
          </div>
          {q.options ? (
            <>
              <div className="quiz-options">
                {q.options.map((opt, k) => {
                  const state = !answered ? '' : opt === q.card.back ? 'right' : opt === picked ? 'wrong' : 'dim';
                  return (
                    <button key={k} className={`quiz-option ${state}`} disabled={answered} onClick={() => choose(opt)}>
                      <span className="quiz-letter">{LETTERS[k]}</span>
                      <span className="grow">{opt}</span>
                      {state === 'right' && <Check size={18} aria-label="Bonne réponse" />}
                      {state === 'wrong' && <X size={18} aria-label="Ta réponse, fausse" />}
                    </button>
                  );
                })}
              </div>
              {answered && (
                <button className="btn primary review-show" onClick={() => goNext()} autoFocus>
                  {i + 1 >= questions.length ? 'Voir ma note' : 'Question suivante'}
                </button>
              )}
            </>
          ) : !shown ? (
            <>
              <textarea className="textarea" placeholder="Ta réponse (facultatif : tu peux aussi répondre dans ta tête)" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Ta réponse" />
              <button className="btn primary review-show" onClick={() => setShown(true)}>
                Voir la bonne réponse
              </button>
            </>
          ) : (
            <>
              <div className="flashcard quiz-question">
                {typed.trim() && (
                  <>
                    <span className="fc-label">Ta réponse</span>
                    <span className="fc-back quiz-typed">{typed}</span>
                    <hr />
                  </>
                )}
                <span className="fc-label">Bonne réponse</span>
                <span className="fc-text fc-back">{q.card.back}</span>
              </div>
              <div className="quiz-self">
                <button className="grade grade-again" onClick={() => selfGrade(false)}>
                  <b>J'avais faux</b>
                </button>
                <button className="grade grade-good" onClick={() => selfGrade(true)}>
                  <b>J'avais juste</b>
                </button>
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
