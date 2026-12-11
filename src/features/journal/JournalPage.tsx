import { ChevronLeft, ChevronRight, ClipboardList, FileDown, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { saveFile } from '../../data/backup';
import { useGoals, useHabitLogs, useHabits, useJournal, useReviews, useSettings, useTasks, useToday, useXpEvents } from '../../data/hooks';
import type { DayKey, JournalEntry, ReviewKind } from '../../data/types';
import { addMonths, daysInMonth, formatDayMonth, formatMonth, formatShort, fromKey, startOfMonth, todayKey, weekday, WEEKDAYS_SHORT } from '../../domain/dates';
import { isEntryEmpty, JOURNAL_TEXT_FIELDS, matches, MOODS, periodTitle, RATINGS, suggestedPeriods, toMarkdown } from '../../domain/journal';
import { pct, type StatsInput } from '../../domain/stats';
import { Empty, Segmented, useToast } from '../../ui/components';
import '../stats/stats.css';
import { JournalEditor } from './JournalEditor';
import { MoodIcon } from './JournalBits';
import { ReviewView } from './ReviewView';
import './journal.css';

type Tab = 'journal' | 'reviews';

/** Toutes les données nécessaires aux chiffres (journée en bref, bilans). */
function useStatsInput(today: DayKey): StatsInput | undefined {
  const tasks = useTasks();
  const habits = useHabits(true);
  const logs = useHabitLogs();
  const xp = useXpEvents();
  const goals = useGoals();
  const settings = useSettings();
  const rest = useMemo(() => new Set(settings.restDates), [settings.restDates]);
  return useMemo(
    () => (tasks && habits && logs && xp && goals ? { tasks, habits, logs, xp, goals, restDates: rest, today } : undefined),
    [tasks, habits, logs, xp, goals, rest, today],
  );
}

export function JournalPage() {
  const today = useToday();
  const [tab, setTabState] = useState<Tab>(() => (window.location.hash.startsWith('#journal/bilans') ? 'reviews' : 'journal'));
  const [date, setDate] = useState<DayKey>(today);
  const [open, setOpen] = useState<{ kind: ReviewKind; from: DayKey; to: DayKey } | null>(null);
  const input = useStatsInput(today);
  const setTab = (t: Tab) => {
    setTabState(t);
    history.replaceState(null, '', t === 'reviews' ? '#journal/bilans' : '#journal');
  };

  if (open && input) {
    return (
      <div className="page journal-page">
        <ReviewView {...open} today={today} input={input} onBack={() => setOpen(null)} />
      </div>
    );
  }

  return (
    <div className="page journal-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Journal</div>
          <h1>{tab === 'journal' ? 'Ton journal' : 'Tes bilans'}</h1>
          <p className="sub">{tab === 'journal' ? 'Une page par jour, rien que pour toi.' : 'Prendre du recul chaque semaine et chaque mois.'}</p>
        </div>
        <Segmented
          value={tab}
          options={[
            { value: 'journal', label: 'Journal' },
            { value: 'reviews', label: 'Bilans' },
          ]}
          onChange={setTab}
          label="Section"
        />
      </div>
      {tab === 'journal' ? (
        <div className="jlayout">
          <JournalEditor date={date} today={today} input={input} onDate={setDate} />
          <JournalSide date={date} today={today} onDate={setDate} />
        </div>
      ) : (
        <ReviewsList today={today} input={input} onOpen={setOpen} />
      )}
    </div>
  );
}

function JournalSide(props: { date: DayKey; today: DayKey; onDate: (d: DayKey) => void }) {
  const entries = useJournal();
  const reviews = useReviews();
  const toast = useToast();
  const [month, setMonth] = useState(startOfMonth(props.date));
  const [query, setQuery] = useState('');
  useEffect(() => setMonth(startOfMonth(props.date)), [props.date]);
  if (!entries || !reviews) return null;
  const real = entries.filter((e) => !isEntryEmpty(e));
  const byDate = new Map(real.map((e) => [e.date, e]));
  const list = query.trim() ? real.filter((e) => matches(e, query)) : real.slice(0, 6);

  const pick = (d: DayKey) => {
    props.onDate(d);
    setMonth(startOfMonth(d));
    document.querySelector('.main')?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const exportMd = async () => {
    const file = new File([toMarkdown(entries, reviews)], `mon-journal-${todayKey()}.md`, { type: 'text/markdown' });
    const r = await saveFile(file, 'Mon journal');
    if (r !== 'cancelled') toast(r === 'shared' ? 'Journal exporté' : 'Fichier téléchargé');
  };

  const first = weekday(month);
  const n = daysInMonth(month);
  const cells: (DayKey | null)[] = [...Array(first).fill(null), ...Array.from({ length: n }, (_, i) => `${month.slice(0, 8)}${String(i + 1).padStart(2, '0')}`)];
  const monthCount = real.filter((e) => e.date.startsWith(month.slice(0, 7))).length;

  return (
    <div className="jside">
      <div className="card">
        <div className="card-head">
          <button className="icon-btn" aria-label="Mois précédent" onClick={() => setMonth(addMonths(month, -1))}>
            <ChevronLeft size={18} />
          </button>
          <h2 style={{ fontSize: 15 }}>{formatMonth(month)}</h2>
          <button className="icon-btn" aria-label="Mois suivant" disabled={month >= startOfMonth(props.today)} onClick={() => setMonth(addMonths(month, 1))}>
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="jcal">
          {WEEKDAYS_SHORT.map((d, i) => (
            <span key={i} className="jcal-wd">
              {d}
            </span>
          ))}
          {cells.map((d, i) =>
            d === null ? (
              <span key={`x${i}`} />
            ) : (
              <button
                key={d}
                type="button"
                disabled={d > props.today}
                className={`jcal-day ${d === props.date ? 'sel' : ''} ${d === props.today ? 'today' : ''} ${byDate.has(d) ? 'has' : ''}`}
                aria-label={`${formatDayMonth(d)}${byDate.has(d) ? ' : entrée écrite' : ''}`}
                onClick={() => pick(d)}
              >
                {fromKey(d).getDate()}
              </button>
            ),
          )}
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>
          {monthCount ? `${monthCount} jour${monthCount > 1 ? 's' : ''} écrit${monthCount > 1 ? 's' : ''} ce mois-ci` : 'Aucune entrée ce mois-ci'}
        </p>
      </div>

      <div className="card">
        <div className="jsearch">
          <Search size={16} className="faint" />
          <input className="input" type="search" placeholder="Rechercher dans le journal" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="jlabel" style={{ marginTop: 12 }}>
          {query.trim() ? `${list.length} résultat${list.length > 1 ? 's' : ''}` : 'Entrées récentes'}
        </div>
        {list.length === 0 ? (
          <p className="small muted">{query.trim() ? 'Aucune entrée ne contient ce texte.' : "Tes entrées apparaîtront ici."}</p>
        ) : (
          <div className="list">
            {list.map((e) => (
              <button key={e.id} type="button" className={`jentry ${e.date === props.date ? 'sel' : ''}`} onClick={() => pick(e.date)}>
                <span className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                  <b>{formatShort(e.date)}</b>
                  {e.mood && (
                    <span className="row small muted" style={{ gap: 4 }}>
                      <MoodIcon mood={e.mood} size={15} /> {MOODS[e.mood - 1]}
                    </span>
                  )}
                </span>
                <span className="jexcerpt">{excerpt(e, query)}</span>
              </button>
            ))}
          </div>
        )}
        <button className="btn ghost small" style={{ marginTop: 10 }} onClick={exportMd} disabled={real.length + reviews.length === 0}>
          <FileDown size={16} /> Exporter le journal (Markdown)
        </button>
      </div>
    </div>
  );
}

function excerpt(e: JournalEntry, query: string): string {
  const q = query.trim().toLowerCase();
  const fields = JOURNAL_TEXT_FIELDS.map((f) => e[f].trim()).filter(Boolean);
  const text = (q && fields.find((f) => f.toLowerCase().includes(q))) || fields[0] || 'Humeur notée, sans texte';
  return text.replace(/\s+/g, ' ').slice(0, 110) + (text.length > 110 ? '…' : '');
}

function ReviewsList(props: { today: DayKey; input?: StatsInput; onOpen: (p: { kind: ReviewKind; from: DayKey; to: DayKey }) => void }) {
  const reviews = useReviews();
  const xp = useXpEvents();
  if (!reviews || !xp || !props.input) return null;
  const hadActivity = (from: DayKey, to: DayKey) => xp.some((e) => e.date >= from && e.date <= to);
  const todo = suggestedPeriods(props.today, reviews, hadActivity);
  return (
    <>
      <div className="section-title" style={{ marginTop: 0 }}>Bilans à faire</div>
      <div className="rgrid">
        {todo.map((p) => (
          <div key={p.kind + p.from} className={`card rtodo ${p.overdue ? 'overdue' : ''}`}>
            <span className="eyebrow">{p.label}</span>
            <b>{periodTitle(p.kind, p.from, p.to)}</b>
            <span className="small muted">
              {p.overdue ? 'Période terminée : bon moment pour faire le point.' : p.to > props.today ? 'En cours : tu peux commencer, et compléter plus tard.' : ''}
            </span>
            <button className={`btn small ${p.overdue ? 'primary' : ''}`} style={{ marginTop: 'auto', alignSelf: 'flex-start' }} onClick={() => props.onOpen(p)}>
              Faire le bilan
            </button>
          </div>
        ))}
      </div>

      <div className="section-title">Tes bilans</div>
      {reviews.length === 0 ? (
        <div className="card">
          <Empty
            icon={<ClipboardList size={26} />}
            title="Aucun bilan pour l'instant"
            text="Un bilan reprend automatiquement les chiffres réels de la période (tâches, habitudes, humeur…) et te laisse noter ce qui a marché, ce qui a coincé et tes priorités."
          />
        </div>
      ) : (
        <div className="card list">
          {reviews.map((r) => (
            <button key={r.id} type="button" className="list-item rrow" onClick={() => props.onOpen(r)}>
              <span className="rkind">{r.kind === 'week' ? 'Semaine' : 'Mois'}</span>
              <span className="body">
                <span className="title">{periodTitle(r.kind, r.from, r.to)}</span>
                <span className="meta">
                  {r.snapshot.tasksDone} tâche{r.snapshot.tasksDone > 1 ? 's' : ''}
                  {r.snapshot.habitRate !== null && ` · habitudes ${pct(r.snapshot.habitRate)}`}
                  {r.rating && ` · ${RATINGS[r.rating - 1].toLowerCase()}`}
                </span>
              </span>
              {r.rating && <MoodIcon mood={r.rating} size={20} />}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
