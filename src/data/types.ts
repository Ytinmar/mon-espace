// Modèle de données de l'application.
// Toutes les dates « jour » sont au format local YYYY-MM-DD ; les heures au format HH:mm.

export type ID = string;
export type DayKey = string; // YYYY-MM-DD (date locale)

export interface Category {
  id: ID;
  name: string;
  color: string;
  order: number;
  createdAt: number;
  updatedAt: number;
}

/** Récurrence simple. byDay : 0 = lundi … 6 = dimanche. */
export interface Repeat {
  freq: 'daily' | 'weekly' | 'monthly';
  interval: number;
  byDay?: number[];
  until?: DayKey;
}

export interface Subtask {
  id: ID;
  title: string;
  done: boolean;
}

export type Priority = 0 | 1 | 2 | 3; // aucune, basse, moyenne, haute

/**
 * Élément du planning.
 * - kind 'event' : activité à horaire précis qu'on ne « coche » pas (cours, rendez-vous).
 * - kind 'task'  : chose à faire, avec ou sans horaire, qu'on coche.
 * Sans `date` : la tâche est dans « À planifier ».
 */
export interface Task {
  id: ID;
  kind: 'event' | 'task';
  title: string;
  notes?: string;
  date?: DayKey;
  start?: string; // HH:mm — présent = horaire fixe
  duration: number; // minutes
  dueDate?: DayKey; // échéance
  priority: Priority;
  categoryId?: ID;
  subtasks: Subtask[];
  repeat?: Repeat;
  status: 'todo' | 'done' | 'abandoned'; // tâches non récurrentes
  doneAt?: number;
  doneDates: DayKey[]; // tâches récurrentes : occurrences terminées
  skipDates: DayKey[]; // tâches récurrentes : occurrences abandonnées
  postponedCount: number;
  goalId?: ID; // objectif auquel la tâche contribue
  projectId?: ID; // projet auquel la tâche appartient
  examId?: ID; // séance de révision (ou l'examen lui-même, pour un événement)
  createdAt: number;
  updatedAt: number;
}

export type HabitSchedule =
  | { kind: 'daily' }
  | { kind: 'days'; days: number[] } // jours précis (0 = lundi)
  | { kind: 'weekly'; times: number }; // N fois par semaine, jours libres

export interface Habit {
  id: ID;
  name: string;
  description?: string;
  categoryId?: ID;
  color: string;
  type: 'check' | 'count';
  target: number; // 1 pour une validation simple
  unit?: string;
  schedule: HabitSchedule;
  startDate: DayKey;
  archived: boolean;
  order: number;
  createdAt: number;
  updatedAt: number;
}

export interface HabitLog {
  id: ID; // `${habitId}:${date}`
  habitId: ID;
  date: DayKey;
  value: number;
  updatedAt: number;
}

export interface XpEvent {
  key: string; // identifiant unique de l'action (permet d'annuler proprement)
  date: DayKey;
  amount: number;
  label: string;
  createdAt: number;
}

export interface Settings {
  id: 'main';
  name: string;
  theme: 'system' | 'light' | 'dark';
  accent: string;
  secondary: string;
  dayStart: string; // HH:mm
  dayEnd: string;
  restDates: DayKey[]; // jours de repos : aucune habitude n'y est attendue
  lastExportAt?: number;
  dashboard: DashboardBlock[];
  // Concentration
  focusPresets: FocusPreset[];
  focusPresetId: string;
  focusMode: FocusMode; // minuteur Pomodoro ou chronomètre
  focusPlant: string; // espèce de plante choisie pour les prochaines séances
  focusOptions: FocusOptions;
  focusTimer?: FocusTimer; // minuteur en cours (absent = à l'arrêt)
  // Badges
  badgesSeen?: string[]; // badges déjà annoncés (absent = pas encore initialisé)
}

export type DashboardBlockId = 'progress' | 'journal' | 'overdue' | 'schedule' | 'habits' | 'flexible' | 'inbox' | 'goals' | 'projects' | 'challenges' | 'exams' | 'cards' | 'level';
export interface DashboardBlock {
  id: DashboardBlockId;
  visible: boolean;
}

// ---------- Objectifs ----------

export interface Milestone {
  id: ID;
  title: string;
  done: boolean;
  doneAt?: number;
  dueDate?: DayKey;
}

/**
 * Mode de calcul de la progression :
 * - 'steps'   : étapes + tâches liées terminées ;
 * - 'numeric' : valeur actuelle / valeur cible (ex. 4 / 12 livres) ;
 * - 'manual'  : pourcentage saisi à la main.
 */
export type GoalProgressMode = 'steps' | 'numeric' | 'manual';

export interface Goal {
  id: ID;
  title: string;
  description?: string;
  categoryId?: ID;
  color: string;
  startDate: DayKey;
  deadline?: DayKey;
  progressMode: GoalProgressMode;
  target?: number;
  current?: number;
  unit?: string;
  manualProgress?: number; // 0..100
  milestones: Milestone[];
  habitIds: ID[];
  status: 'active' | 'achieved' | 'abandoned';
  achievedAt?: number;
  order: number;
  createdAt: number;
  updatedAt: number;
}

/** Progression d'un objectif enregistrée chaque jour où elle change (pour l'historique). */
export interface GoalSnapshot {
  id: string; // `${goalId}:${date}`
  goalId: ID;
  date: DayKey;
  progress: number; // 0..1
}

// ---------- Journal et bilans ----------

/** Une entrée de journal par jour (id = la date). Échelles humeur / énergie : 1 à 5. */
export interface JournalEntry {
  id: DayKey;
  date: DayKey;
  mood?: number;
  energy?: number;
  summary: string; // bilan de la journée
  wins: string; // réussites (une par ligne)
  difficulties: string; // difficultés (une par ligne)
  intentions: string; // intentions pour le lendemain (une par ligne)
  notes: string; // texte libre
  createdAt: number;
  updatedAt: number;
}

export type ReviewKind = 'week' | 'month';

/** Chiffres de la période, figés au moment du bilan (actualisables à la demande). */
export interface ReviewSnapshot {
  tasksDone: number;
  planned: number;
  plannedDone: number;
  abandoned: number;
  habitRate: number | null;
  activeDays: number;
  days: number;
  xp: number;
  milestones: number;
  goalsAchieved: number;
  habits: { name: string; color: string; rate: number | null; done: number; expected: number }[];
  time: { name: string; color: string; minutes: number }[];
  moodAvg: number | null;
  energyAvg: number | null;
  journalDays: number;
  focusMinutes?: number;
  computedAt: number;
}

export interface Review {
  id: string; // `${kind}:${from}`
  kind: ReviewKind;
  from: DayKey;
  to: DayKey;
  snapshot: ReviewSnapshot;
  highlights: string; // ce qui a bien marché
  challenges: string; // ce qui a été difficile
  lessons: string; // ce que j'en retiens
  priorities: string; // priorités pour la suite (une par ligne)
  rating?: number; // 1 à 5
  createdAt: number;
  updatedAt: number;
}

// ---------- Concentration (Pomodoro) ----------

export type FocusPhase = 'work' | 'short' | 'long';
export type FocusMode = 'pomodoro' | 'chrono';
export type AmbientSound = 'none' | 'rain' | 'waves' | 'brown';

/** Durées en minutes ; `cycles` = nombre de séances avant la pause longue. */
export interface FocusPreset {
  id: ID;
  name: string;
  work: number;
  short: number;
  long: number;
  cycles: number;
}

export interface FocusOptions {
  autoStart: boolean; // enchaîner automatiquement la phase suivante
  sound: boolean;
  keepAwake: boolean; // garder l'écran allumé pendant le minuteur
  notify: boolean; // notification si l'app est ouverte en arrière-plan
  strict: boolean; // quitter l'app pendant une séance fait faner la plante
  plant: boolean; // afficher la plante qui pousse pendant la séance
  ambient: AmbientSound; // ambiance sonore pendant la concentration
  ambientVolume: number; // 0..1
  overtime?: boolean; // le minuteur continue après le temps prévu (absent = oui)
  immersive?: boolean; // écran de concentration plein écran, sans messages (absent = oui)
  dnd?: boolean; // iPhone/iPad : lancer les raccourcis « Ne pas déranger »
}

/**
 * Minuteur basé sur l'heure de fin (et non un compte à rebours) :
 * il reste juste si l'app passe en arrière-plan ou est rechargée.
 */
export interface FocusTimer {
  mode?: FocusMode; // absent = pomodoro (minuteurs créés avant le chronomètre)
  plant?: string; // espèce qui pousse pendant cette séance
  phase: FocusPhase;
  cycle: number; // séances de concentration terminées dans la série en cours
  presetId: ID;
  durationMs: number;
  running: boolean;
  endAt?: number; // si en cours
  remainingMs: number; // si en pause
  phaseStartedAt?: number; // premier démarrage de cette phase
  runStartedAt?: number; // dernier démarrage / reprise
  focusedMs: number; // temps écoulé avant la dernière reprise
  taskId?: ID;
  projectId?: ID; // projet choisi directement (sans tâche précise)
  overtime?: boolean; // concentration : continue après le temps prévu, jusqu'à ce qu'on lance la pause
}

export interface FocusSession {
  id: ID;
  date: DayKey; // jour du début
  start: number;
  end: number;
  plannedMin: number;
  minutes: number; // temps réellement passé (pauses exclues)
  completed: boolean; // false = arrêtée avant la fin
  mode?: FocusMode;
  plant?: string; // espèce de la plante obtenue
  withered?: boolean; // mode « rester concentré » : l'app a été quittée
  taskId?: ID;
  taskTitle?: string;
  categoryId?: ID;
  projectId?: ID;
}

// ---------- Projets et notes ----------

export type ProjectStatus = 'active' | 'paused' | 'done';

/** Un projet regroupe des tâches (avec sous-tâches, priorités, échéances) et des notes. */
export interface Project {
  id: ID;
  title: string;
  description: string;
  color: string;
  categoryId?: ID;
  goalId?: ID; // objectif auquel le projet contribue
  deadline?: DayKey;
  status: ProjectStatus;
  doneAt?: number;
  order: number;
  createdAt: number;
  updatedAt: number;
}

/** Dossier de notes (un seul niveau, pour rester simple). */
export interface Folder {
  id: ID;
  name: string;
  color: string;
  order: number;
  createdAt: number;
  updatedAt: number;
}

/**
 * Note (page) en texte simple avec une mise en forme légère :
 * titres (#), listes (-), cases à cocher (- [ ]), **gras**, *italique*, liens [[vers une autre note]].
 */
export interface Note {
  id: ID;
  title: string;
  body: string;
  folderId?: ID;
  projectId?: ID;
  goalId?: ID;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

// ---------- Défis personnels ----------

/**
 * Ce que mesure un défi (toujours calculé à partir des données réelles, sauf « libre ») :
 * - 'tasks'   : tâches terminées (éventuellement d'une catégorie) ;
 * - 'focus'   : minutes de concentration ;
 * - 'habit'   : jours où une habitude précise est réussie ;
 * - 'perfect' : journées parfaites (toutes les habitudes prévues ce jour-là réussies) ;
 * - 'journal' : jours écrits dans le journal ;
 * - 'manual'  : défi libre, coché à la main chaque jour (ex. pas d'écran après 22 h).
 */
export type ChallengeKind = 'tasks' | 'focus' | 'habit' | 'perfect' | 'journal' | 'manual';

export interface Challenge {
  id: ID;
  title: string;
  kind: ChallengeKind;
  habitId?: ID;
  categoryId?: ID; // pour 'tasks' : seulement cette catégorie
  target: number; // nombre (ou minutes pour 'focus')
  start: DayKey;
  end: DayKey; // inclus
  checks: DayKey[]; // 'manual' : jours cochés
  color: string;
  abandoned: boolean;
  createdAt: number;
  updatedAt: number;
}

// ---------- Examens ----------

/** Plan de révision : les séances sont créées comme des tâches datées, réparties jusqu'à la veille de l'examen. */
export interface RevisionPlan {
  from: DayKey; // premier jour de révision
  sessions: number; // nombre total de séances (déjà faites comprises)
  duration: number; // minutes par séance
  restDays: number[]; // jours sans révision (0 = lundi)
  maxPerDay: number; // séances au plus par jour
}

export interface Exam {
  id: ID;
  subject: string; // matière
  date: DayKey;
  start?: string; // HH:mm — présent = l'examen apparaît dans le planning
  duration?: number; // durée de l'épreuve (minutes)
  location?: string;
  notes?: string;
  categoryId?: ID;
  color: string;
  plan?: RevisionPlan;
  eventTaskId?: ID; // événement « Examen : … » dans le planning
  createdAt: number;
  updatedAt: number;
}

// ---------- Fiches de révision (répétition espacée) ----------

export interface Deck {
  id: ID;
  name: string;
  color: string;
  examId?: ID; // examen lié (facultatif)
  newPerDay: number; // nouvelles fiches au plus par jour (0 = sans limite)
  createdAt: number;
  updatedAt: number;
}

export type CardGrade = 'again' | 'hard' | 'good' | 'easy';

export interface Card {
  id: ID;
  deckId: ID;
  front: string; // question
  back: string; // réponse
  due: DayKey; // jour où la fiche revient
  interval: number; // jours entre deux révisions (0 = en cours d'apprentissage)
  ease: number; // facilité (2,5 au départ)
  reps: number; // nombre de révisions
  lapses: number; // oublis
  firstReview?: DayKey;
  lastReview?: DayKey;
  createdAt: number;
  updatedAt: number;
}

// ---------- Notes et moyennes ----------

export interface Semester {
  id: ID;
  name: string; // ex. « Semestre 1 »
  target: number; // moyenne visée (sur 20), 10 par défaut
  order: number;
  createdAt: number;
  updatedAt: number;
}

/** Matière (ou UE) d'un semestre. Elle est reliée aux examens et aux fiches par son nom. */
export interface Course {
  id: ID;
  semesterId: ID;
  name: string;
  coef: number; // coefficient ou ECTS
  target?: number; // moyenne visée pour la matière (sinon celle du semestre)
  color: string;
  order: number;
  createdAt: number;
  updatedAt: number;
}

export interface Grade {
  id: ID;
  courseId: ID;
  label: string; // Partiel, TD, Oral…
  value?: number; // absente = note à venir
  outOf: number; // barème (20 en général)
  coef: number;
  date?: DayKey;
  createdAt: number;
  updatedAt: number;
}

// ---------- Examens blancs ----------

export interface Quiz {
  id: ID;
  date: DayKey;
  deckIds: ID[];
  mode: 'mcq' | 'free';
  total: number;
  correct: number;
  seconds: number; // durée réelle
  missed: ID[]; // fiches ratées
  byDeck: { deckId: ID; total: number; correct: number }[]; // score par paquet
  createdAt: number;
  updatedAt: number;
}
