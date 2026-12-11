import { useState } from 'react';
import { deleteHabit, saveHabit } from '../../data/actions';
import { useCategories } from '../../data/hooks';
import type { Habit } from '../../data/types';
import { ColorPicker, ConfirmButton, DaysPicker, Segmented, Sheet, useToast } from '../../ui/components';

type FreqKind = Habit['schedule']['kind'];

export function HabitEditor(props: { habit: Habit; isNew: boolean; onClose: () => void }) {
  const [h, setH] = useState<Habit>(props.habit);
  const categories = useCategories();
  const toast = useToast();
  const set = (patch: Partial<Habit>) => setH((prev) => ({ ...prev, ...patch }));

  const schedOk = h.schedule.kind !== 'days' || h.schedule.days.length > 0;
  const valid = h.name.trim().length > 0 && h.target > 0 && schedOk;

  async function save() {
    if (!valid) return;
    await saveHabit(h.type === 'check' ? { ...h, target: 1, unit: undefined } : h);
    toast(props.isNew ? 'Habitude créée' : 'Habitude enregistrée');
    props.onClose();
  }

  const setFreq = (kind: FreqKind) => {
    if (kind === 'daily') set({ schedule: { kind } });
    if (kind === 'days') set({ schedule: { kind, days: h.schedule.kind === 'days' ? h.schedule.days : [0, 2, 4] } });
    if (kind === 'weekly') set({ schedule: { kind, times: h.schedule.kind === 'weekly' ? h.schedule.times : 3 } });
  };

  return (
    <Sheet
      title={props.isNew ? 'Nouvelle habitude' : "Modifier l'habitude"}
      onClose={props.onClose}
      footer={
        <>
          {props.isNew ? (
            <span />
          ) : (
            <ConfirmButton
              label="Supprimer"
              confirmLabel="Supprimer avec l'historique ?"
              onConfirm={async () => {
                await deleteHabit(h.id);
                toast('Habitude supprimée');
                props.onClose();
              }}
            />
          )}
          <div className="row">
            <button className="btn" onClick={props.onClose}>Annuler</button>
            <button className="btn primary" disabled={!valid} onClick={save}>{props.isNew ? 'Créer' : 'Enregistrer'}</button>
          </div>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input className="input title-input" placeholder="Ex. Lire, Boire de l'eau…" value={h.name} autoFocus={props.isNew} onChange={(e) => set({ name: e.target.value })} aria-label="Nom" />
        <div className="field" style={{ marginTop: 8 }}>
          <label>Description (facultatif)</label>
          <input className="input" value={h.description ?? ''} onChange={(e) => set({ description: e.target.value || undefined })} placeholder="Pourquoi cette habitude ?" />
        </div>

        <div className="field">
          <label>Type</label>
          <Segmented
            label="Type"
            value={h.type}
            onChange={(type) => set(type === 'count' ? { type, target: h.target > 1 ? h.target : 30, unit: h.unit ?? 'min' } : { type })}
            options={[
              { value: 'check', label: 'Validation simple' },
              { value: 'count', label: 'Objectif chiffré' },
            ]}
          />
        </div>
        {h.type === 'count' && (
          <div className="field-row">
            <div className="field">
              <label>Objectif par jour</label>
              <input type="number" inputMode="decimal" min={0.1} step="any" className="input" value={h.target} onChange={(e) => set({ target: Number(e.target.value) })} />
            </div>
            <div className="field">
              <label>Unité</label>
              <input className="input" value={h.unit ?? ''} placeholder="min, pages, ml…" onChange={(e) => set({ unit: e.target.value || undefined })} />
            </div>
          </div>
        )}

        <div className="field">
          <label>Fréquence</label>
          <Segmented<FreqKind>
            label="Fréquence"
            value={h.schedule.kind}
            onChange={setFreq}
            options={[
              { value: 'daily', label: 'Chaque jour' },
              { value: 'days', label: 'Jours précis' },
              { value: 'weekly', label: 'X fois / semaine' },
            ]}
          />
        </div>
        {h.schedule.kind === 'days' && (
          <div className="field">
            <DaysPicker value={h.schedule.days} onChange={(days) => set({ schedule: { kind: 'days', days } })} />
            {!schedOk && <span className="small" style={{ color: 'var(--danger)' }}>Choisis au moins un jour.</span>}
          </div>
        )}
        {h.schedule.kind === 'weekly' && (
          <div className="field">
            <div className="row">
              <select className="select" style={{ maxWidth: 120 }} value={h.schedule.times} onChange={(e) => set({ schedule: { kind: 'weekly', times: Number(e.target.value) } })}>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>{n} fois</option>
                ))}
              </select>
              <span className="muted">par semaine, les jours de ton choix</span>
            </div>
          </div>
        )}

        <div className="field">
          <label>Couleur</label>
          <ColorPicker value={h.color} onChange={(color) => set({ color })} />
        </div>

        <div className="field">
          <label>Catégorie</label>
          <div className="row wrap">
            <button type="button" className={`chip ${!h.categoryId ? 'tinted' : ''}`} style={{ ['--c' as string]: 'var(--ink-2)', minHeight: 32, border: 0 }} onClick={() => set({ categoryId: undefined })}>
              Aucune
            </button>
            {categories.map((c) => (
              <button type="button" key={c.id} className={`chip ${h.categoryId === c.id ? 'tinted' : ''}`} style={{ ['--c' as string]: c.color, minHeight: 32, border: 0 }} onClick={() => set({ categoryId: c.id })}>
                <span className="dot" style={{ ['--c' as string]: c.color }} /> {c.name}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label>Commence le</label>
          <input type="date" className="input" style={{ maxWidth: 200 }} value={h.startDate} onChange={(e) => e.target.value && set({ startDate: e.target.value })} />
          <span className="small faint">Aucun jour avant cette date n'est compté.</span>
        </div>

        {!props.isNew && (
          <div className="toggle-row">
            <span>
              <b style={{ fontWeight: 600 }}>Archiver</b>
              <span className="muted small" style={{ display: 'block' }}>Masque l'habitude sans effacer son historique</span>
            </span>
            <input type="checkbox" className="switch" checked={h.archived} onChange={(e) => set({ archived: e.target.checked })} aria-label="Archiver" />
          </div>
        )}
      </form>
    </Sheet>
  );
}
