import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { deleteChallenge, newChallenge, saveChallenge } from '../../data/actions';
import { useCategories, useHabits, useSettings, useToday } from '../../data/hooks';
import type { Challenge, ChallengeKind } from '../../data/types';
import { CHALLENGE_TEMPLATES, KIND_INFO, challengeDays, challengeXp, periodText, suggestedHabitTarget, targetText, type ChallengeTemplate } from '../../domain/challenges';
import { addDays, diffDays, formatLong } from '../../domain/dates';
import { ColorPicker, ConfirmButton, Segmented, Sheet, useToast } from '../../ui/components';

const DURATIONS = [3, 7, 14, 21, 30];
const KIND_COLORS: Record<ChallengeKind, string> = {
  habit: '#3f8f6b',
  focus: '#0b8bb3',
  journal: '#9b4dca',
  tasks: '#2f6fed',
  perfect: '#f59f00',
  manual: '#e8603c',
};

function autoTitle(c: Challenge, habitName?: string): string {
  const days = challengeDays(c);
  const span = days === 7 ? 'en une semaine' : days % 7 === 0 ? `en ${days / 7} semaines` : `en ${days} jours`;
  switch (c.kind) {
    case 'habit':
      return habitName ? `${habitName} : ${c.target} jours` : 'Défi habitude';
    case 'focus':
      return `${targetText(c)} de concentration ${span}`;
    case 'tasks':
      return `${c.target} tâches ${span}`;
    case 'perfect':
      return `${c.target} journées parfaites ${span}`;
    case 'journal':
      return `${c.target} jours de journal ${span}`;
    default:
      return 'Défi libre';
  }
}

/** Création (avec choix d'un modèle) ou modification d'un défi. */
export function ChallengeEditor(props: { challenge?: Challenge; onClose: () => void }) {
  const isNew = !props.challenge;
  const [picked, setPicked] = useState<boolean>(!isNew);
  const [c, setC] = useState<Challenge>(props.challenge ?? newChallenge());
  const [targetTouched, setTargetTouched] = useState(!isNew);
  const [customDays, setCustomDays] = useState(!DURATIONS.includes(challengeDays(c)));
  const habits = (useHabits() ?? []).filter((h) => !h.archived);
  const categories = useCategories();
  const settings = useSettings();
  const today = useToday();
  const toast = useToast();
  const rest = useMemo(() => new Set(settings.restDates), [settings.restDates]);
  const started = !isNew && props.challenge!.start <= today;
  const habit = habits.find((h) => h.id === c.habitId);

  /** Met à jour, en recalculant l'objectif conseillé d'un défi « habitude » tant qu'il n'a pas été modifié. */
  const set = (patch: Partial<Challenge>, keepTarget = targetTouched) => {
    setC((prev) => {
      const next = { ...prev, ...patch };
      if (!keepTarget && next.kind === 'habit') {
        const h = habits.find((x) => x.id === next.habitId);
        if (h) next.target = suggestedHabitTarget(h, next.start, next.end, rest);
      }
      return next;
    });
  };

  const setDays = (n: number) => set({ end: addDays(c.start, Math.max(1, Math.min(365, n)) - 1) });

  function pick(t: ChallengeTemplate) {
    const start = today;
    const end = addDays(start, t.days - 1);
    const h = t.kind === 'habit' ? habits[0] : undefined;
    const target = t.target ?? (h ? suggestedHabitTarget(h, start, end, rest) : t.days);
    setC({ ...newChallenge(), kind: t.kind, title: t.title, start, end, target, habitId: h?.id, color: KIND_COLORS[t.kind] });
    setTargetTouched(false);
    setCustomDays(!DURATIONS.includes(t.days));
    setPicked(true);
  }

  const days = challengeDays(c);
  const perDay = KIND_INFO[c.kind].perDay;
  const valid =
    c.target > 0 &&
    c.end >= c.start &&
    (c.kind !== 'habit' || !!habit) &&
    (c.kind !== 'manual' || c.title.trim().length > 0) &&
    (!perDay || c.target <= days) &&
    (!isNew || c.start >= today);

  async function save() {
    if (!valid) return;
    const title = c.title.trim() || autoTitle(c, habit?.name);
    await saveChallenge({ ...c, title });
    toast(isNew ? 'Défi lancé. Bon courage !' : 'Défi enregistré');
    props.onClose();
  }

  if (!picked) {
    return (
      <Sheet title="Nouveau défi" onClose={props.onClose}>
        <p className="muted small" style={{ marginBottom: 12 }}>
          Un défi est un petit challenge limité dans le temps. Il se remplit tout seul à partir de ce que tu coches dans l'app (sauf le défi libre, que tu coches toi-même).
        </p>
        <div className="list">
          {CHALLENGE_TEMPLATES.filter((t) => t.kind !== 'habit' || habits.length > 0).map((t, i) => (
            <button key={i} className="list-item tpl-item" onClick={() => pick(t)}>
              <span className="tpl-dot" style={{ background: KIND_COLORS[t.kind] }} />
              <span className="body">
                <span className="title">{t.title || (t.kind === 'habit' ? '30 jours d’une habitude' : 'Défi libre')}</span>
                <span className="meta">{t.hint ?? KIND_INFO[t.kind].text}</span>
              </span>
              <ChevronRight size={18} className="faint" />
            </button>
          ))}
        </div>
        {habits.length === 0 && <p className="small faint" style={{ marginTop: 10 }}>Crée une habitude pour pouvoir lancer un défi sur une habitude.</p>}
      </Sheet>
    );
  }

  const unit = KIND_INFO[c.kind].unit(c.target);

  return (
    <Sheet
      title={isNew ? 'Nouveau défi' : 'Modifier le défi'}
      onClose={props.onClose}
      footer={
        <>
          {isNew ? (
            <button className="btn ghost" onClick={() => setPicked(false)}>Autres modèles</button>
          ) : (
            <ConfirmButton
              label="Supprimer"
              confirmLabel="Supprimer le défi ?"
              onConfirm={async () => {
                await deleteChallenge(c.id);
                toast('Défi supprimé');
                props.onClose();
              }}
            />
          )}
          <div className="row">
            <button className="btn" onClick={props.onClose}>Annuler</button>
            <button className="btn primary" disabled={!valid} onClick={save}>{isNew ? 'Lancer le défi' : 'Enregistrer'}</button>
          </div>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="eyebrow small">{KIND_INFO[c.kind].name}</div>
        <input
          className="input title-input"
          placeholder={c.kind === 'manual' ? 'Ex. Pas de réseaux sociaux après 22 h' : autoTitle(c, habit?.name)}
          value={c.title}
          autoFocus={isNew && c.kind === 'manual'}
          onChange={(e) => set({ title: e.target.value })}
          aria-label="Titre du défi"
        />
        {c.kind !== 'manual' && <p className="small faint" style={{ marginTop: -4, marginBottom: 12 }}>Laisse vide pour garder le titre proposé.</p>}

        {c.kind === 'habit' && (
          <div className="field">
            <label htmlFor="ch-habit">Habitude</label>
            <select id="ch-habit" className="select" value={c.habitId ?? ''} disabled={started} onChange={(e) => set({ habitId: e.target.value })}>
              {habits.map((h) => (
                <option key={h.id} value={h.id}>{h.name}</option>
              ))}
            </select>
          </div>
        )}
        {c.kind === 'tasks' && (
          <div className="field">
            <label htmlFor="ch-cat">Tâches comptées</label>
            <select id="ch-cat" className="select" value={c.categoryId ?? ''} onChange={(e) => set({ categoryId: e.target.value || undefined })}>
              <option value="">Toutes les tâches</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>Catégorie : {cat.name}</option>
              ))}
            </select>
          </div>
        )}

        <div className="field">
          <label>Durée</label>
          <div className="row wrap">
            <Segmented
              label="Durée"
              value={customDays ? 0 : days}
              options={[...DURATIONS.map((d) => ({ value: d, label: `${d} j` })), { value: 0, label: 'Autre' }]}
              onChange={(v) => {
                if (v === 0) setCustomDays(true);
                else {
                  setCustomDays(false);
                  setDays(v);
                }
              }}
            />
            {customDays && (
              <input className="input" type="number" min={1} max={365} style={{ width: 90 }} value={days} onChange={(e) => setDays(Number(e.target.value) || 1)} aria-label="Nombre de jours" />
            )}
          </div>
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="ch-start">Début</label>
            <input
              id="ch-start"
              className="input"
              type="date"
              value={c.start}
              min={isNew ? today : undefined}
              disabled={started}
              onChange={(e) => {
                if (!e.target.value) return;
                set({ start: e.target.value, end: addDays(e.target.value, days - 1) });
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="ch-target">Objectif{c.kind === 'focus' ? ' (heures)' : ` (${unit})`}</label>
            <input
              id="ch-target"
              className="input"
              type="number"
              min={c.kind === 'focus' ? 0.5 : 1}
              step={c.kind === 'focus' ? 0.5 : 1}
              max={perDay ? days : undefined}
              value={c.kind === 'focus' ? c.target / 60 : c.target}
              onChange={(e) => {
                const v = Number(e.target.value) || 0;
                setTargetTouched(true);
                set({ target: c.kind === 'focus' ? Math.round(v * 60) : Math.round(v) }, true);
              }}
            />
          </div>
        </div>
        {perDay && c.target > days && <p className="small" style={{ color: 'var(--danger)', marginTop: -6, marginBottom: 12 }}>Au maximum {days} {unit} sur {days} jours.</p>}
        {c.kind === 'habit' && habit && (
          <p className="small faint" style={{ marginTop: -6, marginBottom: 12 }}>
            {habit.name} est prévue {suggestedHabitTarget(habit, c.start, c.end, rest)} fois sur cette période (jours de repos exclus). Tu peux viser moins pour te laisser de la marge.
          </p>
        )}
        {c.kind === 'manual' && <p className="small faint" style={{ marginTop: -6, marginBottom: 12 }}>Tu pourras cocher chaque jour réussi depuis l'accueil ou la page des défis. Viser moins que le nombre de jours laisse de la place aux imprévus.</p>}
        {c.kind === 'perfect' && <p className="small faint" style={{ marginTop: -6, marginBottom: 12 }}>Une journée parfaite : toutes les habitudes prévues ce jour-là sont réussies. Les jours de repos et les jours sans habitude prévue ne comptent pas, ni en bien ni en mal.</p>}

        <div className="field">
          <label>Couleur</label>
          <ColorPicker value={c.color} onChange={(color) => set({ color })} />
        </div>

        <div className="ch-summary">
          <b>{targetText(c)}</b> {periodText(c)} ({diffDays(c.start, c.end) + 1} jours). Réussi, il rapporte <b>+{challengeXp(c)} XP</b>.
          {isNew && c.start > today && <> Il commence {formatLong(c.start).toLowerCase()}.</>}
        </div>
      </form>
    </Sheet>
  );
}
