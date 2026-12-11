import { BarChart3, CalendarDays, NotebookPen, LayoutDashboard, Settings as SettingsIcon, Sparkles, Target, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSettings } from './data/hooks';
import { GoalsPage } from './features/goals/GoalsPage';
import { HabitsPage } from './features/habits/HabitsPage';
import { JournalPage } from './features/journal/JournalPage';
import { PlanningPage } from './features/planning/PlanningPage';
import { StatsPage } from './features/stats/StatsPage';
import { TaskSheetsProvider } from './features/planning/TaskSheets';
import { SettingsPage } from './features/settings/SettingsPage';
import { TodayPage } from './features/today/TodayPage';
import { applyTheme } from './theme/theme';
import { ToastProvider } from './ui/components';
import { UpdateBanner } from './ui/UpdateBanner';

type Route = 'today' | 'planning' | 'habits' | 'goals' | 'stats' | 'journal' | 'settings';

const NAV: { route: Route; label: string; short: string; icon: LucideIcon }[] = [
  { route: 'today', label: "Aujourd'hui", short: 'Accueil', icon: LayoutDashboard },
  { route: 'planning', label: 'Planning', short: 'Planning', icon: CalendarDays },
  { route: 'habits', label: 'Habitudes', short: 'Habitudes', icon: Sparkles },
  { route: 'goals', label: 'Objectifs', short: 'Objectifs', icon: Target },
  { route: 'stats', label: 'Statistiques', short: 'Stats', icon: BarChart3 },
  { route: 'journal', label: 'Journal', short: 'Journal', icon: NotebookPen },
  { route: 'settings', label: 'Réglages', short: 'Réglages', icon: SettingsIcon },
];

const readRoute = (): Route => {
  // « #journal/bilans » → page journal (la suite précise la section)
  const h = window.location.hash.replace('#', '').split('/')[0];
  return (NAV.some((n) => n.route === h) ? h : 'today') as Route;
};

export function App() {
  const [route, setRoute] = useState<Route>(readRoute);
  const settings = useSettings();

  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    applyTheme(settings);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme(settings);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings.theme, settings.accent, settings.secondary]);

  const go = (r: string) => {
    window.location.hash = r;
    document.querySelector('.main')?.scrollTo({ top: 0 });
  };

  return (
    <ToastProvider>
      <TaskSheetsProvider>
        <div className="app">
          <nav className="nav" aria-label="Navigation principale">
            <div className="nav-brand">
              <span className="logo">
                <Sparkles size={17} />
              </span>
              <span>Mon espace</span>
            </div>
            {NAV.slice(0, 6).map((n) => (
              <NavItem key={n.route} item={n} active={route === n.route} onClick={() => go(n.route)} />
            ))}
            <div className="nav-spacer" />
            <NavItem item={NAV[6]} active={route === 'settings'} onClick={() => go('settings')} className="nav-settings" />
          </nav>
          <main className="main">
            <UpdateBanner />
            {route === 'today' && <TodayPage onNavigate={go} />}
            {route === 'planning' && <PlanningPage />}
            {route === 'habits' && <HabitsPage />}
            {route === 'goals' && <GoalsPage />}
            {route === 'stats' && <StatsPage />}
            {route === 'journal' && <JournalPage />}
            {route === 'settings' && <SettingsPage />}
          </main>
        </div>
      </TaskSheetsProvider>
    </ToastProvider>
  );
}

function NavItem({ item, active, onClick, className }: { item: (typeof NAV)[number]; active: boolean; onClick: () => void; className?: string }) {
  const Icon = item.icon;
  return (
    <a
      href={`#${item.route}`}
      className={`nav-item ${active ? 'active' : ''} ${className ?? ''}`}
      aria-current={active ? 'page' : undefined}
      onClick={(e) => {
        e.preventDefault();
        onClick();
      }}
    >
      <Icon size={22} strokeWidth={active ? 2.2 : 1.8} />
      <span className="label-long">{item.label}</span>
      <span className="label-short">{item.short}</span>
    </a>
  );
}
