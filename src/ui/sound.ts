// Petit carillon synthétisé (aucun fichier son à télécharger).
// Sur iPad/iPhone, le son doit d'abord être « débloqué » par un geste : on appelle unlockAudio() au toucher de « Démarrer ».

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!C) return null;
  ctx = new C();
  return ctx;
}

export function unlockAudio(): void {
  const a = audio();
  if (!a) return;
  if (a.state === 'suspended') void a.resume();
  // son silencieux : finit de débloquer l'audio sur iOS
  const o = a.createOscillator();
  const g = a.createGain();
  g.gain.value = 0;
  o.connect(g).connect(a.destination);
  o.start();
  o.stop(a.currentTime + 0.01);
}

/** Trois notes douces (montantes pour une fin de pause, descendantes pour une fin de séance). */
export function chime(kind: 'work-done' | 'break-done'): void {
  const a = audio();
  if (!a) return;
  if (a.state === 'suspended') void a.resume();
  const notes = kind === 'work-done' ? [880, 698.5, 523.3] : [523.3, 659.3, 784];
  notes.forEach((f, i) => {
    const t = a.currentTime + i * 0.22;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.25, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + 1);
  });
}

/** Notification système, seulement si autorisée (utile quand l'app est ouverte mais pas au premier plan). */
export async function notify(title: string, body: string): Promise<void> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, icon: './icons/icon-192.png', tag: 'focus' });
    else new Notification(title, { body, icon: './icons/icon-192.png', tag: 'focus' });
  } catch {
    /* notifications indisponibles : le son et l'écran suffisent */
  }
}
