import { describe, expect, it } from 'vitest';
import type { Goal, Task } from '../data/types';
import { goalPace, goalProgress, historySeries } from './goals';

function goal(p: Partial<Goal>): Goal {
  return {
    id: 'g', title: 'G', color: '#000', startDate: '2026-12-01', progressMode: 'steps', milestones: [], habitIds: [],
    status: 'active', order: 0, createdAt: 0, updatedAt: 0, ...p,
  };
}
function task(p: Partial<Task>): Task {
  return {
    id: Math.random().toString(), kind: 'task', title: 'T', duration: 30, priority: 0, subtasks: [], status: 'todo',
    doneDates: [], skipDates: [], postponedCount: 0, createdAt: 0, updatedAt: 0, goalId: 'g', ...p,
  };
}

describe('progression des objectifs', () => {
  it('étapes + tâches liées ; abandonnées et récurrentes exclues', () => {
    const g = goal({ milestones: [{ id: 'a', title: 'A', done: true }, { id: 'b', title: 'B', done: false }] });
    const tasks = [
      task({ status: 'done' }),
      task({}),
      task({ status: 'abandoned' }),
      task({ repeat: { freq: 'daily', interval: 1 }, date: '2026-12-01' }),
      task({ goalId: 'autre', status: 'done' }),
    ];
    const p = goalProgress(g, tasks);
    expect(p).toMatchObject({ done: 2, total: 4, value: 0.5 });
    expect(p.label).toBe('1/2 étapes · 1/2 tâches');
  });
  it('sans étape : 0 %', () => {
    expect(goalProgress(goal({}), []).value).toBe(0);
  });
  it('chiffré, plafonné à 100 %', () => {
    expect(goalProgress(goal({ progressMode: 'numeric', target: 12, current: 4, unit: 'livres' }), [])).toMatchObject({ label: '4 / 12 livres' });
    expect(goalProgress(goal({ progressMode: 'numeric', target: 10, current: 15 }), []).value).toBe(1);
  });
  it('manuel', () => {
    expect(goalProgress(goal({ progressMode: 'manual', manualProgress: 40 }), []).value).toBeCloseTo(0.4);
  });
});

describe('rythme', () => {
  const g = goal({ startDate: '2026-12-01', deadline: '2026-12-31' }); // 30 jours
  it('sans date limite', () => expect(goalPace(goal({}), 0.2, '2026-12-11').status).toBe('none'));
  it('dans les temps / en avance / en retard', () => {
    // le 16/12, la moitié du temps est écoulée
    expect(goalPace(g, 0.5, '2026-12-16').status).toBe('on-track');
    expect(goalPace(g, 0.7, '2026-12-16').status).toBe('ahead');
    expect(goalPace(g, 0.3, '2026-12-16')).toMatchObject({ status: 'behind', daysLeft: 15 });
  });
  it('date dépassée, sauf si atteint', () => {
    expect(goalPace(g, 0.9, '2027-01-02').status).toBe('overdue');
    expect(goalPace({ ...g, status: 'achieved' }, 0.9, '2027-01-02').status).toBe('ahead');
  });
});

describe('historique', () => {
  it('ajoute la valeur du jour et trie', () => {
    const s = historySeries(
      [{ id: 'g:2026-12-05', goalId: 'g', date: '2026-12-05', progress: 0.2 }, { id: 'g:2026-12-02', goalId: 'g', date: '2026-12-02', progress: 0.1 }],
      0.5,
      '2026-12-11',
    );
    expect(s.map((x) => x.date)).toEqual(['2026-12-02', '2026-12-05', '2026-12-11']);
    expect(s[2].value).toBe(0.5);
  });
});
