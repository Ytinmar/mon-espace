import { ChevronLeft, ChevronRight, Lightbulb } from 'lucide-react';
import { useMemo, useState } from 'react';
import { saveJournal } from '../../data/actions';
import { useFocusSessions, useJournalEntry } from '../../data/hooks';
import type { DayKey, JournalEntry } from '../../data/types';
import { addDays, diffDays, formatDuration, formatLong } from '../../domain/dates';
import { ENERGIES, emptyEntry, linesOf, MOODS } from '../../domain/journal';
import { activityByDay, completions, logsByHabit, summarize, type StatsInput } from '../../domain/stats';
import { occurrencesOn } from '../../domain/tasks';
import { AutoText, SaveStatus, Scale, useAutosave } from './JournalBits';

export function JournalEditor(props: { date: DayKey; today: DayKey; input?: StatsInput; onDate: (d: DayKey) => void }) {
  const entry = useJournalEntry(props.date);
  const prev = useJournalEntry(addDays(props.date, -1));
  const intentions = prev ? linesOf(prev.intentions) : [];
  const isToday = props.date === props.today;

  return (
    <div className="card jcard">
      <div className="jhead">
        <button className="icon-btn" aria-label="Jour précédent" onClick={() => props.onDate(addDays(props.date, -1))}>
          <ChevronLeft size={20} />
        </button>
        <div className="grow" style={{ textAlign: 'center' }}>
          <div className="eyebrow">{ago(props.date, props.today)}</div>
          <h2 className="jdate">{formatLong(props.date)}</h2>
        </div>
        <button className="icon-btn" aria-label="Jour suivant" disabled={isToday} onClick={() => props.onDate(addDays(props.date, 1))}>
          <ChevronRight size={20} />
        </button>
      </div>

      <DaySummary date={props.date} today={props.today} input={props.input} />

      {intentions.length > 0 && (
        <div className="jintent">
          <div className="jlabel row" style={{ gap: 6 }}>
            <Lightbulb size={15} /> {isToday ? "Tes intentions d'hier pour aujourd'hui" : 'Intentions prévues la veille'}
          </div>
          <ul>
            {intentions.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      )}

      {entry === undefined ? null : <EntryForm key={props.date} initial={entry && entry.date === props.date ? entry : emptyEntry(props.date)} isToday={isToday} />}
    </div>
  );
}

function EntryForm(props: { initial: JournalEntry; isToday: boolean }) {
  const [e, setE] = useState(props.initial);
  const [dirty, setDirty] = useState(false);
  const status = useAutosave(e, dirty, saveJournal);
  const set = (patch: Partial<JournalEntry>) => {
    setE((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  };
  return (
    <div className="jform">
      <div className="jscales">
        <Scale label="Ma journée" labels={MOODS} value={e.mood} onChange={(v) => set({ mood: v })} kind="faces" />
        <Scale label="Mon énergie" labels={ENERGIES} value={e.energy} onChange={(v) => set({ energy: v })} kind="bars" />
      </div>
      <AutoText label="Bilan de la journée" value={e.summary} onChange={(v) => set({ summary: v })} placeholder={props.isToday ? "Comment s'est passée ta journée ?" : 'Comment s’était passée cette journée ?'} minRows={3} />
      <div className="jgrid">
        <AutoText label="Réussites" hint="une par ligne" value={e.wins} onChange={(v) => set({ wins: v })} placeholder="Ce que tu as accompli, même petit" />
        <AutoText label="Difficultés" hint="une par ligne" value={e.difficulties} onChange={(v) => set({ difficulties: v })} placeholder="Ce qui a coincé, et pourquoi" />
      </div>
      <AutoText
        label="Intentions pour demain"
        hint="une par ligne"
        value={e.intentions}
        onChange={(v) => set({ intentions: v })}
        placeholder="Elles s'afficheront demain sur l'accueil"
      />
      <AutoText label="Notes libres" value={e.notes} onChange={(v) => set({ notes: v })} placeholder="Pensées, idées, ce que tu veux garder" minRows={3} />
      <div className="jfoot">
        <SaveStatus status={status} />
        <span className="faint small">Enregistrement automatique, uniquement sur cet appareil.</span>
      </div>
    </div>
  );
}

/** Ce qui s'est réellement passé ce jour-là, d'après ce qui a été coché. */
function DaySummary(props: { date: DayKey; today: DayKey; input?: StatsInput }) {
  const focus = useFocusSessions();
  const facts = useMemo(() => {
    if (!props.input) return null;
    const i = props.input;
    const act = activityByDay(completions(i.tasks), i.habits, i.logs);
    const s = summarize(i, props.date, props.date, act, logsByHabit(i.logs));
    const events = occurrencesOn(i.tasks, props.date).filter((o) => o.task.kind === 'event' && !o.abandoned).length;
    const out: string[] = [];
    if (s.tasksDone) out.push(`${s.tasksDone} tâche${s.tasksDone > 1 ? 's' : ''} terminée${s.tasksDone > 1 ? 's' : ''}`);
    if (s.habitExpected || s.habitsDone) out.push(`${s.habitsDone} habitude${s.habitsDone > 1 ? 's' : ''} réussie${s.habitsDone > 1 ? 's' : ''}`);
    if (events) out.push(`${events} événement${events > 1 ? 's' : ''}`);
    if (s.milestones) out.push(`${s.milestones} étape${s.milestones > 1 ? 's' : ''} d'objectif`);
    const focusMin = (focus ?? []).filter((f) => f.date === props.date).reduce((n, f) => n + f.minutes, 0);
    if (focusMin) out.push(`${formatDuration(focusMin)} de concentration`);
    if (s.xp) out.push(`+${s.xp} XP`);
    return out;
  }, [props.input, props.date, focus]);
  if (!facts) return null;
  return (
    <div className="jsummary">
      <span className="jlabel">{props.date === props.today ? "Ta journée en bref (jusqu'ici)" : 'Ta journée en bref'}</span>
      {facts.length ? (
        <div className="row wrap" style={{ gap: 6 }}>
          {facts.map((f) => (
            <span key={f} className="chip">
              {f}
            </span>
          ))}
        </div>
      ) : (
        <span className="small muted">Rien de coché ce jour-là.</span>
      )}
    </div>
  );
}

function ago(date: DayKey, today: DayKey): string {
  const n = diffDays(date, today);
  if (n === 0) return "Aujourd'hui";
  if (n === 1) return 'Hier';
  if (n < 30) return `Il y a ${n} jours`;
  if (n < 365) return `Il y a ${Math.round(n / 30)} mois`;
  return `Il y a plus d'un an`;
}
