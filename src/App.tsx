import { BarChart3, CalendarDays, Ellipsis, FolderKanban, GraduationCap, NotebookPen, Timer, LayoutDashboard, Settings as SettingsIcon, Sparkles, Target, Trophy, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSettings } from './data/hooks';
import { FocusEngine, FocusPill } from './features/focus/FocusEngine';
import { FocusZen } from './features/focus/FocusZen';
import { FocusPage } from './features/focus/FocusPage';
import { ExamsPage } from './features/exams/ExamsPage';
import { GoalsPage } from './features/goals/GoalsPage';
import { HabitsPage } from './features/habits/HabitsPage';
import { JournalPage } from './features/journal/JournalPage';
import { PlanningPage } from './features/planning/PlanningPage';
import { ProjectsPage } from './features/projects/ProjectsPage';
import { RewardsPage } from './features/rewards/RewardsPage';
import { RewardsProvider } from './features/rewards/RewardsProvider';
import { StatsPage } from './features/stats/StatsPage';
import { TaskSheetsProvider } from './features/planning/TaskSheets';
import { SettingsPage } from './features/settings/SettingsPage';
import { TodayPage } from './features/today/TodayPage';
import { applyTheme } from './theme/theme';
import { Sheet, ToastProvider } from './ui/components';
import { UpdateBanner } from './ui/UpdateBanner';

type Route = 'today' | 'planning' | 'habits' | 'goals' | 'projects' | 'exams' | 'stats' | 'journal' | 'focus' | 'rewards' | 'settings';

/** `phone` : présent dans la barre d'onglets de l'iPhone (les autres sont dans « Plus »). */
const NAV: { route: Route; label: string; short: string; icon: LucideIcon; phone: boolean }[] = [
  { route: 'today', label: "Aujourd'hui", short: 'Accueil', icon: LayoutDashboard, phone: true },
  { route: 'planning', label: 'Planning', short: 'Planning', icon: CalendarDays, phone: true },
  { route: 'habits', label: 'Habitudes', short: 'Habitudes', icon: Sparkles, phone: true },
  { route: 'goals', label: 'Objectifs', short: 'Objectifs', icon: Target, phone: false },
  { route: 'projects', label: 'Projets et notes', short: 'Projets', icon: FolderKanban, phone: false },
  { route: 'exams', label: 'Examens et fiches', short: 'Révisions', icon: GraduationCap, phone: false },
  { route: 'focus', label: 'Concentration', short: 'Focus', icon: Timer, phone: true },
  { route: 'journal', label: 'Journal', short: 'Journal', icon: NotebookPen, phone: false },
  { route: 'stats', label: 'Statistiques', short: 'Stats', icon: BarChart3, phone: false },
  { route: 'rewards', label: 'Badges et défis', short: 'Défis', icon: Trophy, phone: false },
  { route: 'settings', label: 'Réglages', short: 'Réglages', icon: SettingsIcon, phone: false },
];

const readRoute = (): Route => {
  // « #journal/bilans » → page journal (la suite précise la section)
  const h = window.location.hash.replace('#', '').split('/')[0];
  return (NAV.some((n) => n.route === h) ? h : 'today') as Route;
};

export function App() {
  const [route, setRoute] = useState<Route>(readRoute);
  const [more, setMore] = useState(false);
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
      <RewardsProvider>
      <TaskSheetsProvider>
        <div className="app">
          <nav className="nav" aria-label="Navigation principale">
            <div className="nav-brand">
              <span className="logo">
                <Sparkles size={17} />
              </span>
              <span>Mon espace</span>
            </div>
            {NAV.filter((n) => n.route !== 'settings').map((n) => (
              <NavItem key={n.route} item={n} active={route === n.route} onClick={() => go(n.route)} className={n.phone ? '' : 'not-phone'} />
            ))}
            <div className="nav-spacer" />
            <NavItem item={NAV.find((n) => n.route === 'settings')!} active={route === 'settings'} onClick={() => go('settings')} className="not-phone" />
            <button className={`nav-item phone-only-flex ${!NAV.find((n) => n.route === route)?.phone ? 'active' : ''}`} onClick={() => setMore(true)}>
              <Ellipsis size={22} />
              <span className="label-short">Plus</span>
            </button>
          </nav>
          {more && (
            <Sheet title="Plus" onClose={() => setMore(false)}>
              <div className="more-grid">
                {NAV.filter((n) => !n.phone).map((n) => (
                  <button
                    key={n.route}
                    className={`more-item ${route === n.route ? 'active' : ''}`}
                    onClick={() => {
                      setMore(false);
                      go(n.route);
                    }}
                  >
                    <n.icon size={24} />
                    {n.label}
                  </button>
                ))}
              </div>
            </Sheet>
          )}
          <main className="main">
            <UpdateBanner />
            {route === 'today' && <TodayPage onNavigate={go} />}
            {route === 'planning' && <PlanningPage />}
            {route === 'habits' && <HabitsPage />}
            {route === 'goals' && <GoalsPage />}
            {route === 'projects' && <ProjectsPage />}
            {route === 'exams' && <ExamsPage />}
            {route === 'stats' && <StatsPage />}
            {route === 'journal' && <JournalPage />}
            {route === 'focus' && <FocusPage />}
            {route === 'rewards' && <RewardsPage />}
            {route === 'settings' && <SettingsPage />}
          </main>
          <FocusEngine />
          <FocusZen />
          {route !== 'focus' && <FocusPill onOpen={() => go('focus')} />}
        </div>
      </TaskSheetsProvider>
      </RewardsProvider>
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
