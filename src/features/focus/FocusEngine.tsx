import { Coffee, Pause, Play, Timer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { focusCompleteIfDue, focusPause, focusStart } from '../../data/actions';
import { useSettings } from '../../data/hooks';
import { formatClock, PHASE_LABELS, remainingMs } from '../../domain/focus';
import { useToast } from '../../ui/components';
import { chime, notify, unlockAudio } from '../../ui/sound';

/** Heure actuelle rafraîchie souvent, seulement quand c'est utile (minuteur en marche). */
export function useTicker(active: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

/**
 * Toujours présent dans l'app : termine la phase à l'heure prévue (quelle que soit la page),
 * joue le son, garde l'écran allumé si demandé.
 */
export function FocusEngine() {
  const settings = useSettings();
  const t = settings.focusTimer;
  const toast = useToast();
  const opts = settings.focusOptions;

  // fin de phase
  useEffect(() => {
    let id: number | undefined;
    const check = async () => {
      const r = await focusCompleteIfDue();
      if (!r) return;
      const msg =
        r.finished === 'work'
          ? `Séance terminée ! ${r.next.phase === 'long' ? 'Place à une pause longue.' : 'Place à une pause.'}`
          : 'Pause terminée. On s’y remet ?';
      toast(msg);
      if (opts.sound && document.visibilityState === 'visible') chime(r.finished === 'work' ? 'work-done' : 'break-done');
      if (opts.notify && document.visibilityState === 'hidden') void notify(r.finished === 'work' ? 'Séance terminée' : 'Pause terminée', msg);
    };
    if (t?.running && t.endAt) id = window.setTimeout(check, Math.max(0, t.endAt - Date.now()) + 60);
    const onVis = () => document.visibilityState === 'visible' && void check();
    document.addEventListener('visibilitychange', onVis);
    void check(); // au lancement : une phase a pu se terminer pendant que l'app était fermée
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [t?.running, t?.endAt, opts.sound, opts.notify]);

  // écran allumé pendant le minuteur
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    if (!wl || !opts.keepAwake || !t?.running) return;
    let lock: { release: () => Promise<void> } | null = null;
    let cancelled = false;
    const acquire = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const l = await wl.request('screen');
        if (cancelled) void l.release();
        else lock = l;
      } catch {
        /* refusé (batterie faible…) : sans conséquence */
      }
    };
    void acquire();
    const onVis = () => document.visibilityState === 'visible' && void acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release();
    };
  }, [t?.running, opts.keepAwake]);

  return null;
}

/** Mini-minuteur flottant, visible sur les autres pages quand une phase est commencée. */
export function FocusPill(props: { onOpen: () => void }) {
  const settings = useSettings();
  const t = settings.focusTimer;
  const now = useTicker(!!t?.running);
  // visible dès qu'une série est commencée (y compris entre une séance et sa pause), jusqu'à l'arrêt
  if (!t || (!t.running && !t.phaseStartedAt && t.phase === 'work' && t.cycle === 0)) return null;
  const Icon = t.phase === 'work' ? Timer : Coffee;
  return (
    <div className={`focus-pill ${t.phase}`} role="status">
      <button className="fp-main" onClick={props.onOpen} aria-label="Ouvrir le mode concentration">
        <Icon size={16} />
        <span className="fp-time">{formatClock(remainingMs(t, now))}</span>
        <span className="fp-label">{PHASE_LABELS[t.phase]}</span>
      </button>
      <button
        className="fp-btn"
        aria-label={t.running ? 'Pause' : t.phaseStartedAt ? 'Reprendre' : 'Démarrer'}
        onClick={() => {
          unlockAudio();
          void (t.running ? focusPause() : focusStart());
        }}
      >
        {t.running ? <Pause size={16} /> : <Play size={16} />}
      </button>
    </div>
  );
}
