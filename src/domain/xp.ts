import type { Priority } from '../data/types';

/**
 * Gamification légère :
 * - on ne perd JAMAIS d'XP (décocher annule seulement le gain de cette action) ;
 * - plafond quotidien pour garder un système équilibré.
 */
export const DAILY_XP_CAP = 250;

export const XP = {
  task: (p: Priority) => 10 + p * 5,
  habit: 15,
  weeklyGoal: 30,
  milestone: 20,
  goal: 100, // bonus non plafonné : atteindre un objectif est rare
  journal: 10, // une entrée de journal par jour
  review: 25, // un bilan hebdomadaire ou mensuel
  focus: 10, // une séance de concentration menée à son terme
  project: 50, // bonus non plafonné : un projet terminé
  // défi réussi : voir challengeXp (5 XP par jour de durée, entre 10 et 100, non plafonné)
};

/** XP totale nécessaire pour atteindre le niveau `level` (niveau 1 = 0 XP). */
export function xpForLevel(level: number): number {
  const l = level - 1;
  return 50 * l * (l + 1);
}

export interface LevelInfo {
  level: number;
  current: number; // XP gagnée dans le niveau actuel
  needed: number; // XP du niveau actuel au suivant
  progress: number; // 0..1
}

export function levelFromXp(total: number): LevelInfo {
  let level = 1;
  while (xpForLevel(level + 1) <= total) level++;
  const base = xpForLevel(level);
  const needed = xpForLevel(level + 1) - base;
  const current = total - base;
  return { level, current, needed, progress: needed ? current / needed : 0 };
}

export function levelTitle(level: number): string {
  const titles = ['Débutant', 'Apprenti', 'Régulier', 'Assidu', 'Constant', 'Discipliné', 'Expert', 'Maître', 'Légende'];
  return titles[Math.min(titles.length - 1, Math.floor((level - 1) / 3))];
}

/** Montant réellement accordé compte tenu du plafond du jour. */
export function capped(amount: number, alreadyToday: number): number {
  return Math.max(0, Math.min(amount, DAILY_XP_CAP - alreadyToday));
}
