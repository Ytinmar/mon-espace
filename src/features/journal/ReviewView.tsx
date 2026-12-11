import { ChevronLeft, Flag, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { deleteReview, saveReview } from '../../data/actions';
import { useCategories, useFocusSessions, useJournal, useReviews } from '../../data/hooks';
import type { DayKey, Review, ReviewKind, ReviewSnapshot } from '../../data/types';
import { formatDayMonth, formatDuration, formatShort, toKey } from '../../domain/dates';
import { buildSnapshot, ENERGIES, linesOf, MOODS, newReview, periodTitle, previousReview, RATINGS, reviewId } from '../../domain/journal';
import { pct, type StatsInput } from '../../domain/stats';
import { Bar, ConfirmButton, useToast } from '../../ui/components';
import { AutoText, SaveStatus, Scale, useAutosave } from './JournalBits';

export function ReviewView(props: { kind: ReviewKind; from: DayKey; to: DayKey; today: DayKey; input: StatsInput; onBack: () => void }) {
  const reviews = useReviews();
  const entries = useJournal();
  const categories = useCategories();
  const focus = useFocusSessions();
  if (!reviews || !entries || !focus) return null;
  const existing = reviews.find((r) => r.id === reviewId(props.kind, props.from));
  const initial = existing ?? newReview(props.kind, props.from, props.to, buildSnapshot(props.input, entries, categories, props.from, props.to, focus));
  return <ReviewForm key={initial.id} initial={initial} isNew={!existing} reviews={reviews} {...props} />;
}

function ReviewForm(props: { initial: Review; isNew: boolean; reviews: Review[]; today: DayKey; input: StatsInput; onBack: () => void }) {
  const [r, setR] = useState(props.initial);
  const [dirty, setDirty] = useState(false);
  const status = useAutosave(r, dirty, saveReview);
  const entries = useJournal() ?? [];
  const categories = useCategories();
  const focus = useFocusSessions() ?? [];
  const toast = useToast();
  const set = (patch: Partial<Review>) => {
    setR((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  };
  const prev = previousReview(props.reviews, r);
  const prevPriorities = prev ? linesOf(prev.priorities) : [];
  const inProgress = r.to >= props.today;
  const saved = !props.isNew || dirty;

  // Ce que le journal contient sur la période (lu en direct : c'est ton propre texte)
  const notes = useMemo(() => {
    const inRange = entries.filter((e) => e.date >= r.from && e.date <= r.to).sort((a, b) => (a.date < b.date ? -1 : 1));
    return {
      wins: inRange.flatMap((e) => linesOf(e.wins).map((t) => ({ date: e.date, t }))),
      hard: inRange.flatMap((e) => linesOf(e.difficulties).map((t) => ({ date: e.date, t }))),
    };
  }, [entries, r.from, r.to]);

  const refresh = () => {
    set({ snapshot: buildSnapshot(props.input, entries, categories, r.from, r.to, focus) });
    toast('Chiffres actualisés');
  };

  return (
    <div className="review">
      <button className="btn ghost" style={{ marginLeft: -8 }} onClick={props.onBack}>
        <ChevronLeft size={18} /> Tous les bilans
      </button>
      <div className="page-head" style={{ marginTop: 4 }}>
        <div>
          <div className="eyebrow">{r.kind === 'week' ? 'Bilan de la semaine' : 'Bilan du mois'}</div>
          <h1>{periodTitle(r.kind, r.from, r.to)}</h1>
          <p className="sub">{inProgress ? `Période en cours, jusqu'au ${formatDayMonth(r.to)}` : `Du ${formatDayMonth(r.from)} au ${formatDayMonth(r.to)}`}</p>
        </div>
      </div>

      {prevPriorities.length > 0 && (
        <div className="card">
          <div className="card-head">
            <h2 className="row" style={{ gap: 6 }}>
              <Flag size={17} /> Ce que tu t'étais fixé
            </h2>
            <span className="small muted">{periodTitle(prev!.kind, prev!.from, prev!.to)}</span>
          </div>
          <ul className="jlist">
            {prevPriorities.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <h2>Les chiffres</h2>
          <button className="btn small" onClick={refresh}>
            <RefreshCw size={15} /> Actualiser
          </button>
        </div>
        <SnapshotView s={r.snapshot} />
        <p className="small faint" style={{ marginTop: 10 }}>
          {saved
            ? `Chiffres figés le ${formatShort(toKey(new Date(r.snapshot.computedAt))).toLowerCase()} à ${new Date(r.snapshot.computedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}. Ils ne changent plus, sauf si tu touches « Actualiser ».`
            : 'Chiffres calculés à l’instant ; ils seront figés dès que tu commenceras ton bilan.'}
        </p>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Dans ton journal</h2>
          <span className="small muted">
            {r.snapshot.journalDays} jour{r.snapshot.journalDays > 1 ? 's' : ''} écrit{r.snapshot.journalDays > 1 ? 's' : ''}
          </span>
        </div>
        {notes.wins.length + notes.hard.length === 0 ? (
          <p className="small muted">Aucune réussite ni difficulté notée dans le journal sur cette période.</p>
        ) : (
          <div className="jgrid">
            <NoteList title="Réussites" items={notes.wins} />
            <NoteList title="Difficultés" items={notes.hard} />
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Ton bilan</h2>
          <SaveStatus status={status} />
        </div>
        <Scale label={r.kind === 'week' ? 'Ma semaine' : 'Mon mois'} labels={RATINGS} value={r.rating} onChange={(v) => set({ rating: v })} kind="faces" />
        <AutoText label="Ce qui a bien marché" value={r.highlights} onChange={(v) => set({ highlights: v })} placeholder="Ce dont tu es fier ou fière, ce qui t'a aidé" />
        <AutoText label="Ce qui a été difficile" value={r.challenges} onChange={(v) => set({ challenges: v })} placeholder="Ce qui a freiné, ce qui t'a pris de l'énergie" />
        <AutoText label="Ce que j'en retiens" value={r.lessons} onChange={(v) => set({ lessons: v })} placeholder="Ce que tu changerais, ce que tu veux garder" />
        <AutoText
          label={r.kind === 'week' ? 'Mes priorités pour la semaine prochaine' : 'Mes priorités pour le mois prochain'}
          hint="une par ligne"
          value={r.priorities}
          onChange={(v) => set({ priorities: v })}
          placeholder="Elles te seront rappelées au prochain bilan"
        />
        {saved && (
          <div className="jfoot">
            <ConfirmButton
              className="btn small"
              label="Supprimer ce bilan"
              confirmLabel="Confirmer la suppression"
              onConfirm={async () => {
                await deleteReview(r.id);
                toast('Bilan supprimé');
                props.onBack();
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function NoteList(props: { title: string; items: { date: DayKey; t: string }[] }) {
  return (
    <div>
      <div className="jlabel">{props.title}</div>
      {props.items.length === 0 ? (
        <p className="small faint">Rien de noté.</p>
      ) : (
        <ul className="jlist">
          {props.items.map((x, i) => (
            <li key={i}>
              {x.t} <span className="faint small">· {formatDayMonth(x.date)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SnapshotView({ s }: { s: ReviewSnapshot }) {
  const tiles: { label: string; value: string; note?: string }[] = [
    { label: 'Tâches terminées', value: String(s.tasksDone) },
    { label: 'Tâches prévues réalisées', value: s.planned ? pct(s.plannedDone / s.planned) : '—', note: s.planned ? `${s.plannedDone} sur ${s.planned}` : 'aucune prévue' },
    { label: 'Réussite des habitudes', value: s.habitRate === null ? '—' : pct(s.habitRate) },
    { label: 'Jours actifs', value: `${s.activeDays}`, note: `sur ${s.days}` },
    { label: 'XP gagnés', value: String(s.xp) },
  ];
  if (s.focusMinutes) tiles.push({ label: 'Concentration', value: formatDuration(s.focusMinutes) });
  if (s.moodAvg !== null) tiles.push({ label: 'Humeur moyenne', value: MOODS[Math.round(s.moodAvg) - 1], note: `${fmt(s.moodAvg)} / 5` });
  if (s.energyAvg !== null) tiles.push({ label: 'Énergie moyenne', value: ENERGIES[Math.round(s.energyAvg) - 1], note: `${fmt(s.energyAvg)} / 5` });
  if (s.milestones || s.goalsAchieved) tiles.push({ label: "Étapes d'objectifs", value: String(s.milestones), note: s.goalsAchieved ? `${s.goalsAchieved} objectif${s.goalsAchieved > 1 ? 's' : ''} atteint${s.goalsAchieved > 1 ? 's' : ''}` : undefined });
  const maxTime = s.time[0]?.minutes ?? 1;
  return (
    <>
      <div className="rtiles">
        {tiles.map((t) => (
          <div key={t.label} className="stat-tile">
            <span>{t.label}</span>
            <b>{t.value}</b>
            {t.note && <span>{t.note}</span>}
          </div>
        ))}
      </div>
      {(s.habits.length > 0 || s.time.length > 0) && (
        <div className="jgrid" style={{ marginTop: 16 }}>
          {s.habits.length > 0 && (
            <div className="hstats">
              <div className="jlabel">Habitudes</div>
              {s.habits.map((h) => (
                <div key={h.name} className="hstat">
                  <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                    <span className="ellipsis">{h.name}</span>
                    <span>
                      <b>{h.rate === null ? '—' : pct(h.rate)}</b> <span className="small faint">{h.done}/{h.expected}</span>
                    </span>
                  </div>
                  <Bar value={h.rate ?? 0} color={h.color} />
                </div>
              ))}
            </div>
          )}
          {s.time.length > 0 && (
            <div className="hstats">
              <div className="jlabel">Temps par catégorie</div>
              {s.time.slice(0, 5).map((c) => (
                <div key={c.name} className="hstat">
                  <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                    <span className="ellipsis">{c.name}</span>
                    <b>{formatDuration(c.minutes)}</b>
                  </div>
                  <Bar value={c.minutes / maxTime} color={c.color} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

const fmt = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',');
