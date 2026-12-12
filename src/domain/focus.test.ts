import { describe, expect, it } from 'vitest';
import type { FocusPreset, FocusSession, FocusTimer } from '../data/types';
import { complete, dueAt, elapsedMs, extraMs, focusSummary, formatClock, idleTimer, minutesByDay, nextPhase, OVERTIME_MAX_MS, pause, remainingMs, skip, start, stop, takeBreak } from './focus';

const P: FocusPreset = { id: 'p', name: 'Test', work: 25, short: 5, long: 15, cycles: 4 };
const MIN = 60_000;
const T0 = new Date(2026, 11, 10, 9, 0).getTime();

describe('minuteur', () => {
  it("se base sur l'heure de fin : juste même après une longue absence", () => {
    const t = start(idleTimer(P), T0);
    expect(remainingMs(t, T0 + 10 * MIN)).toBe(15 * MIN);
    expect(remainingMs(t, T0 + 3 * 60 * MIN)).toBe(0);
  });
  it('pause et reprise : le temps de pause ne compte pas', () => {
    let t = start(idleTimer(P), T0);
    t = pause(t, T0 + 10 * MIN);
    expect(t.remainingMs).toBe(15 * MIN);
    t = start(t, T0 + 30 * MIN); // 20 min de pause
    expect(t.endAt).toBe(T0 + 45 * MIN);
    expect(elapsedMs(t, T0 + 35 * MIN)).toBe(15 * MIN);
    expect(t.phaseStartedAt).toBe(T0);
  });
  it('enchaînement : pause longue après 4 séances', () => {
    expect(nextPhase(P, 'work', 0)).toEqual({ phase: 'short', cycle: 1 });
    expect(nextPhase(P, 'short', 1)).toEqual({ phase: 'work', cycle: 1 });
    expect(nextPhase(P, 'work', 3)).toEqual({ phase: 'long', cycle: 4 });
    expect(nextPhase(P, 'long', 4)).toEqual({ phase: 'work', cycle: 0 });
  });
  it('fin de séance : séance enregistrée, pause courte lancée si enchaînement auto', () => {
    const t = start(idleTimer(P, 'work', 0, 'task1'), T0);
    const r = complete(t, P, T0 + 25 * MIN, true, { title: 'Réviser' });
    expect(r.session).toMatchObject({ minutes: 25, plannedMin: 25, completed: true, taskId: 'task1', taskTitle: 'Réviser', date: '2026-12-10' });
    expect(r.timer).toMatchObject({ phase: 'short', cycle: 1, running: true, endAt: T0 + 30 * MIN, taskId: 'task1' });
  });
  it('fin constatée en retard (app fermée) : la suite ne démarre pas toute seule', () => {
    const t = start(idleTimer(P), T0);
    const r = complete(t, P, T0 + 2 * 60 * MIN, true);
    expect(r.session?.end).toBe(T0 + 25 * MIN); // la séance finit à l'heure prévue
    expect(r.timer.running).toBe(false);
  });
  it('les pauses ne sont pas enregistrées comme séances', () => {
    const t = start(idleTimer(P, 'short', 1), T0);
    expect(complete(t, P, T0 + 5 * MIN, false).session).toBeUndefined();
  });
  it('arrêt ou passage : séance partielle gardée seulement si ≥ 1 min', () => {
    const t = start(idleTimer(P), T0);
    expect(stop(t, T0 + 30_000).session).toBeUndefined();
    expect(stop(t, T0 + 12 * MIN).session).toMatchObject({ minutes: 12, completed: false });
    const s = skip(t, P, T0 + 8 * MIN);
    expect(s.session).toMatchObject({ minutes: 8, completed: false });
    expect(s.timer.phase).toBe('short');
  });
  it('affichage', () => {
    expect(formatClock(25 * MIN)).toBe('25:00');
    expect(formatClock(61_200)).toBe('01:02');
    expect(formatClock(400)).toBe('00:01');
  });
});

describe('statistiques de concentration', () => {
  const s = (date: string, minutes: number, completed = true, taskTitle?: string): FocusSession => ({ id: date + minutes, date, start: 0, end: 0, plannedMin: 25, minutes, completed, taskTitle, taskId: taskTitle });
  const list = [s('2026-12-08', 25, true, 'Droit'), s('2026-12-09', 25, true, 'Droit'), s('2026-12-09', 10, false, 'Anglais'), s('2026-12-10', 50, true)];
  it('résumé', () => {
    const r = focusSummary(list, '2026-12-04', '2026-12-10', '2026-12-10');
    expect(r).toMatchObject({ minutes: 110, sessions: 4, completed: 3, avgPerActiveDay: 37, streak: 3 });
    expect(r.topTask).toEqual({ title: 'Droit', minutes: 50 });
  });
  it("série : aujourd'hui sans séance ne casse rien", () => {
    expect(focusSummary(list, '2026-12-04', '2026-12-11', '2026-12-11').streak).toBe(3);
  });
  it('par jour', () => {
    const d = minutesByDay(list, '2026-12-08', '2026-12-10');
    expect(d.map((x) => x.minutes)).toEqual([25, 35, 50]);
  });
});

import { chronoTimer, CHRONO_MAX_MS, focusXp, formatElapsed, growth, leftApp, STRICT_GRACE_MS } from './focus';
import { grownMinutes, isUnlocked, nextUnlock, sessionStage, stageOf } from './plants';

describe('chronomètre', () => {
  it('compte le temps jusqu’à l’arrêt, pauses exclues', () => {
    let t = start(chronoTimer('task'), T0);
    t = pause(t, T0 + 20 * MIN);
    t = start(t, T0 + 30 * MIN);
    const r = stop(t, T0 + 45 * MIN, { title: 'Réviser' });
    expect(r.session).toMatchObject({ minutes: 35, completed: true, mode: 'chrono', taskTitle: 'Réviser', start: T0, end: T0 + 45 * MIN });
  });
  it('moins de 10 min : comptée mais pas « réussie » ; moins de 1 min : rien', () => {
    expect(stop(start(chronoTimer(), T0), T0 + 8 * MIN).session).toMatchObject({ minutes: 8, completed: false });
    expect(stop(start(chronoTimer(), T0), T0 + 40_000).session).toBeUndefined();
  });
  it('s’arrête tout seul au bout de 4 h', () => {
    const t = start(chronoTimer(), T0);
    expect(t.endAt).toBe(T0 + CHRONO_MAX_MS);
    const r = complete(t, P, T0 + 5 * 60 * MIN, false);
    expect(r.session).toMatchObject({ minutes: 240, completed: true, end: T0 + CHRONO_MAX_MS });
    expect(r.timer).toMatchObject({ mode: 'chrono', running: false, focusedMs: 0 });
  });
  it('affichage au-delà d’une heure', () => {
    expect(formatElapsed(65 * 1000)).toBe('01:05');
    expect(formatElapsed(62 * MIN + 5000)).toBe('1:02:05');
  });
  it('XP : 10 par tranche de 25 min, au moins 10', () => {
    expect(focusXp(12)).toBe(10);
    expect(focusXp(25)).toBe(10);
    expect(focusXp(50)).toBe(20);
    expect(focusXp(130)).toBe(50);
  });
});

describe('plante', () => {
  it('pousse avec la séance (25 min en chronomètre)', () => {
    const p = start(idleTimer(P), T0);
    expect(growth(p, T0 + 12.5 * MIN)).toBeCloseTo(0.5);
    const c = start(chronoTimer(), T0);
    expect(growth(c, T0 + 50 * MIN)).toBe(1);
    expect(growth(idleTimer(P, 'short'), T0)).toBe(0);
    expect([0, 0.1, 0.4, 0.8, 1].map(stageOf)).toEqual([0, 1, 2, 3, 4]);
  });
  it('taille de la plante obtenue', () => {
    const base = { id: 'x', date: '2026-12-10', start: 0, end: 0, plannedMin: 25 };
    expect(sessionStage({ ...base, minutes: 25, completed: true })).toBe(4);
    expect(sessionStage({ ...base, minutes: 10, completed: false })).toBe(2);
    expect(sessionStage({ ...base, minutes: 12, completed: true, mode: 'chrono' })).toBe(2);
    expect(sessionStage({ ...base, minutes: 60, completed: true, mode: 'chrono' })).toBe(4);
    expect(sessionStage({ ...base, minutes: 1, completed: false, withered: true })).toBe(1);
  });
  it('espèces débloquées avec le temps (les plantes fanées ne comptent pas)', () => {
    const base = { id: 'x', date: '2026-12-10', start: 0, end: 0, plannedMin: 25, completed: true };
    const min = grownMinutes([{ ...base, minutes: 100 }, { ...base, minutes: 30, withered: true }]);
    expect(min).toBe(100);
    expect(isUnlocked('oak', min)).toBe(true);
    expect(isUnlocked('fir', min)).toBe(false);
    expect(nextUnlock(min)).toEqual({ name: 'Sapin', left: 20 });
  });
});

describe('rester concentré', () => {
  const running = () => start(idleTimer(P), T0);
  it('revenir avant 10 s : rien ne change', () => {
    const r = leftApp(running(), T0 + 5 * MIN, T0 + 5 * MIN + STRICT_GRACE_MS);
    expect(r.withered).toBe(false);
  });
  it('partir plus longtemps : la plante fane, le temps fait reste compté sans réussite', () => {
    const r = leftApp(running(), T0 + 12 * MIN, T0 + 20 * MIN, { title: 'Droit' });
    expect(r.withered).toBe(true);
    expect(r.session).toMatchObject({ minutes: 12, completed: false, withered: true, end: T0 + 12 * MIN });
    expect(r.timer).toMatchObject({ running: false, phase: 'work', remainingMs: 25 * MIN, focusedMs: 0 });
  });
  it('la séance était déjà finie quand on est parti : pas de fanage', () => {
    expect(leftApp(running(), T0 + 24 * MIN + 55_000, T0 + 40 * MIN).withered).toBe(false);
  });
  it('en pause ou pendant une pause : pas concerné', () => {
    expect(leftApp(pause(running(), T0 + MIN), T0 + 2 * MIN, T0 + 30 * MIN).withered).toBe(false);
    expect(leftApp(start(idleTimer(P, 'short'), T0), T0 + MIN, T0 + 30 * MIN).withered).toBe(false);
  });
});

describe('temps en plus', () => {
  const P45: FocusPreset = { ...P, work: 45 };
  const go = (): FocusTimer => ({ ...start(idleTimer(P45, 'work', 0, 't1'), T0), overtime: true });
  it("ne s'arrête pas au temps prévu : 46 min comptées", () => {
    const t = go();
    expect(dueAt(t)).toBe(T0 + 45 * MIN + OVERTIME_MAX_MS);
    expect(remainingMs(t, T0 + 46 * MIN)).toBe(0);
    expect(extraMs(t, T0 + 46 * MIN)).toBe(MIN);
    const r = takeBreak(t, P45, T0 + 46 * MIN, { title: 'Réviser' });
    expect(r.session).toMatchObject({ minutes: 46, plannedMin: 45, completed: true });
    expect(r.timer).toMatchObject({ phase: 'short', running: true, endAt: T0 + 51 * MIN });
  });
  it('pause pendant le temps en plus : le compteur reprend où il était', () => {
    let t = go();
    t = pause(t, T0 + 50 * MIN);
    expect(elapsedMs(t, T0 + 60 * MIN)).toBe(50 * MIN);
    t = { ...start(t, T0 + 70 * MIN), overtime: true };
    expect(extraMs(t, T0 + 72 * MIN)).toBe(7 * MIN);
  });
  it('arrêter pendant le temps en plus : séance complète ; avant le temps prévu : incomplète', () => {
    expect(stop(go(), T0 + 50 * MIN).session).toMatchObject({ minutes: 50, completed: true });
    expect(stop(go(), T0 + 30 * MIN).session).toMatchObject({ minutes: 30, completed: false });
    expect(skip(go(), P45, T0 + 47 * MIN).session).toMatchObject({ minutes: 47, completed: true });
  });
  it('oubli : arrêt automatique 3 h après le temps prévu, sans lancer la pause', () => {
    const t = go();
    const r = complete(t, P45, dueAt(t)!, true);
    expect(r.session).toMatchObject({ minutes: 45 + 180, completed: true });
    expect(r.timer.running).toBe(false);
  });
  it("rester concentré : quitter l'app pendant le temps en plus arrête la séance au départ, sans faner", () => {
    const r = leftApp(go(), T0 + 48 * MIN, T0 + 70 * MIN, undefined, P45);
    expect(r).toMatchObject({ withered: false, ended: true });
    expect(r.session).toMatchObject({ minutes: 48, completed: true });
    expect(r.timer).toMatchObject({ phase: 'short', running: false });
    // avant le temps prévu : la plante fane comme avant
    expect(leftApp(go(), T0 + 20 * MIN, T0 + 40 * MIN, undefined, P45).withered).toBe(true);
  });
  it('sans temps en plus : comportement habituel', () => {
    const t = start(idleTimer(P45), T0);
    expect(dueAt(t)).toBe(T0 + 45 * MIN);
    expect(elapsedMs(t, T0 + 50 * MIN)).toBe(45 * MIN);
  });
});
