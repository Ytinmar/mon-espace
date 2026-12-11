import { describe, expect, it } from 'vitest';
import type { FocusPreset, FocusSession } from '../data/types';
import { complete, elapsedMs, focusSummary, formatClock, idleTimer, minutesByDay, nextPhase, pause, remainingMs, skip, start, stop } from './focus';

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
