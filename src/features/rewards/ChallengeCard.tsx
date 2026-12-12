import { Check, Flag, RotateCcw, Trophy } from 'lucide-react';
import { newChallenge, saveChallenge, setChallengeAbandoned, toggleChallengeDay } from '../../data/actions';
import { useToday } from '../../data/hooks';
import type { Challenge } from '../../data/types';
import { KIND_INFO, challengeDays, challengeXp, progressText, type ChallengeProgress } from '../../domain/challenges';
import { addDays, formatDayMonth, range, WEEKDAYS_ABBR, weekday } from '../../domain/dates';
import { Bar, useToast } from '../../ui/components';

const STATE_LABELS = {
  upcoming: 'À venir',
  active: 'En cours',
  success: 'Réussi',
  missed: 'Terminé',
  abandoned: 'Abandonné',
} as const;

function statusLine(c: Challenge, p: ChallengeProgress, today: string): string {
  switch (p.state) {
    case 'success':
      return `Réussi le ${formatDayMonth(p.reachedOn!)} · +${challengeXp(c)} XP`;
    case 'upcoming':
      return `Commence le ${formatDayMonth(c.start)} · ${challengeDays(c)} jours`;
    case 'missed':
      return `Terminé le ${formatDayMonth(c.end)} sans atteindre l'objectif. Ce n'est pas grave : tu peux le relancer.`;
    case 'abandoned':
      return 'Mis de côté';
    default: {
      const left = p.daysLeft === 1 ? "Dernier jour aujourd'hui" : `Encore ${p.daysLeft} jours`;
      if (!p.stillPossible) return `${left} · objectif hors de portée : tu peux le modifier ou le mettre de côté`;
      return c.end === today ? left : `${left} (jusqu'au ${formatDayMonth(c.end)})`;
    }
  }
}

export function ChallengeCard(props: { c: Challenge; p: ChallengeProgress; compact?: boolean; onOpen: () => void }) {
  const { c, p } = props;
  const today = useToday();
  const toast = useToast();
  const perDay = KIND_INFO[c.kind].perDay;
  const running = p.state === 'active' || (p.state === 'success' && today <= c.end && today >= c.start);
  const checkedToday = c.checks.includes(today);
  const days = challengeDays(c);
  const strip = perDay && days <= 31 && p.state !== 'upcoming';

  return (
    <div className={`ch-card state-${p.state} ${props.compact ? 'compact' : ''}`} style={{ ['--c' as string]: c.color }}>
      <div className="ch-top">
        <button className="ch-main" onClick={props.onOpen}>
          <span className="ch-icon">{p.state === 'success' ? <Trophy size={18} /> : <Flag size={18} />}</span>
          <span className="body">
            <span className="title">{c.title}</span>
            <span className="meta">{statusLine(c, p, today)}</span>
          </span>
        </button>
        {c.kind === 'manual' && running && (
          <button
            className={`ch-check ${checkedToday ? 'on' : ''}`}
            aria-pressed={checkedToday}
            onClick={() => toggleChallengeDay(c, today)}
          >
            <Check size={16} /> {props.compact ? (checkedToday ? 'Fait' : 'Cocher') : checkedToday ? "Fait aujourd'hui" : "Aujourd'hui ?"}
          </button>
        )}
        {!props.compact && c.kind !== 'manual' && <span className={`chip ch-state`}>{STATE_LABELS[p.state]}</span>}
      </div>

      <div className="ch-progress">
        <Bar value={p.ratio} color={p.state === 'missed' || p.state === 'abandoned' ? 'var(--ink-3)' : c.color} />
        <span className="small muted">{progressText(c, p.value)}</span>
      </div>

      {strip && !props.compact && (
        <div className="ch-strip" role="list" aria-label="Jours du défi">
          {range(c.start, c.end).map((d) => {
            const done = (p.daily.get(d) ?? 0) > 0;
            const future = d > today;
            const canToggle = c.kind === 'manual' && !future && (running || p.state === 'missed');
            const label = `${WEEKDAYS_ABBR[weekday(d)]} ${formatDayMonth(d)} : ${done ? 'réussi' : future ? 'à venir' : d === today ? "aujourd'hui" : 'pas fait'}`;
            return (
              <button
                key={d}
                role="listitem"
                className={`ch-day ${done ? 'done' : ''} ${future ? 'future' : ''} ${d === today ? 'today' : ''}`}
                title={label}
                aria-label={label}
                disabled={!canToggle}
                onClick={() => canToggle && toggleChallengeDay(c, d)}
              />
            );
          })}
        </div>
      )}

      {!props.compact && (
        <div className="ch-actions">
          {(p.state === 'active' || p.state === 'upcoming') && (
            <button
              className="btn ghost small"
              onClick={async () => {
                await setChallengeAbandoned(c, true);
                toast('Défi mis de côté');
              }}
            >
              Mettre de côté
            </button>
          )}
          {p.state === 'abandoned' && today <= c.end && (
            <button className="btn ghost small" onClick={() => setChallengeAbandoned(c, false)}>
              Reprendre
            </button>
          )}
          {(p.state === 'missed' || p.state === 'abandoned' || (p.state === 'success' && today > c.end)) && (
            <button
              className="btn ghost small"
              onClick={async () => {
                const start = today;
                await saveChallenge({ ...newChallenge(), kind: c.kind, title: c.title, habitId: c.habitId, categoryId: c.categoryId, target: c.target, color: c.color, start, end: addDays(start, days - 1) });
                toast('Défi relancé à partir d’aujourd’hui');
              }}
            >
              <RotateCcw size={15} /> Relancer
            </button>
          )}
        </div>
      )}
    </div>
  );
}
