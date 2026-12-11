import type { FocusSession } from '../data/types';

/** Espèces de plantes : de nouvelles se débloquent avec le temps total de concentration. */
export const PLANTS = [
  { id: 'oak', name: 'Chêne', unlockMin: 0 },
  { id: 'fir', name: 'Sapin', unlockMin: 2 * 60 },
  { id: 'cactus', name: 'Cactus', unlockMin: 5 * 60 },
  { id: 'sunflower', name: 'Tournesol', unlockMin: 10 * 60 },
  { id: 'cherry', name: 'Cerisier', unlockMin: 20 * 60 },
  { id: 'maple', name: 'Érable', unlockMin: 40 * 60 },
] as const;

export type PlantId = (typeof PLANTS)[number]['id'];

export const plantName = (id?: string) => PLANTS.find((p) => p.id === id)?.name ?? 'Chêne';

/** Minutes qui comptent pour débloquer les espèces (les plantes fanées ne comptent pas). */
export function grownMinutes(sessions: FocusSession[]): number {
  return sessions.filter((s) => !s.withered).reduce((n, s) => n + s.minutes, 0);
}

export function isUnlocked(id: string, minutes: number): boolean {
  const p = PLANTS.find((x) => x.id === id);
  return !!p && minutes >= p.unlockMin;
}

/** Prochaine espèce à débloquer et minutes restantes. */
export function nextUnlock(minutes: number): { name: string; left: number } | null {
  const p = PLANTS.find((x) => minutes < x.unlockMin);
  return p ? { name: p.name, left: p.unlockMin - minutes } : null;
}

/** Stade de croissance (0 graine, 1 pousse, 2 jeune, 3 presque, 4 adulte) à partir d'une progression 0..1. */
export function stageOf(progress: number): 0 | 1 | 2 | 3 | 4 {
  if (progress >= 1) return 4;
  if (progress >= 0.7) return 3;
  if (progress >= 0.35) return 2;
  if (progress >= 0.05) return 1;
  return 0;
}

/** Plante obtenue par une séance terminée (une plante fanée garde la taille qu'elle avait atteinte). */
export function sessionStage(s: FocusSession): 0 | 1 | 2 | 3 | 4 {
  if (s.completed && !s.withered && s.mode !== 'chrono') return 4;
  // chronomètre : la taille suit le temps passé (adulte à 25 min)
  const reached = stageOf(s.minutes / (s.mode === 'chrono' ? 25 : Math.max(1, s.plannedMin)));
  return s.withered ? (Math.max(1, reached) as 1 | 2 | 3 | 4) : reached;
}

/** Phrases affichées pendant la concentration (une par séance). */
export const QUOTES = [
  'Une chose à la fois.',
  'Le téléphone peut attendre, toi tu avances.',
  'Chaque minute compte, même les petites.',
  'Commencer, c’est déjà la moitié du travail.',
  'Tu n’as pas besoin d’être parfait, juste présent.',
  'Respire. Reviens à ta tâche.',
  'Petit à petit, ta plante grandit. Toi aussi.',
  'Le plus dur est fait : tu as commencé.',
  'Concentre-toi sur la prochaine étape, pas sur toute la montagne.',
  'Ce que tu fais maintenant, ton toi de demain te remerciera.',
  'Les distractions passent, le travail reste.',
  'Lentement mais sûrement.',
];

export function quoteFor(seed: number): string {
  return QUOTES[Math.abs(Math.floor(seed / 1000)) % QUOTES.length];
}
