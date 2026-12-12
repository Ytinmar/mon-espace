import { useState } from 'react';
import { deleteExam, saveExam } from '../../data/actions';
import { useCategories } from '../../data/hooks';
import type { Exam } from '../../data/types';
import { formatDuration } from '../../domain/dates';
import { ColorPicker, ConfirmButton, Sheet, useToast } from '../../ui/components';

export function ExamEditor(props: { exam: Exam; isNew: boolean; onClose: () => void; onSaved?: (e: Exam) => void }) {
  const [e, setE] = useState<Exam>(props.exam);
  const cats = useCategories();
  const toast = useToast();
  const set = (patch: Partial<Exam>) => setE((x) => ({ ...x, ...patch }));
  const valid = e.subject.trim().length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(e.date);

  const save = async () => {
    if (!valid) return;
    const clean: Exam = { ...e, subject: e.subject.trim(), location: e.location?.trim() || undefined, notes: e.notes?.trim() || undefined, start: e.start || undefined };
    await saveExam(clean);
    toast(props.isNew ? 'Examen ajouté' : 'Examen enregistré');
    props.onClose();
    props.onSaved?.(clean);
  };

  return (
    <Sheet
      title={props.isNew ? 'Nouvel examen' : "Modifier l'examen"}
      onClose={props.onClose}
      footer={
        <>
          {props.isNew ? (
            <span />
          ) : (
            <ConfirmButton
              label="Supprimer"
              confirmLabel="Supprimer l'examen et son plan ?"
              onConfirm={async () => {
                await deleteExam(e.id);
                toast('Examen supprimé (les séances déjà faites restent dans l’historique)');
                props.onClose();
              }}
            />
          )}
          <div className="row">
            <button className="btn" onClick={props.onClose}>Annuler</button>
            <button className="btn primary" disabled={!valid} onClick={save}>
              {props.isNew ? 'Ajouter' : 'Enregistrer'}
            </button>
          </div>
        </>
      }
    >
      <form onSubmit={(ev) => { ev.preventDefault(); void save(); }}>
        <input className="input title-input" placeholder="Matière (ex. Droit civil)" aria-label="Matière" value={e.subject} autoFocus={props.isNew} onChange={(ev) => set({ subject: ev.target.value })} />
        <div className="field-row" style={{ marginTop: 14 }}>
          <div className="field">
            <label htmlFor="ex-date">Date</label>
            <input id="ex-date" type="date" className="input" value={e.date} onChange={(ev) => set({ date: ev.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="ex-start">Heure (facultatif)</label>
            <input id="ex-start" type="time" className="input" value={e.start ?? ''} onChange={(ev) => set({ start: ev.target.value || undefined })} />
          </div>
        </div>
        {e.start && (
          <div className="field">
            <label htmlFor="ex-duration">Durée de l'épreuve</label>
            <select id="ex-duration" className="select" value={e.duration ?? 120} onChange={(ev) => set({ duration: Number(ev.target.value) })}>
              {[30, 60, 90, 120, 180, 240, 300].map((m) => (
                <option key={m} value={m}>{formatDuration(m)}</option>
              ))}
            </select>
            <span className="small muted">Avec une heure, l'examen apparaît aussi dans ton planning.</span>
          </div>
        )}
        <div className="field">
          <label htmlFor="ex-loc">Lieu (facultatif)</label>
          <input id="ex-loc" className="input" placeholder="Ex. Amphi B" value={e.location ?? ''} onChange={(ev) => set({ location: ev.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="ex-cat">Catégorie</label>
          <select id="ex-cat" className="select" value={e.categoryId ?? ''} onChange={(ev) => set({ categoryId: ev.target.value || undefined })}>
            <option value="">Aucune</option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Couleur</label>
          <ColorPicker value={e.color} onChange={(color) => set({ color })} />
        </div>
        <div className="field">
          <label htmlFor="ex-notes">Notes (chapitres au programme, documents autorisés…)</label>
          <textarea id="ex-notes" className="textarea" value={e.notes ?? ''} onChange={(ev) => set({ notes: ev.target.value })} />
        </div>
      </form>
    </Sheet>
  );
}
