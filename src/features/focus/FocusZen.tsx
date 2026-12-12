import { BellOff, Check, Coffee, Layers, Minimize2, Pause, Play, SkipForward, Square } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useCards, useDecks, useSettings, useTasks, useToday } from '../../data/hooks';
import type { Deck } from '../../data/types';
import { deckStats } from '../../domain/cards';
import { ReviewScreen } from '../exams/ReviewScreen';
import { elapsedMs, extendable, extraMs, formatClock, formatElapsed, growth, isChrono, remainingMs, targetReached, CHRONO_GROW_MS } from '../../domain/focus';
import { quoteFor, stageOf } from '../../domain/plants';
import { Ring, setToastQuiet, useToast } from '../../ui/components';
import { skipPhase, startOrPause, stopAll, stopMessage, takeBreak, takeBreakMessage } from './controls';
import { useTicker } from './FocusEngine';
import { Plant } from './Plant';

const MIN_KEY = 'mon-espace-zen-reduced';
const hhmm = (ts: number) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/**
 * Écran de concentration : pendant une séance, l'app n'affiche plus que le minuteur,
 * et aucun message de l'app n'apparaît avant la fin (ils sont gardés pour après).
 */
export function FocusZen() {
  const settings = useSettings();
  const tasks = useTasks();
  const toast = useToast();
  const t = settings.focusTimer;
  const o = settings.focusOptions;
  const [reduced, setReduced] = useState(() => localStorage.getItem(MIN_KEY));
  // fiches révisées depuis l'écran de concentration : l'écran revient à la fermeture
  const [reviewing, setReviewing] = useState<Deck[] | null>(null);
  const decks = useDecks();
  const cards = useCards();
  const today = useToday();
  const due = useMemo(() => (decks ?? []).map((d) => ({ d, n: deckStats(d, cards ?? [], today).dueNow })).filter((x) => x.n > 0), [decks, cards, today]);
  const dueCount = due.reduce((n, x) => n + x.n, 0);
  const now = useTicker(!!t?.running);
  const visible = !reviewing && !!t && t.phase === 'work' && (t.running || !!t.phaseStartedAt) && o.immersive !== false && reduced !== String(t.phaseStartedAt);

  useEffect(() => {
    const open = () => setReduced(null);
    window.addEventListener('zen-open', open);
    return () => window.removeEventListener('zen-open', open);
  }, []);

  useEffect(() => {
    setToastQuiet(visible || !!reviewing);
    return () => setToastQuiet(false);
  }, [visible, reviewing]);

  if (reviewing) return <ReviewScreen decks={reviewing} onClose={() => setReviewing(null)} />;
  if (!visible || !t) return null;
  const chrono = isChrono(t);
  const elapsed = elapsedMs(t, now);
  const extra = extraMs(t, now);
  const reached = targetReached(t, now);
  const progress = chrono ? Math.min(1, elapsed / CHRONO_GROW_MS) : Math.min(1, elapsed / t.durationMs);
  const species = t.plant ?? settings.focusPlant ?? 'oak';
  const task = t.taskId ? tasks?.find((x) => x.id === t.taskId) : undefined;
  const plannedMin = Math.round(t.durationMs / 60_000);

  const sub = chrono
    ? t.running
      ? `Depuis ${hhmm(t.phaseStartedAt!)}`
      : 'En pause'
    : extra > 0
      ? `${plannedMin} min prévues : tout le temps en plus est compté`
      : !t.running
        ? 'En pause'
        : extendable(t)
          ? `${plannedMin} min prévues, à ${hhmm(t.endAt!)} · la pause, c'est toi qui la lances`
          : `Fin à ${hhmm(t.endAt!)}`;

  const reduce = () => {
    localStorage.setItem(MIN_KEY, String(t.phaseStartedAt));
    setReduced(String(t.phaseStartedAt));
  };
  const playPause = () => void startOrPause(t, o);

  return (
    <div className="zen" role="dialog" aria-modal="true" aria-label="Écran de concentration">
      <button className="zen-reduce icon-btn" onClick={reduce} aria-label="Quitter l'écran de concentration (la séance continue)" title="Réduire">
        <Minimize2 size={20} />
      </button>
      <div className="zen-center">
        {task && <div className="zen-task">{task.title}</div>}
        <Ring value={progress} size={300} stroke={12} color="var(--accent)">
          <div className="fr-inner">
            {o.plant && <Plant species={species} stage={stageOf(growth(t, now))} size={104} />}
            <span className="zen-time" aria-live="off">
              {chrono ? formatElapsed(elapsed) : extra > 0 ? `+${formatElapsed(extra)}` : formatClock(remainingMs(t, now))}
            </span>
            {!chrono && extra > 0 && <span className="zen-total">{formatElapsed(elapsed)} au total</span>}
          </div>
        </Ring>
        <p className="zen-sub">{sub}</p>

        <div className="focus-controls zen-controls">
          {chrono ? (
            <>
              <button className="icon-btn filled big" onClick={playPause} aria-label={t.running ? 'Pause' : 'Reprendre'}>
                {t.running ? <Pause size={20} /> : <Play size={20} />}
              </button>
              <button className="btn primary focus-go" onClick={async () => toast(stopMessage(await stopAll(), true))}>
                <Check size={22} /> Terminer
              </button>
            </>
          ) : (
            <>
              <button className="icon-btn filled big" aria-label="Arrêter" onClick={async () => toast(stopMessage(await stopAll(), false))}>
                <Square size={20} />
              </button>
              {reached ? (
                <>
                  <button className="btn primary focus-go" onClick={async () => toast(takeBreakMessage(await takeBreak()))}>
                    <Coffee size={22} /> Prendre ma pause
                  </button>
                  <button className="icon-btn filled big" onClick={playPause} aria-label={t.running ? 'Pause' : 'Reprendre'}>
                    {t.running ? <Pause size={20} /> : <Play size={20} />}
                  </button>
                </>
              ) : (
                <>
                  <button className="btn primary focus-go" onClick={playPause}>
                    {t.running ? <Pause size={22} /> : <Play size={22} />} {t.running ? 'Pause' : 'Reprendre'}
                  </button>
                  <button className="icon-btn filled big" aria-label="Passer à la pause" onClick={() => void skipPhase(t)}>
                    <SkipForward size={20} />
                  </button>
                </>
              )}
            </>
          )}
        </div>
        {dueCount > 0 && (
          <button className="btn zen-cards" onClick={() => setReviewing(due.map((x) => x.d))}>
            <Layers size={18} /> Réviser mes fiches ({dueCount})
          </button>
        )}
        {t.running && t.phaseStartedAt && <p className="focus-quote">« {quoteFor(t.phaseStartedAt)} »</p>}
      </div>
      <p className="zen-foot">
        <BellOff size={14} /> Les messages de l'app attendent la fin de la séance.
        {o.strict && ' Quitter l’app plus de 10 s fait faner la plante.'}
      </p>
    </div>
  );
}
