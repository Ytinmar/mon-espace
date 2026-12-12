import { Check, Timer, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { deleteCard, finishCardSession, gradeCard, restoreCard } from '../../data/actions';
import { useCards, useSettings, useToday } from '../../data/hooks';
import type { Card, CardGrade, Deck } from '../../data/types';
import { dueToday, GRADES, intervalLabel, nextInterval } from '../../domain/cards';
import { ConfirmButton } from '../../ui/components';
import { focusActive, FocusMini } from '../focus/FocusEngine';

const TIMER_KEY = 'mon-espace-review-timer';

/** Séance de révision plein écran : question, puis réponse et « À revoir / Difficile / Bien / Facile ». */
export function ReviewScreen(props: { decks: Deck[]; onClose: () => void }) {
  const today = useToday();
  const cards = useCards();
  // file figée à l'ouverture (les fiches « à revoir » reviennent à la fin)
  const [queue, setQueue] = useState<string[] | null>(null);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(0);
  const [perDeck, setPerDeck] = useState<Record<string, number>>({});
  const [xp, setXp] = useState(0);
  // avancement : fiches de la séance, fiches retirées de la file (sues pour aujourd'hui), fiches marquées « à revoir »
  const [total, setTotal] = useState(0);
  const [again, setAgain] = useState<Set<string>>(new Set());
  const [deleted, setDeleted] = useState<Card | null>(null);
  const [deletedCount, setDeletedCount] = useState(0);
  const focusTimer = useSettings().focusTimer;
  const [showTimer, setShowTimer] = useState(() => localStorage.getItem(TIMER_KEY) !== '0');
  const toggleTimer = () => {
    localStorage.setItem(TIMER_KEY, showTimer ? '0' : '1');
    setShowTimer(!showTimer);
  };
  const byId = useMemo(() => new Map((cards ?? []).map((c) => [c.id, c])), [cards]);

  useEffect(() => {
    if (!cards || queue) return;
    const ids = props.decks.flatMap((d) => {
      const q = dueToday(d, cards, today);
      return [...q.review, ...q.fresh].map((c) => c.id);
    });
    setQueue(ids);
    setTotal(ids.length);
  }, [cards, queue, props.decks, today]);

  const current: Card | undefined = queue?.length ? byId.get(queue[0]) : undefined;
  const finished = queue !== null && queue.length === 0;
  const deck = current ? props.decks.find((d) => d.id === current.deckId) : undefined;

  // fin de séance : XP par paquet (une fois par jour)
  useEffect(() => {
    if (!finished) return;
    void (async () => {
      let n = 0;
      for (const d of props.decks) if (await finishCardSession(d.id, perDeck[d.id] ?? 0, d.name)) n += 10;
      setXp(n);
    })();
  }, [finished]);

  const grade = async (g: CardGrade) => {
    if (!current || !queue) return;
    const next = await gradeCard(current.id, g);
    setShown(false);
    setDeleted(null);
    setDone((n) => n + 1);
    setPerDeck((p) => ({ ...p, [current.deckId]: (p[current.deckId] ?? 0) + 1 }));
    const rest = queue.slice(1);
    const repeat = !!next && next.interval === 0;
    if (repeat) setAgain((a) => new Set(a).add(current.id));
    else if (again.has(current.id)) setAgain((a) => { const b = new Set(a); b.delete(current.id); return b; });
    setQueue(repeat ? [...rest, current.id] : rest);
  };

  // fiche inutile : supprimée tout de suite, avec « Annuler » jusqu'à la réponse suivante
  const remove = async () => {
    if (!current || !queue) return;
    await deleteCard(current.id);
    setDeleted(current);
    setDeletedCount((n) => n + 1);
    setShown(false);
    setQueue(queue.filter((id) => id !== current.id));
    setTotal((n) => n - 1);
    setAgain((a) => { const b = new Set(a); b.delete(current.id); return b; });
  };
  const undo = async () => {
    if (!deleted || !queue) return;
    await restoreCard(deleted);
    setQueue([deleted.id, ...queue]);
    setTotal((n) => n + 1);
    setDeletedCount((n) => n - 1);
    setDeleted(null);
  };

  const remaining = queue ? new Set(queue).size : 0;
  const learned = total - remaining;
  const toReview = queue ? queue.filter((id) => again.has(id)).length : 0;
  const timerOn = focusActive(focusTimer);

  // clavier (iPad avec clavier) : espace = réponse, 1 à 4 = note
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return props.onClose();
      if (!current) return;
      if (!shown && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        setShown(true);
      } else if (shown && ['1', '2', '3', '4'].includes(e.key)) void grade(GRADES[Number(e.key) - 1].grade);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return createPortal(
    <div className="review" role="dialog" aria-modal="true" aria-label="Révision des fiches">
      <div className="review-top">
        <span className="small muted">
          {current && deck ? (
            <>
              <i className="deck-dot" style={{ background: deck.color }} /> {deck.name}
            </>
          ) : (
            'Fiches'
          )}
        </span>
        <div className="row" style={{ gap: 4 }}>
          {timerOn && showTimer && <FocusMini />}
          {timerOn && (
            <button className={`icon-btn ${showTimer ? 'filled' : ''}`} onClick={toggleTimer} aria-pressed={showTimer} aria-label={showTimer ? 'Masquer le minuteur Focus' : 'Afficher le minuteur Focus'} title={showTimer ? 'Masquer le minuteur Focus' : 'Afficher le minuteur Focus'}>
              <Timer size={19} />
            </button>
          )}
          <button className="icon-btn" onClick={props.onClose} aria-label="Fermer la révision">
            <X size={20} />
          </button>
        </div>
      </div>
      {total > 0 && (
        <div className="review-progress" title={`${learned} fiche${learned > 1 ? 's' : ''} apprise${learned > 1 ? 's' : ''} sur ${total}${toReview ? `, ${toReview} à revoir` : ''}`}>
          <div className="rp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={learned} aria-label="Avancement de la séance">
            {learned > 0 && <i className="rp-done" style={{ width: `${(learned / total) * 100}%` }} />}
            {toReview > 0 && <i className="rp-again" style={{ width: `${(toReview / total) * 100}%` }} />}
          </div>
          <span className="small">
            <b>{learned}</b>/{total} fiche{total > 1 ? 's' : ''}
            {toReview > 0 && <span className="muted"> · {toReview} à revoir</span>}
          </span>
        </div>
      )}

      {queue === null ? null : finished || !current ? (
        <div className="review-end">
          <div className="review-done-icon">
            <Check size={30} />
          </div>
          <h2>{done ? 'Bravo, séance terminée !' : 'Rien à réviser pour le moment'}</h2>
          {deleted && (
            <button className="btn small" onClick={() => void undo()}>
              <Undo2 size={14} /> Annuler la suppression
            </button>
          )}
          <p className="muted">
            {done
              ? `${done} réponse${done > 1 ? 's' : ''} donnée${done > 1 ? 's' : ''}${deletedCount ? `, ${deletedCount} fiche${deletedCount > 1 ? 's' : ''} supprimée${deletedCount > 1 ? 's' : ''}` : ''}${xp ? ` · +${xp} XP` : ''}. Les fiches reviendront au bon moment.`
              : 'Toutes les fiches prévues aujourd’hui sont faites. Reviens demain !'}
          </p>
          <button className="btn primary" onClick={props.onClose}>Fermer</button>
        </div>
      ) : (
        <div className="review-body">
          <button className="flashcard link-reset" onClick={() => setShown(true)} disabled={shown} aria-label={shown ? undefined : 'Afficher la réponse'}>
            <span className="fc-label">Question</span>
            <span className="fc-text">{current.front}</span>
            {shown && (
              <>
                <hr />
                <span className="fc-label">Réponse</span>
                <span className="fc-text fc-back">{current.back}</span>
              </>
            )}
          </button>
          {!shown ? (
            <button className="btn primary review-show" onClick={() => setShown(true)}>
              Afficher la réponse
            </button>
          ) : (
            <div className="review-grades">
              {GRADES.map(({ grade: g, label }) => (
                <button key={g} className={`grade grade-${g}`} onClick={() => void grade(g)}>
                  <b>{label}</b>
                  <span>{intervalLabel(nextInterval(current, g).interval)}</span>
                </button>
              ))}
            </div>
          )}
          <div className="review-foot">
            {deleted ? (
              <span className="small muted">
                Fiche supprimée.{' '}
                <button className="btn small ghost" onClick={() => void undo()}>
                  <Undo2 size={14} /> Annuler
                </button>
              </span>
            ) : (
              <span className="small faint">{current.reps === 0 ? 'Nouvelle fiche' : ''}</span>
            )}
            <ConfirmButton
              key={current.id}
              className="btn small danger review-delete"
              label="Supprimer la fiche"
              confirmLabel="Supprimer définitivement ?"
              onConfirm={() => void remove()}
            />
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
