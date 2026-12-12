import { Check, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { finishCardSession, gradeCard } from '../../data/actions';
import { useCards, useToday } from '../../data/hooks';
import type { Card, CardGrade, Deck } from '../../data/types';
import { dueToday, GRADES, intervalLabel, nextInterval } from '../../domain/cards';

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
  const byId = useMemo(() => new Map((cards ?? []).map((c) => [c.id, c])), [cards]);

  useEffect(() => {
    if (!cards || queue) return;
    setQueue(
      props.decks.flatMap((d) => {
        const q = dueToday(d, cards, today);
        return [...q.review, ...q.fresh].map((c) => c.id);
      }),
    );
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
    setDone((n) => n + 1);
    setPerDeck((p) => ({ ...p, [current.deckId]: (p[current.deckId] ?? 0) + 1 }));
    const rest = queue.slice(1);
    setQueue(next && next.interval === 0 ? [...rest, current.id] : rest);
  };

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
              <i className="deck-dot" style={{ background: deck.color }} /> {deck.name} · {queue!.length} restante{queue!.length > 1 ? 's' : ''}
            </>
          ) : (
            'Fiches'
          )}
        </span>
        <button className="icon-btn" onClick={props.onClose} aria-label="Fermer la révision">
          <X size={20} />
        </button>
      </div>

      {queue === null ? null : finished || !current ? (
        <div className="review-end">
          <div className="review-done-icon">
            <Check size={30} />
          </div>
          <h2>{done ? 'Bravo, séance terminée !' : 'Rien à réviser pour le moment'}</h2>
          <p className="muted">
            {done
              ? `${done} réponse${done > 1 ? 's' : ''} donnée${done > 1 ? 's' : ''}${xp ? ` · +${xp} XP` : ''}. Les fiches reviendront au bon moment.`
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
          {current.reps === 0 && <p className="small faint" style={{ textAlign: 'center' }}>Nouvelle fiche</p>}
        </div>
      )}
    </div>,
    document.body,
  );
}
