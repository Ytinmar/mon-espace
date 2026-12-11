// Toutes les écritures passent par ce fichier : l'interface n'accède jamais directement à la base.
import { db } from './db';
import { DEFAULT_SETTINGS, defaultCategories } from './defaults';
import type { Category, DayKey, FocusOptions, FocusPreset, FocusSession, Goal, Habit, JournalEntry, Review, Settings, Task } from './types';
import { startOfWeek, todayKey } from '../domain/dates';
import { XP, capped } from '../domain/xp';
import { isDone, isWeekly, logMap, weekCount } from '../domain/habits';
import { goalProgress } from '../domain/goals';
import { entryHasWriting, isEntryEmpty, isReviewEmpty } from '../domain/journal';
import * as F from '../domain/focus';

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
      const merged: Settings = { ...DEFAULT_SETTINGS, ...s };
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
  await db.transaction('rw', db.categories, db.tasks, db.habits, async () => {
    await db.categories.delete(id);
    await db.tasks.where('categoryId').equals(id).modify({ categoryId: undefined });
    await db.habits.filter((h) => h.categoryId === id).modify({ categoryId: undefined });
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
  await db.transaction('rw', db.habits, db.habitLogs, db.xp, async () => {
    await db.habits.delete(id);
    await db.habitLogs.where('habitId').equals(id).delete();
    await db.xp.filter((e) => e.key.startsWith(`habit:${id}:`) || e.key.startsWith(`habitweek:${id}:`)).delete();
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
  await db.transaction('rw', [db.goals, db.goalSnapshots, db.tasks, db.xp], async () => {
    await db.goals.delete(id);
    await db.goalSnapshots.where('goalId').equals(id).delete();
    await db.tasks.where('goalId').equals(id).modify({ goalId: undefined });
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
  const timer = s.focusTimer ?? F.idleTimer(preset);
  const task = timer.taskId ? await db.tasks.get(timer.taskId) : undefined;
  return { s, preset, timer, task: task ? { title: task.title, categoryId: task.categoryId } : undefined };
}

async function recordFocusSession(session?: FocusSession) {
  if (!session) return;
  await db.focus.put(session);
  if (session.completed) await grantXp(`focus:${session.id}`, session.date, XP.focus, 'Séance de concentration');
}

export async function focusStart(): Promise<void> {
  const { timer } = await focusContext();
  await db.settings.update('main', { focusTimer: F.start(timer, Date.now()) });
}

export async function focusPause(): Promise<void> {
  const { timer } = await focusContext();
  await db.settings.update('main', { focusTimer: F.pause(timer, Date.now()) });
}

export async function focusSkip(): Promise<void> {
  await db.transaction('rw', db.settings, db.tasks, db.focus, db.xp, async () => {
    const { timer, preset, task } = await focusContext();
    const r = F.skip(timer, preset, Date.now(), task);
    await db.settings.update('main', { focusTimer: r.timer });
    await recordFocusSession(r.session);
  });
}

/** Arrête tout ; renvoie la séance gardée (si ≥ 1 min de concentration). */
export async function focusStop(): Promise<FocusSession | undefined> {
  return db.transaction('rw', db.settings, db.tasks, db.focus, db.xp, async () => {
    const { timer, preset, task } = await focusContext();
    const r = F.stop(timer, Date.now(), task);
    await db.settings.update('main', { focusTimer: F.idleTimer(preset, 'work', 0, timer.taskId) });
    await recordFocusSession(r.session);
    return r.session;
  });
}

/**
 * Termine la phase si son heure de fin est passée. Sûr à appeler souvent et de plusieurs endroits :
 * la vérification et l'écriture se font dans une même transaction.
 */
export async function focusCompleteIfDue(): Promise<{ finished: F.Step['timer']['phase']; next: F.Step['timer'] } | null> {
  return db.transaction('rw', db.settings, db.tasks, db.focus, db.xp, async () => {
    const { s, timer, preset, task } = await focusContext();
    if (!s.focusTimer || !timer.running || !timer.endAt || timer.endAt > Date.now()) return null;
    const r = F.complete(timer, preset, Date.now(), s.focusOptions.autoStart, task);
    await db.settings.update('main', { focusTimer: r.timer });
    await recordFocusSession(r.session);
    return { finished: timer.phase, next: r.timer };
  });
}

export async function focusSetTask(taskId: string | undefined): Promise<void> {
  const { timer } = await focusContext();
  await db.settings.update('main', { focusTimer: { ...timer, taskId } });
}

/** Changer de préréglage (seulement à l'arrêt) : la série repart de zéro. */
export async function focusSetPreset(id: string): Promise<void> {
  const s = await db.settings.get('main');
  const p = s?.focusPresets.find((x) => x.id === id);
  if (!s || !p || s.focusTimer?.running) return;
  await db.settings.update('main', { focusPresetId: id, focusTimer: F.idleTimer(p, 'work', 0, s.focusTimer?.taskId) });
}

export async function saveFocusPreset(p: FocusPreset): Promise<void> {
  const s = await db.settings.get('main');
  if (!s) return;
  const exists = s.focusPresets.some((x) => x.id === p.id);
  const presets = exists ? s.focusPresets.map((x) => (x.id === p.id ? p : x)) : [...s.focusPresets, p];
  const patch: Partial<Settings> = { focusPresets: presets, focusPresetId: p.id };
  // le minuteur à l'arrêt prend les nouvelles durées
  if (!s.focusTimer?.running && !s.focusTimer?.phaseStartedAt) patch.focusTimer = F.idleTimer(p, s.focusTimer?.phase ?? 'work', s.focusTimer?.cycle ?? 0, s.focusTimer?.taskId);
  await db.settings.update('main', patch);
}

export async function deleteFocusPreset(id: string): Promise<void> {
  const s = await db.settings.get('main');
  if (!s || s.focusPresets.length <= 1) return;
  const presets = s.focusPresets.filter((x) => x.id !== id);
  const patch: Partial<Settings> = { focusPresets: presets };
  if (s.focusPresetId === id) {
    patch.focusPresetId = presets[0].id;
    if (!s.focusTimer?.running) patch.focusTimer = F.idleTimer(presets[0], 'work', 0, s.focusTimer?.taskId);
  }
  await db.settings.update('main', patch);
}

export async function updateFocusOptions(patch: Partial<FocusOptions>): Promise<void> {
  const s = await db.settings.get('main');
  if (s) await db.settings.update('main', { focusOptions: { ...s.focusOptions, ...patch } });
}

export async function deleteFocusSession(id: string): Promise<void> {
  await db.focus.delete(id);
  await revokeXp(`focus:${id}`);
}
