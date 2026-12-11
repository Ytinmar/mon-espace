import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { deleteGoal, saveGoal, uid } from '../../data/actions';
import { useCategories, useHabits } from '../../data/hooks';
import type { Goal, GoalProgressMode } from '../../data/types';
import { ColorPicker, ConfirmButton, Segmented, Sheet, useToast } from '../../ui/components';

export function GoalEditor(props: { goal: Goal; isNew: boolean; onClose: () => void; onDeleted?: () => void }) {
  const [g, setG] = useState<Goal>(props.goal);
  const [newStep, setNewStep] = useState('');
  const [colorTouched, setColorTouched] = useState(!props.isNew); // nouvel objectif : prend la couleur de sa catégorie
  const categories = useCategories();
  const habits = useHabits() ?? [];
  const toast = useToast();
  const set = (patch: Partial<Goal>) => setG((prev) => ({ ...prev, ...patch }));

  const valid = g.title.trim().length > 0 && (g.progressMode !== 'numeric' || (g.target ?? 0) > 0) && (!g.deadline || g.deadline >= g.startDate);

  async function save() {
    if (!valid) return;
    const goal = { ...g };
    if (newStep.trim()) goal.milestones = [...goal.milestones, { id: uid(), title: newStep.trim(), done: false }];
    goal.milestones = goal.milestones.filter((m) => m.title.trim());
    await saveGoal(goal);
    toast(props.isNew ? 'Objectif créé' : 'Objectif enregistré');
    props.onClose();
  }

  const addStep = () => {
    if (!newStep.trim()) return;
    set({ milestones: [...g.milestones, { id: uid(), title: newStep.trim(), done: false }] });
    setNewStep('');
  };

  return (
    <Sheet
      title={props.isNew ? 'Nouvel objectif' : "Modifier l'objectif"}
      onClose={props.onClose}
      footer={
        <>
          {props.isNew ? (
            <span />
          ) : (
            <ConfirmButton
              label="Supprimer"
              confirmLabel="Supprimer l'objectif ?"
              onConfirm={async () => {
                await deleteGoal(g.id);
                toast('Objectif supprimé (les tâches liées sont conservées)');
                props.onDeleted?.();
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
        <input className="input title-input" placeholder="Ex. Valider mon semestre, Lire 12 livres…" value={g.title} autoFocus={props.isNew} onChange={(e) => set({ title: e.target.value })} aria-label="Titre" />
        <div className="field" style={{ marginTop: 8 }}>
          <label>Description (facultatif)</label>
          <textarea className="textarea" style={{ minHeight: 64 }} value={g.description ?? ''} onChange={(e) => set({ description: e.target.value || undefined })} placeholder="Pourquoi cet objectif compte pour toi" />
        </div>

        <div className="field">
          <label>Catégorie</label>
          <div className="row wrap">
            <button type="button" className={`chip ${!g.categoryId ? 'tinted' : ''}`} style={{ ['--c' as string]: 'var(--ink-2)', minHeight: 32, border: 0 }} onClick={() => set({ categoryId: undefined })}>
              Aucune
            </button>
            {categories.map((c) => (
              <button type="button" key={c.id} className={`chip ${g.categoryId === c.id ? 'tinted' : ''}`} style={{ ['--c' as string]: c.color, minHeight: 32, border: 0 }} onClick={() => set({ categoryId: c.id, color: colorTouched ? g.color : c.color })}>
                <span className="dot" style={{ ['--c' as string]: c.color }} /> {c.name}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label>Couleur</label>
          <ColorPicker value={g.color} onChange={(color) => { setColorTouched(true); set({ color }); }} />
        </div>

        <div className="field-row">
          <div className="field">
            <label>Début</label>
            <input type="date" className="input" value={g.startDate} onChange={(e) => e.target.value && set({ startDate: e.target.value })} />
          </div>
          <div className="field">
            <label>Date limite (facultatif)</label>
            <div className="row">
              <input type="date" className="input" min={g.startDate} value={g.deadline ?? ''} onChange={(e) => set({ deadline: e.target.value || undefined })} />
              {g.deadline && (
                <button type="button" className="icon-btn" aria-label="Retirer la date limite" onClick={() => set({ deadline: undefined })}>
                  <Trash2 size={17} />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="field">
          <label>Comment mesurer la progression ?</label>
          <Segmented<GoalProgressMode>
            label="Mode de progression"
            value={g.progressMode}
            onChange={(progressMode) => set({ progressMode, target: g.target ?? (progressMode === 'numeric' ? 10 : undefined), current: g.current ?? 0 })}
            options={[
              { value: 'steps', label: 'Étapes et tâches' },
              { value: 'numeric', label: 'Valeur chiffrée' },
              { value: 'manual', label: 'Pourcentage' },
            ]}
          />
          <span className="small faint">
            {g.progressMode === 'steps' && 'La progression = étapes cochées + tâches liées terminées.'}
            {g.progressMode === 'numeric' && 'Ex. 4 livres lus sur 12, 7 km courus sur 10.'}
            {g.progressMode === 'manual' && 'Tu indiques toi-même où tu en es.'}
          </span>
        </div>

        {g.progressMode === 'numeric' && (
          <div className="field-row">
            <div className="field">
              <label>Actuellement</label>
              <input type="number" inputMode="decimal" min={0} step="any" className="input" value={g.current ?? 0} onChange={(e) => set({ current: Number(e.target.value) })} />
            </div>
            <div className="field">
              <label>Cible</label>
              <input type="number" inputMode="decimal" min={0.1} step="any" className="input" value={g.target ?? ''} onChange={(e) => set({ target: Number(e.target.value) })} />
            </div>
            <div className="field">
              <label>Unité</label>
              <input className="input" value={g.unit ?? ''} placeholder="livres, km, €…" onChange={(e) => set({ unit: e.target.value || undefined })} />
            </div>
          </div>
        )}
        {g.progressMode === 'manual' && (
          <div className="field">
            <label>Progression : {Math.round(g.manualProgress ?? 0)} %</label>
            <input type="range" min={0} max={100} step={5} value={g.manualProgress ?? 0} onChange={(e) => set({ manualProgress: Number(e.target.value) })} style={{ accentColor: g.color }} />
          </div>
        )}

        <div className="field">
          <label>Étapes intermédiaires {g.progressMode !== 'steps' && <span className="faint">(repères, sans effet sur le %)</span>}</label>
          <div className="list">
            {g.milestones.map((m, i) => (
              <div key={m.id} className="row" style={{ minHeight: 42 }}>
                <span className="faint small" style={{ width: 18, textAlign: 'right' }}>{i + 1}.</span>
                <input className="input grow" style={{ minHeight: 38, padding: '6px 10px' }} value={m.title} onChange={(e) => set({ milestones: g.milestones.map((x) => (x.id === m.id ? { ...x, title: e.target.value } : x)) })} aria-label={`Étape ${i + 1}`} />
                <input type="date" className="input" style={{ width: 150, minHeight: 38, padding: '6px 8px' }} value={m.dueDate ?? ''} onChange={(e) => set({ milestones: g.milestones.map((x) => (x.id === m.id ? { ...x, dueDate: e.target.value || undefined } : x)) })} aria-label="Date de l'étape (facultatif)" />
                <button type="button" className="icon-btn" aria-label="Retirer l'étape" onClick={() => set({ milestones: g.milestones.filter((x) => x.id !== m.id) })}>
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
            <div className="row" style={{ minHeight: 42 }}>
              <Plus size={18} className="faint" style={{ width: 18 }} />
              <input
                className="input grow"
                style={{ minHeight: 38, padding: '6px 10px' }}
                placeholder="Ajouter une étape"
                value={newStep}
                onChange={(e) => setNewStep(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addStep();
                  }
                }}
              />
              <button type="button" className="btn small" disabled={!newStep.trim()} onClick={addStep}>Ajouter</button>
            </div>
          </div>
        </div>

        {habits.length > 0 && (
          <div className="field">
            <label>Habitudes liées</label>
            <div className="row wrap">
              {habits.map((h) => {
                const on = g.habitIds.includes(h.id);
                return (
                  <button
                    type="button"
                    key={h.id}
                    className={`chip ${on ? 'tinted' : ''}`}
                    style={{ ['--c' as string]: h.color, minHeight: 32, border: 0 }}
                    aria-pressed={on}
                    onClick={() => set({ habitIds: on ? g.habitIds.filter((x) => x !== h.id) : [...g.habitIds, h.id] })}
                  >
                    <span className="dot" style={{ ['--c' as string]: h.color }} /> {h.name}
                  </button>
                );
              })}
            </div>
            <span className="small faint">Leur régularité s'affiche dans la fiche de l'objectif.</span>
          </div>
        )}
        {!props.isNew && <p className="small faint">Pour lier une tâche, ouvre-la et choisis cet objectif, ou utilise « Ajouter une tâche liée » dans la fiche.</p>}
      </form>
    </Sheet>
  );
}
