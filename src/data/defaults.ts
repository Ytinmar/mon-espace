import type { Category, FocusPreset, Settings } from './types';

export const PALETTES: { name: string; accent: string; secondary: string }[] = [
  { name: 'Bleu', accent: '#2f6fed', secondary: '#7c5cff' },
  { name: 'Indigo', accent: '#5856d6', secondary: '#ff6b8b' },
  { name: 'Sauge', accent: '#3f8f6b', secondary: '#d79a3c' },
  { name: 'Corail', accent: '#e8603c', secondary: '#2f8fb0' },
  { name: 'Prune', accent: '#9b4dca', secondary: '#2fb5a5' },
  { name: 'Ardoise', accent: '#46607a', secondary: '#e0a43a' },
  { name: 'Framboise', accent: '#d6336c', secondary: '#4263eb' },
  { name: 'Océan', accent: '#0b8bb3', secondary: '#f0803c' },
];

/** Nuancier proposé pour les catégories, habitudes, projets… */
export const SWATCHES = [
  '#2f6fed', '#5856d6', '#9b4dca', '#d6336c', '#e8603c', '#f59f00',
  '#3f8f6b', '#20a39e', '#0b8bb3', '#46607a', '#8d6e63', '#868e96',
];

export const DEFAULT_FOCUS_PRESETS: FocusPreset[] = [
  { id: 'classic', name: 'Classique', work: 25, short: 5, long: 15, cycles: 4 },
  { id: 'short', name: 'Court', work: 15, short: 3, long: 10, cycles: 4 },
  { id: 'deep', name: 'Long', work: 50, short: 10, long: 20, cycles: 2 },
];

export const DEFAULT_SETTINGS: Settings = {
  id: 'main',
  name: '',
  theme: 'system',
  accent: PALETTES[0].accent,
  secondary: PALETTES[0].secondary,
  dayStart: '07:00',
  dayEnd: '22:00',
  restDates: [],
  dashboard: [
    { id: 'progress', visible: true },
    { id: 'journal', visible: true },
    { id: 'overdue', visible: true },
    { id: 'exams', visible: true },
    { id: 'cards', visible: true },
    { id: 'schedule', visible: true },
    { id: 'habits', visible: true },
    { id: 'flexible', visible: true },
    { id: 'inbox', visible: true },
    { id: 'goals', visible: true },
    { id: 'projects', visible: true },
    { id: 'challenges', visible: true },
    { id: 'level', visible: true },
  ],
  focusPresets: DEFAULT_FOCUS_PRESETS,
  focusPresetId: 'classic',
  focusMode: 'pomodoro',
  focusPlant: 'oak',
  focusOptions: { autoStart: false, sound: true, keepAwake: true, notify: false, strict: false, plant: true, ambient: 'none', ambientVolume: 0.5, overtime: true, immersive: true, dnd: false },
};

export function defaultCategories(now: number): Category[] {
  const base: [string, string][] = [
    ['Université', '#2f6fed'],
    ['Sport', '#e8603c'],
    ['Personnel', '#9b4dca'],
    ['Bien-être', '#3f8f6b'],
    ['Organisation', '#46607a'],
  ];
  return base.map(([name, color], i) => ({
    id: `cat-${i + 1}`,
    name,
    color,
    order: i,
    createdAt: now,
    updatedAt: now,
  }));
}
