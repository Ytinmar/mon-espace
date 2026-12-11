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

// ---------- Ambiance sonore (bruits générés, aucun fichier) ----------

export type Ambient = 'rain' | 'waves' | 'brown';
let amb: { kind: Ambient; nodes: AudioNode[]; src: AudioBufferSourceNode; gain: GainNode; lfo?: OscillatorNode } | null = null;
const buffers = new Map<string, AudioBuffer>();

/** 10 s de bruit (blanc ou « brun », plus grave), joué en boucle. */
function noise(a: AudioContext, kind: 'white' | 'brown'): AudioBuffer {
  const key = `${kind}-${a.sampleRate}`;
  const cached = buffers.get(key);
  if (cached) return cached;
  const len = a.sampleRate * 10;
  const buf = a.createBuffer(2, len, a.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w;
      else {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      }
    }
    // bruit brun : la fin rejoint le début, la boucle ne « claque » pas
    if (kind === 'brown') {
      const gap = d[len - 1] - d[0];
      for (let i = 0; i < len; i++) d[i] -= (gap * i) / (len - 1);
    }
  }
  buffers.set(key, buf);
  return buf;
}

export function startAmbient(kind: Ambient, volume: number): void {
  const a = audio();
  if (!a) return;
  if (a.state === 'suspended') void a.resume();
  if (amb?.kind === kind) return setAmbientVolume(volume);
  stopAmbient();
  const src = a.createBufferSource();
  src.buffer = noise(a, kind === 'rain' ? 'white' : 'brown');
  src.loop = true;
  const gain = a.createGain();
  gain.gain.value = 0;
  const nodes: AudioNode[] = [];
  let lfo: OscillatorNode | undefined;
  if (kind === 'rain') {
    // pluie : bruit blanc adouci (sans les aigus ni les graves)
    const hp = a.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 400;
    const lp = a.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 5000;
    src.connect(hp).connect(lp).connect(gain);
    nodes.push(hp, lp);
  } else if (kind === 'waves') {
    // vagues : bruit grave dont le volume monte et descend lentement
    const lp = a.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const swell = a.createGain();
    swell.gain.value = 0.55;
    lfo = a.createOscillator();
    lfo.frequency.value = 0.09;
    const depth = a.createGain();
    depth.gain.value = 0.45;
    lfo.connect(depth).connect(swell.gain);
    lfo.start();
    src.connect(lp).connect(swell).connect(gain);
    nodes.push(lp, swell, depth);
  } else {
    src.connect(gain);
  }
  gain.connect(a.destination);
  src.start();
  amb = { kind, nodes, src, gain, lfo };
  setAmbientVolume(volume);
}

export function setAmbientVolume(volume: number): void {
  const a = audio();
  if (!a || !amb) return;
  const v = Math.max(0, Math.min(1, volume)) * (amb.kind === 'rain' ? 0.18 : 0.5);
  amb.gain.gain.setTargetAtTime(v, a.currentTime, 0.4);
}

export function stopAmbient(): void {
  const a = audio();
  if (!a || !amb) return;
  const cur = amb;
  amb = null;
  cur.gain.gain.setTargetAtTime(0, a.currentTime, 0.25);
  setTimeout(() => {
    try {
      cur.src.stop();
      cur.lfo?.stop();
    } catch {
      /* déjà arrêté */
    }
    cur.gain.disconnect();
  }, 1200);
}

export const ambientPlaying = () => amb?.kind ?? null;
