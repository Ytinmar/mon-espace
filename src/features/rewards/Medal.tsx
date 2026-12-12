import {
  BookOpen,
  CalendarCheck,
  CheckCheck,
  Flame,
  Flower2,
  FolderCheck,
  Hourglass,
  LayoutGrid,
  NotebookPen,
  RotateCcw,
  Sparkles,
  Sprout,
  Star,
  Sunrise,
  Target,
  Timer,
  ClipboardCheck,
  CalendarDays,
  Lock,
  type LucideIcon,
} from 'lucide-react';
import type { BadgeIcon } from '../../domain/badges';

export const BADGE_ICONS: Record<BadgeIcon, LucideIcon> = {
  tasks: CheckCheck,
  habits: Sparkles,
  streak: Flame,
  focus: Timer,
  garden: Sprout,
  journal: NotebookPen,
  reviews: ClipboardCheck,
  goals: Target,
  projects: FolderCheck,
  notes: BookOpen,
  active: CalendarDays,
  level: Star,
  'perfect-week': CalendarCheck,
  'long-focus': Hourglass,
  'full-garden': Flower2,
  early: Sunrise,
  comeback: RotateCcw,
  'all-rounder': LayoutGrid,
};

/** Médaille ronde, teintée selon le palier ; grise et cadenassée tant qu'elle n'est pas obtenue. */
export function Medal(props: { icon: BadgeIcon; color?: string; size?: number; locked?: boolean; label?: string }) {
  const Icon = BADGE_ICONS[props.icon];
  const size = props.size ?? 56;
  return (
    <span
      className={`medal ${props.locked ? 'locked' : ''}`}
      style={{ ['--m' as string]: props.color ?? 'var(--ink-3)', width: size, height: size }}
      role={props.label ? 'img' : undefined}
      aria-label={props.label}
      aria-hidden={props.label ? undefined : true}
    >
      <Icon size={Math.round(size * 0.42)} strokeWidth={2} />
      {props.locked && (
        <span className="medal-lock">
          <Lock size={Math.max(10, Math.round(size * 0.2))} />
        </span>
      )}
    </span>
  );
}
