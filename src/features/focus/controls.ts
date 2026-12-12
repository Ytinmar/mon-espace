// Boutons du minuteur partagés (page Concentration, écran de concentration, mini-minuteur),
// avec le lancement facultatif des raccourcis iOS « Ne pas déranger ».
import { focusPause, focusSkip, focusStart, focusStop, focusTakeBreak } from '../../data/actions';
import { deviceName } from '../../data/backup';
import type { FocusOptions, FocusSession, FocusTimer } from '../../data/types';
import { focusXp, formatMinutes } from '../../domain/focus';
import { unlockAudio } from '../../ui/sound';

/** Noms des deux raccourcis à créer dans l'app Raccourcis. */
export const DND_ON = 'Ne pas déranger ON';
export const DND_OFF = 'Ne pas déranger OFF';
const DND_ACTIVE_KEY = 'mon-espace-dnd-active';
/** Pendant ce délai, quitter l'app (pour l'app Raccourcis) ne fait pas faner la plante. */
export const AWAY_OK_KEY = 'mon-espace-focus-away-ok-until';
const AWAY_OK_MS = 60_000;

export const canUseShortcuts = () => deviceName() === 'iPhone' || deviceName() === 'iPad';

function runShortcut(name: string) {
  localStorage.setItem(AWAY_OK_KEY, String(Date.now() + AWAY_OK_MS));
  window.location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(name)}`;
}

/** À appeler au moment où une séance de concentration commence (geste de l'utilisateur). */
function dndOn(o: FocusOptions) {
  if (!o.dnd || !canUseShortcuts() || localStorage.getItem(DND_ACTIVE_KEY)) return;
  localStorage.setItem(DND_ACTIVE_KEY, '1');
  runShortcut(DND_ON);
}

/** À appeler quand la concentration s'arrête (pause, fin) : seulement si l'app l'avait activé. */
export function dndOff() {
  if (!localStorage.getItem(DND_ACTIVE_KEY)) return;
  localStorage.removeItem(DND_ACTIVE_KEY);
  if (canUseShortcuts()) runShortcut(DND_OFF);
}

export async function startOrPause(t: FocusTimer, o: FocusOptions) {
  unlockAudio();
  if (t.running) return focusPause();
  await focusStart();
  if (t.phase === 'work') dndOn(o);
}

export async function takeBreak(): Promise<FocusSession | undefined> {
  unlockAudio();
  const s = await focusTakeBreak();
  dndOff();
  return s;
}

export async function skipPhase(t: FocusTimer) {
  await focusSkip();
  if (t.phase === 'work') dndOff();
}

export async function stopAll(): Promise<FocusSession | undefined> {
  const s = await focusStop();
  dndOff();
  return s;
}

/** Message après « Arrêter » / « Terminer ». */
export function stopMessage(s: FocusSession | undefined, chrono: boolean): string {
  if (!s) return chrono ? 'Moins d’une minute : séance non comptée' : 'Minuteur arrêté';
  if (!s.completed) return chrono ? `${s.minutes} min comptées. À partir de 10 min, la séance rapporte de l’XP.` : `Séance arrêtée : ${s.minutes} min comptées`;
  return `Bravo ! ${formatMinutes(s.minutes)} de concentration, +${focusXp(s.minutes)} XP`;
}

/** Message après « Prendre ma pause ». */
export function takeBreakMessage(s: FocusSession | undefined): string {
  if (!s) return 'Place à la pause';
  const extra = s.minutes - s.plannedMin;
  return `Pause ! ${formatMinutes(s.minutes)} de concentration${extra > 0 ? ` (dont ${extra} min en plus)` : ''}${s.completed ? `, +${focusXp(s.minutes)} XP` : ''}`;
}
