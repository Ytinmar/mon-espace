import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { markBadgesSeen, syncChallengeXp } from '../../data/actions';
import { db } from '../../data/db';
import { useToday } from '../../data/hooks';
import type { Challenge } from '../../data/types';
import { computeBadges, type BadgeReport } from '../../domain/badges';
import { challengeProgress, challengeXp, type ChallengeProgress } from '../../domain/challenges';
import { useToast } from '../../ui/components';

export interface Rewards {
  badges: BadgeReport;
  challenges: { c: Challenge; p: ChallengeProgress }[];
  totalXp: number;
}

const Ctx = createContext<Rewards | undefined>(undefined);

/** Badges et défis calculés une seule fois pour toute l'app (undefined pendant le chargement). */
export const useRewards = () => useContext(Ctx);

/**
 * Calcule badges et défis à partir des données réelles, et :
 * - annonce les nouveaux badges (une seule fois chacun) ;
 * - accorde ou retire l'XP des défis selon leur état réel.
 */
export function RewardsProvider({ children }: { children: ReactNode }) {
  const today = useToday();
  const toast = useToast();
  const data = useLiveQuery(async () => {
    const [settings, tasks, habits, logs, xp, goals, journal, reviews, focus, projects, notes, challenges] = await Promise.all([
      db.settings.get('main'),
      db.tasks.toArray(),
      db.habits.toArray(),
      db.habitLogs.toArray(),
      db.xp.toArray(),
      db.goals.toArray(),
      db.journal.toArray(),
      db.reviews.toArray(),
      db.focus.toArray(),
      db.projects.toArray(),
      db.notes.toArray(),
      db.challenges.toArray(),
    ]);
    return { settings, tasks, habits, logs, xp, goals, journal, reviews, focus, projects, notes, challenges };
  }, []);

  const value = useMemo<(Rewards & { seen?: string[]; xpKeys: Set<string> }) | undefined>(() => {
    if (!data?.settings) return undefined;
    const restDates = new Set(data.settings.restDates);
    const badges = computeBadges({ ...data, restDates, today });
    const cd = { tasks: data.tasks, habits: data.habits, logs: data.logs, journal: data.journal, focus: data.focus, restDates, today };
    const challenges = data.challenges.map((c) => ({ c, p: challengeProgress(c, cd) }));
    const totalXp = data.xp.reduce((s, e) => s + e.amount, 0);
    return { badges, challenges, totalXp, seen: data.settings.badgesSeen, xpKeys: new Set(data.xp.map((e) => e.key)) };
  }, [data, today]);

  // ---- annonces : une file pour ne pas écraser un message par le suivant ----
  const queue = useRef<string[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const say = (msg: string) => {
    queue.current.push(msg);
    if (timer.current !== undefined) return;
    const next = () => {
      const m = queue.current.shift();
      if (!m) {
        timer.current = undefined;
        return;
      }
      toast(m);
      timer.current = window.setTimeout(next, 2900);
    };
    next();
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const announced = useRef(new Set<string>());
  const syncing = useRef(false);

  useEffect(() => {
    if (!value) return;
    // badges
    const ids = value.badges.earned.map((e) => e.id);
    if (value.seen === undefined) {
      if (!announced.current.has('__init')) {
        announced.current.add('__init');
        ids.forEach((id) => announced.current.add(id));
        void markBadgesSeen(ids);
        if (ids.length) say(`Badges et défis sont arrivés : tu as déjà ${ids.length} badge${ids.length > 1 ? 's' : ''} grâce à ce que tu as fait.`);
      }
    } else {
      const seen = new Set(value.seen);
      const fresh = value.badges.earned.filter((e) => !seen.has(e.id) && !announced.current.has(e.id));
      if (fresh.length) {
        fresh.forEach((e) => announced.current.add(e.id));
        void markBadgesSeen(fresh.map((e) => e.id));
        if (fresh.length === 1) say(`Nouveau badge : ${fresh[0].name} — ${fresh[0].label}`);
        else say(`${fresh.length} nouveaux badges obtenus : va les voir dans Badges et défis.`);
      }
    }
    // XP des défis
    const mismatch = value.challenges.filter(({ c, p }) => !!p.reachedOn !== value.xpKeys.has(`challenge:${c.id}`));
    if (mismatch.length && !syncing.current) {
      syncing.current = true;
      syncChallengeXp(mismatch.map(({ c, p }) => ({ c, reachedOn: p.reachedOn, xp: challengeXp(c) })))
        .then((won) => won.forEach((c) => say(`Défi réussi : ${c.title} (+${challengeXp(c)} XP)`)))
        .finally(() => (syncing.current = false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const pub = useMemo(() => (value ? { badges: value.badges, challenges: value.challenges, totalXp: value.totalXp } : undefined), [value]);
  return <Ctx.Provider value={pub}>{children}</Ctx.Provider>;
}
