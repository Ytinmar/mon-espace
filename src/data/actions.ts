// Toutes les écritures passent par ce fichier : l'interface n'accède jamais directement à la base.
import { db } from './db';
import { DEFAULT_SETTINGS, defaultCategories } from './defaults';
import type { Card, CardGrade, Category, Challenge, Course, DayKey, Deck, Exam, Grade, Quiz, Semester, RevisionPlan, FocusMode, FocusOptions, FocusPreset, FocusSession, Folder, Goal, Habit, JournalEntry, Note, Project, Review, Settings, Task } from './types';
import { addDays, startOfWeek, todayKey } from '../domain/dates';
import { previewPlan } from '../domain/exams';
import { review as reviewCardSrs, START_EASE } from '../domain/cards';
import { XP, capped } from '../domain/xp';
import { isDone, isWeekly, logMap, weekCount } from '../domain/habits';
import { goalProgress } from '../domain/goals';
import { entryHasWriting, isEntryEmpty, isReviewEmpty } from '../domain/journal';
import * as F from '../domain/focus';
import { renameLinks } from '../domain/notes';

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Initialise la base au premier lancement (sans rien écraser ensuite). */
export async function ensureSetup(): Promise<void> {
  await db.transaction('rw', db.settings, db.categories, async () => {
    const s = await db.settings.get('main');
    if (!s) {
      await db.settings.put({ ...DEFAULT_SETTINGS });
      if ((await db.categories.count()) === 0) await db.categories.bulkPut(defaultCategories(Date.now()));
    } else {
      // complète les réglages ajoutés par une version plus récente
      const merged: Settings = { ...DEFAULT_SETTINGS, ...s, focusOptions: { ...DEFAULT_SETTINGS.focusOptions, ...s.focusOptions } };
      // un nouveau bloc s'insère juste après celui qui le précède dans l'ordre par défaut
      const list = [...merged.dashboard];
      DEFAULT_SETTINGS.dashboard.forEach((b, i) => {
        if (list.some((x) => x.id === b.id)) return;
        const prev = i > 0 ? list.findIndex((x) => x.id === DEFAULT_SETTINGS.dashboard[i - 1].id) : -1;
        list.splice(prev + 1, 0, { ...b });
      });
      merged.dashboard = list;
      await db.settings.put(merged);
    }
  });
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  await db.settings.update('main', patch);
}

// ---------- XP ----------

async function grantXp(key: string, date: DayKey, base: number, label: string, uncapped = false): Promise<void> {
  if (await db.xp.get(key)) return;
  const today = await db.xp.where('date').equals(date).toArray();
  const already = today.reduce((s, e) => s + e.amount, 0);
  await db.xp.put({ key, date, amount: uncapped ? base : capped(base, already), label, createdAt: Date.now() });
}

async function revokeXp(key: string): Promise<void> {
  await db.xp.delete(key);
}

// ---------- Catégories ----------

export async function saveCategory(c: Partial<Category> & { name: string; color: string }): Promise<void> {
  const now = Date.now();
  if (c.id) {
    await db.categories.update(c.id, { name: c.name, color: c.color, updatedAt: now });
  } else {
    const order = (await db.categories.count()) + 1;
    await db.categories.put({ id: uid(), name: c.name, color: c.color, order, createdAt: now, updatedAt: now });
  }
}

export async function deleteCategory(id: string): Promise<void> {
  await db.transaction('rw', [db.categories, db.tasks, db.habits, db.projects, db.challenges, db.exams], async () => {
    await db.categories.delete(id);
    await db.exams.filter((e) => e.categoryId === id).modify({ categoryId: undefined });
    await db.challenges.filter((c) => c.categoryId === id).modify({ categoryId: undefined });
    await db.tasks.where('categoryId').equals(id).modify({ categoryId: undefined });
    await db.habits.filter((h) => h.categoryId === id).modify({ categoryId: undefined });
    await db.projects.filter((p) => p.categoryId === id).modify({ categoryId: undefined });
  });
}

// ---------- Tâches et événements ----------

export function newTask(p: Partial<Task> = {}): Task {
  const now = Date.now();
  return {
    id: uid(),
    kind: 'task',
    title: '',
    duration: 30,
    priority: 0,
    subtasks: [],
    status: 'todo',
    doneDates: [],
    skipDates: [],
    postponedCount: 0,
    createdAt: now,
    updatedAt: now,
    ...p,
  };
}

export async function saveTask(t: Task): Promise<void> {
  const before = await db.tasks.get(t.id);
  await db.tasks.put({ ...t, title: t.title.trim(), updatedAt: Date.now() });
  await recordGoalProgress(before?.goalId, t.goalId);
}

export async function deleteTask(id: string): Promise<void> {
  const before = await db.tasks.get(id);
  await db.transaction('rw', db.tasks, db.xp, async () => {
    await db.tasks.delete(id);
    await db.xp.filter((e) => e.key.startsWith(`task:${id}:`)).delete();
  });
  await recordGoalProgress(before?.goalId);
}

/** Coche / décoche une occurrence. */
export async function toggleTaskDone(task: Task, day: DayKey): Promise<void> {
  const key = `task:${task.id}:${task.repeat ? day : 'once'}`;
  await db.transaction('rw', db.tasks, db.xp, async () => {
    const t = await db.tasks.get(task.id);
    if (!t) return;
    const now = Date.now();
    let nowDone: boolean;
    if (t.repeat) {
      nowDone = !t.doneDates.includes(day);
      t.doneDates = nowDone ? [...t.doneDates, day] : t.doneDates.filter((d) => d !== day);
      t.skipDates = t.skipDates.filter((d) => d !== day);
    } else {
      nowDone = t.status !== 'done';
      t.status = nowDone ? 'done' : 'todo';
      t.doneAt = nowDone ? now : undefined;
    }
    t.updatedAt = now;
    await db.tasks.put(t);
    if (nowDone) await grantXp(key, todayKey(), XP.task(t.priority), t.title);
    else await revokeXp(key);
  });
  await recordGoalProgress(task.goalId);
}

export async function setTaskAbandoned(task: Task, day: DayKey, abandoned: boolean): Promise<void> {
  const t = await db.tasks.get(task.id);
  if (!t) return;
  if (t.repeat) {
    t.skipDates = abandoned ? [...new Set([...t.skipDates, day])] : t.skipDates.filter((d) => d !== day);
    t.doneDates = t.doneDates.filter((d) => d !== day);
  } else {
    t.status = abandoned ? 'abandoned' : 'todo';
  }
  t.updatedAt = Date.now();
  await db.tasks.put(t);
  await revokeXp(`task:${t.id}:${t.repeat ? day : 'once'}`);
  await recordGoalProgress(t.goalId);
}

/** Reporte une tâche non récurrente (compté dans les statistiques « reportées »). */
export async function postponeTask(task: Task, to: DayKey | undefined, start?: string): Promise<void> {
  const t = await db.tasks.get(task.id);
  if (!t || t.repeat) return;
  const moved = t.date !== undefined && to !== t.date;
  await db.tasks.put({
    ...t,
    date: to,
    start,
    postponedCount: t.postponedCount + (moved && (to === undefined || (t.date !== undefined && to > t.date)) ? 1 : 0),
    updatedAt: Date.now(),
  });
}

export async function toggleSubtask(task: Task, subId: string): Promise<void> {
  const t = await db.tasks.get(task.id);
  if (!t) return;
  t.subtasks = t.subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s));
  t.updatedAt = Date.now();
  await db.tasks.put(t);
}

// ---------- Habitudes ----------

export function newHabit(p: Partial<Habit> = {}): Habit {
  const now = Date.now();
  return {
    id: uid(),
    name: '',
    color: '#3f8f6b',
    type: 'check',
    target: 1,
    schedule: { kind: 'daily' },
    startDate: todayKey(),
    archived: false,
    order: now,
    createdAt: now,
    updatedAt: now,
    ...p,
  };
}

export async function saveHabit(h: Habit): Promise<void> {
  await db.habits.put({ ...h, name: h.name.trim(), updatedAt: Date.now() });
}

export async function deleteHabit(id: string): Promise<void> {
  await db.transaction('rw', [db.habits, db.habitLogs, db.xp, db.challenges], async () => {
    await db.habits.delete(id);
    await db.habitLogs.where('habitId').equals(id).delete();
    await db.xp.filter((e) => e.key.startsWith(`habit:${id}:`) || e.key.startsWith(`habitweek:${id}:`)).delete();
    // les défis de cette habitude n'ont plus rien à mesurer
    const linked = await db.challenges.filter((c) => c.habitId === id).toArray();
    await db.challenges.bulkDelete(linked.map((c) => c.id));
    await db.xp.bulkDelete(linked.map((c) => `challenge:${c.id}`));
  });
}

/** Fixe la valeur d'une habitude pour un jour, et met à jour l'XP associée. */
export async function setHabitValue(h: Habit, day: DayKey, value: number): Promise<void> {
  const v = Math.max(0, Math.round(value * 100) / 100);
  await db.transaction('rw', db.habitLogs, db.xp, async () => {
    const id = `${h.id}:${day}`;
    if (v === 0) await db.habitLogs.delete(id);
    else await db.habitLogs.put({ id, habitId: h.id, date: day, value: v, updatedAt: Date.now() });

    const key = `habit:${h.id}:${day}`;
    if (isDone(h, v)) await grantXp(key, todayKey(), XP.habit, h.name);
    else await revokeXp(key);

    if (isWeekly(h)) {
      const logs = logMap(await db.habitLogs.where('habitId').equals(h.id).toArray());
      const wkey = `habitweek:${h.id}:${startOfWeek(day)}`;
      if (weekCount(h, logs, day) >= h.schedule.times) await grantXp(wkey, todayKey(), XP.weeklyGoal, `${h.name} — objectif de la semaine`);
      else await revokeXp(wkey);
    }
  });
}

export async function toggleRestDay(day: DayKey): Promise<void> {
  const s = await db.settings.get('main');
  if (!s) return;
  const set = new Set(s.restDates);
  if (set.has(day)) set.delete(day);
  else set.add(day);
  await db.settings.update('main', { restDates: [...set].sort() });
}

// ---------- Objectifs ----------

export function newGoal(p: Partial<Goal> = {}): Goal {
  const now = Date.now();
  return {
    id: uid(),
    title: '',
    color: '#2f6fed',
    startDate: todayKey(),
    progressMode: 'steps',
    milestones: [],
    habitIds: [],
    status: 'active',
    order: now,
    createdAt: now,
    updatedAt: now,
    ...p,
  };
}

/**
 * Enregistre la progression du jour des objectifs indiqués (pour l'historique et le graphique).
 * Un seul point par jour et par objectif : le dernier état de la journée.
 */
export async function recordGoalProgress(...goalIds: (string | undefined)[]): Promise<void> {
  const ids = [...new Set(goalIds.filter((x): x is string => !!x))];
  if (!ids.length) return;
  const date = todayKey();
  for (const id of ids) {
    const g = await db.goals.get(id);
    if (!g) continue;
    const tasks = await db.tasks.where('goalId').equals(id).toArray();
    await db.goalSnapshots.put({ id: `${id}:${date}`, goalId: id, date, progress: goalProgress(g, tasks).value });
  }
}

export async function saveGoal(g: Goal): Promise<void> {
  await db.goals.put({ ...g, title: g.title.trim(), updatedAt: Date.now() });
  await recordGoalProgress(g.id);
}

export async function deleteGoal(id: string): Promise<void> {
  await db.transaction('rw', [db.goals, db.goalSnapshots, db.tasks, db.xp, db.projects, db.notes], async () => {
    await db.goals.delete(id);
    await db.goalSnapshots.where('goalId').equals(id).delete();
    await db.tasks.where('goalId').equals(id).modify({ goalId: undefined });
    await db.projects.where('goalId').equals(id).modify({ goalId: undefined });
    await db.notes.where('goalId').equals(id).modify({ goalId: undefined });
    await db.xp.filter((e) => e.key.startsWith(`goal:${id}`) || e.key.startsWith(`milestone:${id}:`)).delete();
  });
}

export async function toggleMilestone(goal: Goal, milestoneId: string): Promise<void> {
  const g = await db.goals.get(goal.id);
  if (!g) return;
  let nowDone = false;
  let title = '';
  g.milestones = g.milestones.map((m) => {
    if (m.id !== milestoneId) return m;
    nowDone = !m.done;
    title = m.title;
    return { ...m, done: nowDone, doneAt: nowDone ? Date.now() : undefined };
  });
  await saveGoal(g);
  const key = `milestone:${g.id}:${milestoneId}`;
  if (nowDone) await grantXp(key, todayKey(), XP.milestone, `${g.title} — ${title}`);
  else await revokeXp(key);
}

/** Atteint / abandonné / en cours. Atteindre un objectif rapporte un bonus non plafonné. */
export async function setGoalStatus(goal: Goal, status: Goal['status']): Promise<void> {
  const g = await db.goals.get(goal.id);
  if (!g) return;
  g.status = status;
  g.achievedAt = status === 'achieved' ? Date.now() : undefined;
  await saveGoal(g);
  if (status === 'achieved') await grantXp(`goal:${g.id}`, todayKey(), XP.goal, `Objectif atteint : ${g.title}`, true);
  else await revokeXp(`goal:${g.id}`);
}

// ---------- Journal et bilans ----------

/** Enregistre (ou supprime si vide) l'entrée du jour ; +XP dès qu'il y a quelques mots écrits. */
export async function saveJournal(e: JournalEntry): Promise<void> {
  const key = `journal:${e.date}`;
  if (isEntryEmpty(e)) {
    await db.journal.delete(e.id);
    await revokeXp(key);
    return;
  }
  await db.journal.put({ ...e, updatedAt: Date.now() });
  if (entryHasWriting(e) && e.date <= todayKey()) await grantXp(key, todayKey(), XP.journal, 'Journal');
  else await revokeXp(key);
}

export async function saveReview(r: Review): Promise<void> {
  await db.reviews.put({ ...r, updatedAt: Date.now() });
  const key = `review:${r.id}`;
  if (isReviewEmpty(r)) await revokeXp(key);
  else await grantXp(key, todayKey(), XP.review, 'Bilan');
}

export async function deleteReview(id: string): Promise<void> {
  await db.reviews.delete(id);
  await revokeXp(`review:${id}`);
}

// ---------- Concentration (Pomodoro) ----------

async function focusContext() {
  const s = (await db.settings.get('main')) ?? DEFAULT_SETTINGS;
  const preset = s.focusPresets.find((p) => p.id === s.focusPresetId) ?? s.focusPresets[0] ?? DEFAULT_SETTINGS.focusPresets[0];
  const mode: FocusMode = s.focusMode ?? 'pomodoro';
  const timer = s.focusTimer ?? F.readyTimer(mode, preset);
  const task = timer.taskId ? await db.tasks.get(timer.taskId) : undefined;
  const project = !task && timer.projectId ? await db.projects.get(timer.projectId) : undefined;
  const target = task
    ? { title: task.title, categoryId: task.categoryId, projectId: task.projectId }
    : project
      ? { title: project.title, categoryId: project.categoryId, projectId: project.id }
      : undefined;
  return { s, preset, mode, timer, task: target };
}

async function recordFocusSession(session?: FocusSession) {
  if (!session) return;
  await db.focus.put(session);
  if (session.completed && !session.withered) await grantXp(`focus:${session.id}`, session.date, F.focusXp(session.minutes), 'Séance de concentration');
}

export async function focusStart(): Promise<void> {
  const { s, timer } = await focusContext();
  // l'espèce de la plante est fixée au début de la séance
  const plant = timer.phase === 'work' ? timer.plant ?? s.focusPlant ?? 'oak' : undefined;
  // temps en plus : décidé au démarrage (ou à la reprise) d'une séance du minuteur
  const overtime = timer.phase === 'work' && !F.isChrono(timer) && s.focusOptions.overtime !== false ? true : undefined;
  await db.settings.update('main', { focusTimer: { ...F.start(timer, Date.now()), plant, overtime } });
}

/** « Prendre ma pause » : la séance s'arrête maintenant (temps en plus compté) et la pause démarre. */
export async function focusTakeBreak(): Promise<FocusSession | undefined> {
  return db.transaction('rw', db.settings, db.tasks, db.projects, db.focus, db.xp, async () => {
    const { timer, preset, task } = await focusContext();
    const r = F.takeBreak(timer, preset, Date.now(), task);
    await db.settings.update('main', { focusTimer: r.timer });
    await recordFocusSession(r.session);
    return r.session;
  });
}

export async function focusPause(): Promise<void> {
  const { timer } = await focusContext();
  await db.settings.update('main', { focusTimer: F.pause(timer, Date.now()) });
}

export async function focusSkip(): Promise<void> {
  await db.transaction('rw', db.settings, db.tasks, db.projects, db.focus, db.xp, async () => {
    const { timer, preset, task } = await focusContext();
    const r = F.skip(timer, preset, Date.now(), task);
    await db.settings.update('main', { focusTimer: r.timer });
    await recordFocusSession(r.session);
  });
}

/** Arrête tout ; renvoie la séance gardée (si ≥ 1 min de concentration). */
export async function focusStop(): Promise<FocusSession | undefined> {
  return db.transaction('rw', db.settings, db.tasks, db.projects, db.focus, db.xp, async () => {
    const { timer, preset, mode, task } = await focusContext();
    const r = F.stop(timer, Date.now(), task);
    await db.settings.update('main', { focusTimer: F.readyTimer(mode, preset, timer.taskId, timer.projectId) });
    await recordFocusSession(r.session);
    return r.session;
  });
}

/**
 * Termine la phase si son heure de fin est passée. Sûr à appeler souvent et de plusieurs endroits :
 * la vérification et l'écriture se font dans une même transaction.
 */
export async function focusCompleteIfDue(): Promise<{ finished: F.Step['timer']['phase']; next: F.Step['timer']; overtime: boolean } | null> {
  return db.transaction('rw', db.settings, db.tasks, db.projects, db.focus, db.xp, async () => {
    const { s, timer, preset, task } = await focusContext();
    const due = F.dueAt(timer);
    if (!s.focusTimer || !timer.running || !due || due > Date.now()) return null;
    const r = F.complete(timer, preset, Date.now(), s.focusOptions.autoStart, task);
    await db.settings.update('main', { focusTimer: r.timer });
    await recordFocusSession(r.session);
    return { finished: timer.phase, next: r.timer, overtime: F.extendable(timer) };
  });
}

/** Ce sur quoi porte la séance : une tâche, ou un projet sans tâche précise. */
export async function focusSetTask(taskId: string | undefined, projectId?: string): Promise<void> {
  const { timer } = await focusContext();
  await db.settings.update('main', { focusTimer: { ...timer, taskId, projectId: taskId ? undefined : projectId } });
}

/** Changer de préréglage (seulement à l'arrêt) : la série repart de zéro. */
export async function focusSetPreset(id: string): Promise<void> {
  const s = await db.settings.get('main');
  const p = s?.focusPresets.find((x) => x.id === id);
  if (!s || !p || s.focusTimer?.running) return;
  if (s.focusMode === 'chrono') return void (await db.settings.update('main', { focusPresetId: id }));
  await db.settings.update('main', { focusPresetId: id, focusTimer: F.idleTimer(p, 'work', 0, s.focusTimer?.taskId, s.focusTimer?.projectId) });
}

export async function saveFocusPreset(p: FocusPreset): Promise<void> {
  const s = await db.settings.get('main');
  if (!s) return;
  const exists = s.focusPresets.some((x) => x.id === p.id);
  const presets = exists ? s.focusPresets.map((x) => (x.id === p.id ? p : x)) : [...s.focusPresets, p];
  const patch: Partial<Settings> = { focusPresets: presets, focusPresetId: p.id };
  // le minuteur à l'arrêt prend les nouvelles durées
  if (s.focusMode !== 'chrono' && !s.focusTimer?.running && !s.focusTimer?.phaseStartedAt) patch.focusTimer = F.idleTimer(p, s.focusTimer?.phase ?? 'work', s.focusTimer?.cycle ?? 0, s.focusTimer?.taskId, s.focusTimer?.projectId);
  await db.settings.update('main', patch);
}

export async function deleteFocusPreset(id: string): Promise<void> {
  const s = await db.settings.get('main');
  if (!s || s.focusPresets.length <= 1) return;
  const presets = s.focusPresets.filter((x) => x.id !== id);
  const patch: Partial<Settings> = { focusPresets: presets };
  if (s.focusPresetId === id) {
    patch.focusPresetId = presets[0].id;
    if (s.focusMode !== 'chrono' && !s.focusTimer?.running) patch.focusTimer = F.idleTimer(presets[0], 'work', 0, s.focusTimer?.taskId, s.focusTimer?.projectId);
  }
  await db.settings.update('main', patch);
}

/** Minuteur Pomodoro ou chronomètre (seulement à l'arrêt). */
export async function focusSetMode(mode: FocusMode): Promise<void> {
  const { preset, timer } = await focusContext();
  if (timer.running || timer.phaseStartedAt) return;
  await db.settings.update('main', { focusMode: mode, focusTimer: F.readyTimer(mode, preset, timer.taskId, timer.projectId) });
}

export async function focusSetPlant(id: string): Promise<void> {
  await db.settings.update('main', { focusPlant: id });
}

/**
 * Mode « rester concentré » : appelée au retour dans l'app (ou à son ouverture)
 * avec l'heure à laquelle on l'a quittée. Renvoie 'withered' si la plante a fané.
 */
export async function focusReturned(leftAt: number): Promise<'withered' | 'ended' | 'safe' | null> {
  return db.transaction('rw', db.settings, db.tasks, db.projects, db.focus, db.xp, async () => {
    const { s, timer, task, preset } = await focusContext();
    if (!s.focusOptions.strict || !s.focusTimer || !timer.running || timer.phase !== 'work') return null;
    const r = F.leftApp(timer, leftAt, Date.now(), task, preset);
    if (!r.withered && !r.ended) return 'safe';
    await db.settings.update('main', { focusTimer: r.timer });
    await recordFocusSession(r.session);
    return r.ended ? 'ended' : 'withered';
  });
}

export async function updateFocusOptions(patch: Partial<FocusOptions>): Promise<void> {
  const s = await db.settings.get('main');
  if (s) await db.settings.update('main', { focusOptions: { ...s.focusOptions, ...patch } });
}

export async function deleteFocusSession(id: string): Promise<void> {
  await db.focus.delete(id);
  await revokeXp(`focus:${id}`);
}

// ---------- Projets ----------

export function newProject(p: Partial<Project> = {}): Project {
  const now = Date.now();
  return {
    id: uid(),
    title: '',
    description: '',
    color: '#2f6fed',
    status: 'active',
    order: now,
    createdAt: now,
    updatedAt: now,
    ...p,
  };
}

export async function saveProject(p: Project): Promise<void> {
  await db.projects.put({ ...p, title: p.title.trim(), updatedAt: Date.now() });
}

/** Crée un projet avec ses premières tâches (sans date : elles restent dans le projet). */
export async function createProject(p: Project, taskTitles: string[] = []): Promise<void> {
  await db.transaction('rw', db.projects, db.tasks, async () => {
    await saveProject(p);
    const now = Date.now();
    const tasks = taskTitles
      .map((t) => t.trim())
      .filter(Boolean)
      .map((title, i) => newTask({ title, projectId: p.id, categoryId: p.categoryId, createdAt: now + i, updatedAt: now + i }));
    if (tasks.length) await db.tasks.bulkPut(tasks);
  });
}

export async function setProjectStatus(project: Project, status: Project['status']): Promise<void> {
  const p = await db.projects.get(project.id);
  if (!p) return;
  await saveProject({ ...p, status, doneAt: status === 'done' ? Date.now() : undefined });
  if (status === 'done') await grantXp(`project:${p.id}`, todayKey(), XP.project, `Projet terminé : ${p.title}`, true);
  else await revokeXp(`project:${p.id}`);
}

/** Supprime le projet et ses tâches ; ses notes sont conservées (détachées du projet). */
export async function deleteProject(id: string): Promise<void> {
  const tasks = await db.tasks.where('projectId').equals(id).toArray();
  await db.transaction('rw', [db.projects, db.tasks, db.notes, db.xp, db.settings], async () => {
    await db.projects.delete(id);
    await db.tasks.bulkDelete(tasks.map((t) => t.id));
    await db.notes.where('projectId').equals(id).modify({ projectId: undefined });
    const ids = new Set(tasks.map((t) => t.id));
    await db.xp.filter((e) => e.key === `project:${id}` || (e.key.startsWith('task:') && ids.has(e.key.split(':')[1]))).delete();
    // le minuteur ne doit plus viser ce projet ni une de ses tâches
    const s = await db.settings.get('main');
    const t = s?.focusTimer;
    if (t && (t.projectId === id || (t.taskId && ids.has(t.taskId)))) await db.settings.update('main', { focusTimer: { ...t, taskId: undefined, projectId: undefined } });
  });
  await recordGoalProgress(...tasks.map((t) => t.goalId));
}

// ---------- Dossiers et notes ----------

export async function saveFolder(f: Partial<Folder> & { name: string; color: string }): Promise<string> {
  const now = Date.now();
  if (f.id && (await db.folders.get(f.id))) {
    await db.folders.update(f.id, { name: f.name.trim(), color: f.color, updatedAt: now });
    return f.id;
  }
  const id = f.id ?? uid();
  await db.folders.put({ id, name: f.name.trim(), color: f.color, order: now, createdAt: now, updatedAt: now });
  return id;
}

/** Supprime le dossier ; ses notes restent, « sans dossier ». */
export async function deleteFolder(id: string): Promise<void> {
  await db.transaction('rw', db.folders, db.notes, async () => {
    await db.folders.delete(id);
    await db.notes.where('folderId').equals(id).modify({ folderId: undefined });
  });
}

export function newNote(p: Partial<Note> = {}): Note {
  const now = Date.now();
  return { id: uid(), title: '', body: '', pinned: false, createdAt: now, updatedAt: now, ...p };
}

/** Enregistre la note ; `touch` = false pour ne pas changer la date de modification (ex. épingler). */
export async function saveNote(n: Note, touch = true): Promise<void> {
  await db.notes.put({ ...n, updatedAt: touch ? Date.now() : n.updatedAt });
}

export async function deleteNote(id: string): Promise<void> {
  await db.notes.delete(id);
}

/** Après un changement de titre : les liens [[ancien titre]] des autres notes suivent. */
export async function renameNoteLinks(noteId: string, oldTitle: string, newTitle: string): Promise<number> {
  if (!oldTitle.trim() || !newTitle.trim() || oldTitle.trim() === newTitle.trim()) return 0;
  let changed = 0;
  await db.transaction('rw', db.notes, async () => {
    const all = await db.notes.toArray();
    for (const n of all) {
      if (n.id === noteId) continue;
      const body = renameLinks(n.body, oldTitle, newTitle);
      if (body !== n.body) {
        await db.notes.put({ ...n, body });
        changed++;
      }
    }
  });
  return changed;
}

// ---------- Défis et badges ----------

export function newChallenge(p: Partial<Challenge> = {}): Challenge {
  const now = Date.now();
  const start = todayKey();
  return { id: uid(), title: '', kind: 'manual', target: 7, start, end: addDays(start, 6), checks: [], color: '#2f6fed', abandoned: false, createdAt: now, updatedAt: now, ...p };
}

export async function saveChallenge(c: Challenge): Promise<void> {
  await db.challenges.put({ ...c, title: c.title.trim(), updatedAt: Date.now() });
}

export async function deleteChallenge(id: string): Promise<void> {
  await db.transaction('rw', db.challenges, db.xp, async () => {
    await db.challenges.delete(id);
    await revokeXp(`challenge:${id}`);
  });
}

export async function setChallengeAbandoned(c: Challenge, abandoned: boolean): Promise<void> {
  await db.challenges.update(c.id, { abandoned, updatedAt: Date.now() });
}

/** Défi libre : coche ou décoche un jour. */
export async function toggleChallengeDay(c: Challenge, day: DayKey): Promise<void> {
  const cur = (await db.challenges.get(c.id)) ?? c;
  const checks = cur.checks.includes(day) ? cur.checks.filter((d) => d !== day) : [...cur.checks, day].sort();
  await db.challenges.update(c.id, { checks, updatedAt: Date.now() });
}

/**
 * Accorde (ou retire) l'XP des défis selon leur état réel. Renvoie les défis qui viennent d'être réussis.
 * L'XP d'un défi suit la règle habituelle : si ce qui l'a fait réussir est décoché, elle est retirée.
 */
export async function syncChallengeXp(results: { c: Challenge; reachedOn?: DayKey; xp: number }[]): Promise<Challenge[]> {
  const fresh: Challenge[] = [];
  await db.transaction('rw', db.xp, async () => {
    for (const r of results) {
      const key = `challenge:${r.c.id}`;
      const has = await db.xp.get(key);
      if (r.reachedOn && !has) {
        await grantXp(key, r.reachedOn, r.xp, `Défi réussi : ${r.c.title}`, true);
        fresh.push(r.c);
      } else if (!r.reachedOn && has) await revokeXp(key);
    }
  });
  return fresh;
}

export async function markBadgesSeen(ids: string[]): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const s = await db.settings.get('main');
    if (!s) return;
    const seen = new Set(s.badgesSeen ?? []);
    const before = seen.size;
    ids.forEach((id) => seen.add(id));
    if (seen.size !== before || !s.badgesSeen) await db.settings.update('main', { badgesSeen: [...seen] });
  });
}

// ---------- Examens ----------

export function newExam(p: Partial<Exam> = {}): Exam {
  const now = Date.now();
  return { id: uid(), subject: '', date: addDays(todayKey(), 14), color: '#2f6fed', createdAt: now, updatedAt: now, ...p };
}

/** Enregistre l'examen et tient à jour son événement dans le planning (seulement s'il a une heure). */
export async function saveExam(e: Exam): Promise<void> {
  await db.transaction('rw', db.exams, db.tasks, async () => {
    const now = Date.now();
    let eventTaskId = e.eventTaskId;
    const existing = eventTaskId ? await db.tasks.get(eventTaskId) : undefined;
    if (e.start) {
      const fields: Partial<Task> = {
        kind: 'event',
        title: `Examen : ${e.subject}`,
        date: e.date,
        start: e.start,
        duration: e.duration ?? 120,
        categoryId: e.categoryId,
        notes: [e.location, e.notes].filter(Boolean).join('\n') || undefined,
        priority: 3,
        examId: e.id,
        updatedAt: now,
      };
      if (existing) await db.tasks.update(existing.id, fields);
      else {
        const t = newTask(fields);
        eventTaskId = t.id;
        await db.tasks.put(t);
      }
    } else if (existing) {
      await db.tasks.delete(existing.id);
      eventTaskId = undefined;
    }
    await db.exams.put({ ...e, eventTaskId, updatedAt: now });
    // les séances de révision suivent la matière et la catégorie
    await db.tasks
      .where('examId')
      .equals(e.id)
      .filter((t) => t.kind === 'task' && t.status === 'todo')
      .modify((t) => {
        t.title = t.title.replace(/^Réviser .*?( \(\d+\/\d+\))?$/, (_m, n: string | undefined) => `Réviser ${e.subject}${n ?? ''}`);
        t.categoryId = e.categoryId;
        t.updatedAt = now;
      });
  });
}

/** Séances non faites (elles seront recréées ou supprimées). */
const pendingRevisions = (examId: string) =>
  db.tasks
    .where('examId')
    .equals(examId)
    .filter((t) => t.kind === 'task' && t.status === 'todo');

/**
 * Crée (ou refait) le plan de révision : les séances déjà faites sont gardées,
 * les autres sont supprimées puis réparties à nouveau jusqu'à la veille de l'examen.
 */
export async function applyRevisionPlan(examId: string, plan: RevisionPlan): Promise<number> {
  return db.transaction('rw', db.exams, db.tasks, db.xp, async () => {
    const exam = await db.exams.get(examId);
    if (!exam) return 0;
    const old = await pendingRevisions(examId).toArray();
    await db.tasks.bulkDelete(old.map((t) => t.id));
    const tasks = await db.tasks.where('examId').equals(examId).toArray();
    const p = previewPlan(exam, plan, tasks, todayKey());
    const totalPlanned = p.done + p.planned;
    let n = p.done;
    const created: Task[] = [];
    for (const slot of p.slots)
      for (let i = 0; i < slot.count; i++) {
        n++;
        created.push(newTask({ title: `Réviser ${exam.subject} (${n}/${totalPlanned})`, date: slot.day, duration: plan.duration, priority: 2, categoryId: exam.categoryId, examId, createdAt: Date.now() + n }));
      }
    await db.tasks.bulkPut(created);
    // les séances déjà faites prennent la nouvelle numérotation (1/N…)
    const doneTasks = tasks.filter((t) => t.kind === 'task' && t.status === 'done').sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.createdAt - b.createdAt);
    for (const [i, t] of doneTasks.entries()) {
      const title = t.title.replace(/ \(\d+\/\d+\)$/, ` (${i + 1}/${totalPlanned})`);
      if (title !== t.title) await db.tasks.update(t.id, { title, updatedAt: Date.now() });
    }
    await db.exams.update(examId, { plan, updatedAt: Date.now() });
    return created.length;
  });
}

/** Supprime le plan : les séances non faites disparaissent du planning, celles faites restent. */
export async function removeRevisionPlan(examId: string): Promise<void> {
  await db.transaction('rw', db.exams, db.tasks, async () => {
    await pendingRevisions(examId).delete();
    await db.exams.update(examId, { plan: undefined, updatedAt: Date.now() });
  });
}

export async function deleteExam(id: string): Promise<void> {
  await db.transaction('rw', db.exams, db.tasks, db.decks, async () => {
    await db.decks.where('examId').equals(id).modify({ examId: undefined });
    const e = await db.exams.get(id);
    await pendingRevisions(id).delete();
    if (e?.eventTaskId) await db.tasks.delete(e.eventTaskId);
    // les séances faites restent dans l'historique, sans lien
    await db.tasks.where('examId').equals(id).modify({ examId: undefined });
    await db.exams.delete(id);
  });
}

// ---------- Fiches de révision ----------

export function newDeck(p: Partial<Deck> = {}): Deck {
  const now = Date.now();
  return { id: uid(), name: '', color: '#9b4dca', newPerDay: 20, createdAt: now, updatedAt: now, ...p };
}

export async function saveDeck(d: Deck): Promise<void> {
  await db.decks.put({ ...d, updatedAt: Date.now() });
}

export async function deleteDeck(id: string): Promise<void> {
  await db.transaction('rw', db.decks, db.cards, db.xp, async () => {
    await db.cards.where('deckId').equals(id).delete();
    await db.decks.delete(id);
  });
}

function blankCard(deckId: string, front: string, back: string, today: DayKey, n = 0): Card {
  const now = Date.now();
  return { id: uid(), deckId, front, back, due: today, interval: 0, ease: START_EASE, reps: 0, lapses: 0, createdAt: now + n, updatedAt: now };
}

/** Ajoute ou modifie une fiche (le texte seulement : la progression est gardée). */
export async function saveCard(deckId: string, front: string, back: string, id?: string): Promise<void> {
  if (id) await db.cards.update(id, { front, back, updatedAt: Date.now() });
  else await db.cards.put(blankCard(deckId, front, back, todayKey()));
}

export async function deleteCard(id: string): Promise<void> {
  await db.cards.delete(id);
}

/** Remet une fiche à zéro (comme nouvelle). */
export async function resetCard(id: string): Promise<void> {
  await db.cards.update(id, { interval: 0, ease: START_EASE, reps: 0, lapses: 0, due: todayKey(), firstReview: undefined, lastReview: undefined, updatedAt: Date.now() });
}

/** Importe des fiches dans un paquet ; celles dont la question existe déjà dans le paquet sont ignorées. */
export async function importCards(deckId: string, items: { front: string; back: string }[]): Promise<{ added: number; duplicates: number }> {
  return db.transaction('rw', db.cards, async () => {
    const existing = new Set((await db.cards.where('deckId').equals(deckId).toArray()).map((c) => c.front.trim().toLowerCase()));
    const today = todayKey();
    const add: Card[] = [];
    let duplicates = 0;
    for (const it of items) {
      const k = it.front.trim().toLowerCase();
      if (existing.has(k)) {
        duplicates++;
        continue;
      }
      existing.add(k);
      add.push(blankCard(deckId, it.front.trim(), it.back.trim(), today, add.length));
    }
    await db.cards.bulkPut(add);
    return { added: add.length, duplicates };
  });
}

export async function gradeCard(id: string, grade: CardGrade): Promise<Card | undefined> {
  const c = await db.cards.get(id);
  if (!c) return undefined;
  const next = reviewCardSrs(c, grade, todayKey());
  await db.cards.put(next);
  return next;
}

/** Séance de fiches terminée : +10 XP par paquet et par jour (à partir de 5 fiches revues). */
export async function finishCardSession(deckId: string, reviewed: number, deckName: string): Promise<boolean> {
  if (reviewed < 5) return false;
  const key = `cards:${deckId}:${todayKey()}`;
  if (await db.xp.get(key)) return false;
  await grantXp(key, todayKey(), 10, `Fiches : ${deckName}`);
  return true;
}

// ---------- Notes et moyennes ----------

export function newSemester(p: Partial<Semester> = {}): Semester {
  const now = Date.now();
  return { id: uid(), name: '', target: 10, order: now, createdAt: now, updatedAt: now, ...p };
}

export async function saveSemester(s: Semester): Promise<void> {
  await db.semesters.put({ ...s, updatedAt: Date.now() });
}

export async function deleteSemester(id: string): Promise<void> {
  await db.transaction('rw', db.semesters, db.courses, db.grades, async () => {
    const courses = await db.courses.where('semesterId').equals(id).primaryKeys();
    await db.grades.where('courseId').anyOf(courses).delete();
    await db.courses.bulkDelete(courses);
    await db.semesters.delete(id);
  });
}

export function newCourse(semesterId: string, p: Partial<Course> = {}): Course {
  const now = Date.now();
  return { id: uid(), semesterId, name: '', coef: 1, color: '#3b82f6', order: now, createdAt: now, updatedAt: now, ...p };
}

export async function saveCourse(c: Course): Promise<void> {
  await db.courses.put({ ...c, updatedAt: Date.now() });
}

export async function deleteCourse(id: string): Promise<void> {
  await db.transaction('rw', db.courses, db.grades, async () => {
    await db.grades.where('courseId').equals(id).delete();
    await db.courses.delete(id);
  });
}

export function newGrade(courseId: string, p: Partial<Grade> = {}): Grade {
  const now = Date.now();
  return { id: uid(), courseId, label: '', outOf: 20, coef: 1, createdAt: now, updatedAt: now, ...p };
}

export async function saveGrade(g: Grade): Promise<void> {
  await db.grades.put({ ...g, updatedAt: Date.now() });
}

export async function deleteGrade(id: string): Promise<void> {
  await db.grades.delete(id);
}

// ---------- Examens blancs ----------

/** Enregistre un examen blanc terminé : +10 XP à partir de 10 réponses données. */
export async function saveQuiz(q: Omit<Quiz, 'id' | 'createdAt' | 'updatedAt'>, answered: number): Promise<{ id: string; xp: boolean }> {
  const now = Date.now();
  const id = uid();
  await db.quizzes.put({ ...q, id, createdAt: now, updatedAt: now });
  if (answered < 10) return { id, xp: false };
  await grantXp(`quiz:${id}`, q.date, 10, `Examen blanc : ${q.correct}/${q.total}`);
  return { id, xp: true };
}

export async function deleteQuiz(id: string): Promise<void> {
  await db.quizzes.delete(id);
}

/** Les fiches ratées à l'examen blanc reviennent dans les révisions du jour. */
export async function requeueCards(ids: string[]): Promise<number> {
  const today = todayKey();
  return db.transaction('rw', db.cards, async () => {
    let n = 0;
    for (const c of await db.cards.bulkGet(ids)) {
      if (!c) continue;
      // une fiche jamais vue reste « nouvelle » ; une fiche déjà apprise repasse en apprentissage
      await db.cards.put(c.reps > 0 ? { ...c, interval: 0, due: today, updatedAt: Date.now() } : { ...c, due: today, updatedAt: Date.now() });
      n++;
    }
    return n;
  });
}

/** Remet une fiche supprimée par erreur (bouton « Annuler »). */
export async function restoreCard(c: Card): Promise<void> {
  await db.cards.put({ ...c, updatedAt: Date.now() });
}
