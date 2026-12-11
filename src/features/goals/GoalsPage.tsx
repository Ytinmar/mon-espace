import { ChevronDown, Flag, Plus, Target } from 'lucide-react';
import { useState } from 'react';
import { newGoal } from '../../data/actions';
import { useCategoryMap, useGoals, useTasks, useToday } from '../../data/hooks';
import type { Goal } from '../../data/types';
import { addMonths, formatDayMonth } from '../../domain/dates';
import { daysLeftLabel, goalPace, goalProgress } from '../../domain/goals';
import { Bar, Empty } from '../../ui/components';
import { GoalDetail, PaceBadge } from './GoalDetail';
import { GoalEditor } from './GoalEditor';
import './goals.css';

function templates(today: string): Partial<Goal>[] {
  const endOfYear = today.slice(0, 4) + '-12-31';
  return [
    { title: 'Valider mon semestre', categoryId: 'cat-1', color: '#2f6fed', deadline: addMonths(today, 5) },
    { title: 'Lire 12 livres', categoryId: 'cat-3', color: '#9b4dca', progressMode: 'numeric', current: 0, target: 12, unit: 'livres', deadline: endOfYear },
    {
      title: 'Courir 10 km',
      categoryId: 'cat-2',
      color: '#e8603c',
      deadline: addMonths(today, 3),
      milestones: ['3 km sans m’arrêter', '5 km', '7 km', '10 km'].map((t, i) => ({ id: `m${i}`, title: t, done: false })),
    },
    { title: 'Mieux dormir', categoryId: 'cat-4', color: '#3f8f6b', progressMode: 'manual', manualProgress: 0 },
  ];
}

/** Classe les objectifs actifs : date limite la plus proche d'abord, puis sans date. */
export function sortActive(goals: Goal[]): Goal[] {
  return goals
    .filter((g) => g.status === 'active')
    .sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.order - b.order);
}

export function GoalsPage() {
  const goals = useGoals();
  const tasks = useTasks();
  const today = useToday();
  const cats = useCategoryMap();
  const [filter, setFilter] = useState<string>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ goal: Goal; isNew: boolean } | null>(null);
  const [showDone, setShowDone] = useState(false);

  if (!goals || !tasks) return null;
  const inFilter = (g: Goal) => filter === 'all' || g.categoryId === filter;
  const active = sortActive(goals).filter(inFilter);
  const achieved = goals.filter((g) => g.status === 'achieved' && inFilter(g)).sort((a, b) => (b.achievedAt ?? 0) - (a.achievedAt ?? 0));
  const abandoned = goals.filter((g) => g.status === 'abandoned' && inFilter(g));
  const usedCats = [...new Set(goals.map((g) => g.categoryId).filter(Boolean))] as string[];
  const open = goals.find((g) => g.id === openId);
  const allActive = goals.filter((g) => g.status === 'active');
  const avg = allActive.length ? allActive.reduce((s, g) => s + goalProgress(g, tasks).value, 0) / allActive.length : 0;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Objectifs</div>
          <h1>Tes objectifs</h1>
          {goals.length > 0 && (
            <p className="sub">
              {allActive.length} en cours{allActive.length > 0 && ` · ${Math.round(avg * 100)} % de progression moyenne`} · {goals.filter((g) => g.status === 'achieved').length} atteint
              {goals.filter((g) => g.status === 'achieved').length > 1 ? 's' : ''}
            </p>
          )}
        </div>
        <button className="btn primary" onClick={() => setEditing({ goal: newGoal(), isNew: true })}>
          <Plus size={18} /> Objectif
        </button>
      </div>

      {usedCats.length > 1 && (
        <div className="row wrap" style={{ marginBottom: 16 }}>
          <button className={`chip filter-chip ${filter === 'all' ? 'tinted' : ''}`} style={{ ['--c' as string]: 'var(--accent)' }} onClick={() => setFilter('all')}>
            Toutes
          </button>
          {usedCats.map((id) => {
            const c = cats.get(id);
            if (!c) return null;
            return (
              <button key={id} className={`chip filter-chip ${filter === id ? 'tinted' : ''}`} style={{ ['--c' as string]: c.color }} onClick={() => setFilter(id)}>
                <span className="dot" style={{ ['--c' as string]: c.color }} /> {c.name}
              </button>
            );
          })}
        </div>
      )}

      {goals.length === 0 ? (
        <div className="card">
          <Empty icon={<Target size={28} />} title="Aucun objectif pour l'instant" text="Un objectif se découpe en étapes, peut avoir une date limite et se relier à tes tâches et habitudes." />
          <div className="row wrap" style={{ justifyContent: 'center', paddingBottom: 12 }}>
            {templates(today).map((t) => (
              <button key={t.title} className="btn small suggestion" onClick={() => setEditing({ goal: newGoal({ ...t, milestones: (t.milestones ?? []).map((m) => ({ ...m, id: crypto.randomUUID?.() ?? m.id })) }), isNew: true })}>
                <span className="dot" style={{ ['--c' as string]: t.color }} /> {t.title}
              </button>
            ))}
          </div>
        </div>
      ) : active.length === 0 ? (
        <div className="card">
          <Empty icon={<Flag size={26} />} title="Aucun objectif en cours" text={filter === 'all' ? 'Crée un nouvel objectif pour avancer.' : 'Aucun objectif en cours dans cette catégorie.'} />
        </div>
      ) : (
        <div className="goal-grid">
          {active.map((g) => (
            <GoalCard key={g.id} goal={g} onOpen={() => setOpenId(g.id)} />
          ))}
        </div>
      )}

      {(achieved.length > 0 || abandoned.length > 0) && (
        <div style={{ marginTop: 20 }}>
          <button className="btn ghost" onClick={() => setShowDone(!showDone)}>
            <ChevronDown size={17} style={{ transform: showDone ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} />
            Objectifs atteints ({achieved.length}){abandoned.length > 0 && ` et mis de côté (${abandoned.length})`}
          </button>
          {showDone && (
            <div className="card list" style={{ marginTop: 8 }}>
              {[...achieved, ...abandoned].map((g) => (
                <div key={g.id} className="list-item">
                  <span className="habit-swatch" style={{ background: g.color, width: 8, height: 28 }} />
                  <div className="body" onClick={() => setOpenId(g.id)} role="button" tabIndex={0}>
                    <div className="title">{g.title}</div>
                    <div className="meta">
                      {g.status === 'achieved' ? `Atteint le ${formatDayMonth(new Date(g.achievedAt ?? 0).toLocaleDateString('sv-SE'))}` : 'Mis de côté'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {open && !editing && <GoalDetail goal={open} onClose={() => setOpenId(null)} onEdit={() => setEditing({ goal: open, isNew: false })} />}
      {editing && (
        <GoalEditor
          key={editing.goal.id}
          goal={editing.goal}
          isNew={editing.isNew}
          onClose={() => setEditing(null)}
          onDeleted={() => setOpenId(null)}
        />
      )}
    </div>
  );
}

export function GoalCard({ goal: g, onOpen, compact }: { goal: Goal; onOpen: () => void; compact?: boolean }) {
  const tasks = useTasks() ?? [];
  const today = useToday();
  const cats = useCategoryMap();
  const p = goalProgress(g, tasks);
  const pace = goalPace(g, p.value, today);
  const cat = g.categoryId ? cats.get(g.categoryId) : undefined;
  const next = g.milestones.find((m) => !m.done);
  if (compact) {
    return (
      <div className="goal-mini" onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="title">{g.title}</span>
          <b className="small">{Math.round(p.value * 100)} %</b>
        </div>
        <Bar value={p.value} color={g.color} />
        <div className="meta">
          <span>{p.label}</span>
          {g.deadline && <span>· {daysLeftLabel(pace.daysLeft)}</span>}
          <PaceBadge status={pace.status === 'on-track' || pace.status === 'ahead' ? 'none' : pace.status} label={pace.label} />
        </div>
      </div>
    );
  }
  return (
    <div className="card goal-card" style={{ ['--c' as string]: g.color }} onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <div>
          {cat && <div className="goal-cat">{cat.name}</div>}
          <h2 className="goal-title">{g.title}</h2>
        </div>
        <span className="goal-pct">{Math.round(p.value * 100)} %</span>
      </div>
      <Bar value={p.value} color={g.color} />
      <p className="small muted">{p.label}</p>
      {next && <p className="small" style={{ marginTop: 6 }}>Prochaine étape : <b style={{ fontWeight: 600 }}>{next.title}</b></p>}
      <div className="row wrap" style={{ marginTop: 'auto', paddingTop: 10, gap: 8 }}>
        {g.deadline ? <span className="small muted">Échéance {formatDayMonth(g.deadline)} · {daysLeftLabel(pace.daysLeft)}</span> : <span className="small faint">Sans date limite</span>}
        <PaceBadge status={pace.status} label={pace.label} />
      </div>
    </div>
  );
}
