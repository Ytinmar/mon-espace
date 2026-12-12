import { Coffee, Pause, Play, Timer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { focusCompleteIfDue, focusReturned } from '../../data/actions';
import { useSettings } from '../../data/hooks';
import { dueAt, elapsedMs, extendable, extraMs, formatClock, formatElapsed, isChrono, PHASE_LABELS, remainingMs } from '../../domain/focus';
import { useToast } from '../../ui/components';
import { chime, notify, setAmbientVolume, startAmbient, stopAmbient } from '../../ui/sound';
import { AWAY_OK_KEY, startOrPause } from './controls';

const LEFT_KEY = 'mon-espace-focus-left-at';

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
  const live = useRef({ t, opts });
  live.current = { t, opts };

  // mode « rester concentré » : on note l'heure à laquelle l'app passe en arrière-plan
  // (stockage immédiat et synchrone, qui survit même si l'app est fermée ensuite)
  useEffect(() => {
    const onVis = () => {
      const { t: cur, opts: o } = live.current;
      if (document.visibilityState === 'hidden' && o.strict && cur?.running && cur.phase === 'work') {
        // passage par l'app Raccourcis (« Ne pas déranger ») : le départ ne compte qu'après ce délai
        const okUntil = Number(localStorage.getItem(AWAY_OK_KEY)) || 0;
        localStorage.setItem(LEFT_KEY, String(Math.max(Date.now(), okUntil)));
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // fin de phase
  useEffect(() => {
    let id: number | undefined;
    const check = async () => {
      // en « rester concentré », app quittée : rien n'est décidé avant le retour
      if (document.visibilityState === 'hidden' && localStorage.getItem(LEFT_KEY)) return;
      const left = Number(localStorage.getItem(LEFT_KEY));
      if (left) {
        localStorage.removeItem(LEFT_KEY);
        const s = await focusReturned(left);
        if (s === 'withered') toast('Ta plante a fané : tu as quitté l’app pendant la séance.');
        else if (s === 'ended') toast('Séance enregistrée jusqu’à ton départ de l’app (temps en plus compris).');
        else if (s === 'safe' && Date.now() - left > 2000) toast('Juste à temps : ta plante pousse toujours.');
      }
      const r = await focusCompleteIfDue();
      if (!r) return;
      const msg = isChrono(r.next)
        ? 'Chronomètre arrêté automatiquement au bout de 4 h.'
        : r.overtime
          ? 'Séance arrêtée automatiquement : 3 h de plus que prévu.'
          : r.finished === 'work'
          ? `Séance terminée ! ${r.next.phase === 'long' ? 'Place à une pause longue.' : 'Place à une pause.'}`
          : 'Pause terminée. On s’y remet ?';
      toast(msg);
      if (opts.sound && document.visibilityState === 'visible') chime(r.finished === 'work' ? 'work-done' : 'break-done');
      if (opts.notify && document.visibilityState === 'hidden') void notify(r.finished === 'work' ? 'Séance terminée' : 'Pause terminée', msg);
    };
    const due = t ? dueAt(t) : undefined;
    if (due) id = window.setTimeout(check, Math.min(2 ** 31 - 1, Math.max(0, due - Date.now()) + 60));
    const onVis = () => document.visibilityState === 'visible' && void check();
    document.addEventListener('visibilitychange', onVis);
    void check(); // au lancement : une phase a pu se terminer pendant que l'app était fermée
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [t?.running, t?.endAt, t?.overtime, opts.sound, opts.notify]);

  // temps en plus : signal discret quand le temps prévu est atteint (le minuteur continue)
  const overtimeTarget = t && extendable(t) && t.running && t.endAt && t.endAt > Date.now() ? t.endAt : undefined;
  useEffect(() => {
    if (!overtimeTarget) return;
    const id = window.setTimeout(() => {
      const o = live.current.opts;
      if (o.sound && document.visibilityState === 'visible') chime('work-done');
      if (o.notify && document.visibilityState === 'hidden') void notify('Temps prévu atteint', 'Le minuteur continue : lance ta pause quand tu veux.');
    }, overtimeTarget - Date.now());
    return () => window.clearTimeout(id);
  }, [overtimeTarget]);

  // ambiance sonore pendant la concentration
  const ambientOn = !!t?.running && t.phase === 'work' && opts.ambient !== 'none';
  useEffect(() => {
    if (!ambientOn) return stopAmbient();
    startAmbient(opts.ambient as 'rain' | 'waves' | 'brown', opts.ambientVolume);
    // au retour dans l'app, le son peut avoir été suspendu par le système
    const onVis = () => document.visibilityState === 'visible' && startAmbient(opts.ambient as 'rain' | 'waves' | 'brown', live.current.opts.ambientVolume);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [ambientOn, opts.ambient]);
  useEffect(() => setAmbientVolume(opts.ambientVolume), [opts.ambientVolume]);
  useEffect(() => () => stopAmbient(), []);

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
  const extra = t ? extraMs(t, now) : 0;
  // visible dès qu'une série est commencée (y compris entre une séance et sa pause), jusqu'à l'arrêt
  if (!t || (!t.running && !t.phaseStartedAt && t.phase === 'work' && t.cycle === 0)) return null;
  const Icon = t.phase === 'work' ? Timer : Coffee;
  return (
    <div className={`focus-pill ${t.phase}`} role="status">
      <button className="fp-main" onClick={props.onOpen} aria-label="Ouvrir le mode concentration">
        <Icon size={16} />
        <span className="fp-time">{isChrono(t) ? formatElapsed(elapsedMs(t, now)) : extra > 0 ? `+${formatElapsed(extra)}` : formatClock(remainingMs(t, now))}</span>
        <span className="fp-label">{isChrono(t) ? 'Chronomètre' : PHASE_LABELS[t.phase]}</span>
      </button>
      <button
        className="fp-btn"
        aria-label={t.running ? 'Pause' : t.phaseStartedAt ? 'Reprendre' : 'Démarrer'}
        onClick={() => void startOrPause(t, settings.focusOptions)}
      >
        {t.running ? <Pause size={16} /> : <Play size={16} />}
      </button>
    </div>
  );
}

/** Le minuteur Focus en cours est-il à afficher (série commencée) ? */
export const focusActive = (t: ReturnType<typeof useSettings>['focusTimer']) =>
  !!t && (t.running || !!t.phaseStartedAt || t.phase !== 'work' || t.cycle > 0);

/** Minuteur Focus compact, pour les écrans plein écran (révision des fiches). */
export function FocusMini() {
  const settings = useSettings();
  const t = settings.focusTimer;
  const now = useTicker(!!t?.running);
  if (!t || !focusActive(t)) return null;
  const extra = extraMs(t, now);
  const Icon = t.phase === 'work' ? Timer : Coffee;
  const label = isChrono(t) ? 'Chronomètre' : PHASE_LABELS[t.phase];
  const time = isChrono(t) ? formatElapsed(elapsedMs(t, now)) : extra > 0 ? `+${formatElapsed(extra)}` : formatClock(remainingMs(t, now));
  return (
    <span className={`focus-mini ${t.phase} ${t.running ? '' : 'paused'}`} role="timer" aria-label={`${label} : ${time}`}>
      <Icon size={15} aria-hidden />
      <b>{time}</b>
      <button className="fm-btn" aria-label={t.running ? 'Mettre le Focus en pause' : 'Reprendre le Focus'} onClick={() => void startOrPause(t, settings.focusOptions)}>
        {t.running ? <Pause size={14} /> : <Play size={14} />}
      </button>
    </span>
  );
}
