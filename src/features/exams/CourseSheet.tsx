import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { deleteCourse, deleteGrade, newGrade, saveCourse, saveGrade } from '../../data/actions';
import { useGrades } from '../../data/hooks';
import type { Course, Grade } from '../../data/types';
import { courseResult, fmtNote, neededText, parseNote } from '../../domain/grades';
import { ColorPicker, ConfirmButton, Sheet, useToast } from '../../ui/components';

interface Form {
  id?: string;
  label: string;
  value: string;
  outOf: string;
  coef: string;
  date: string;
}
const blank: Form = { label: '', value: '', outOf: '20', coef: '1', date: '' };

/** Une matière : nom, coefficient, objectif, et la liste de ses notes (enregistrées ensemble). */
export function CourseSheet(props: { course: Course; isNew: boolean; semesterTarget: number; onClose: () => void }) {
  const toast = useToast();
  const stored = useGrades();
  const [c, setC] = useState(props.course);
  const [coef, setCoef] = useState(fmtNote(props.course.coef));
  const [target, setTarget] = useState(props.course.target !== undefined ? fmtNote(props.course.target) : '');
  const [form, setForm] = useState<Form>(blank);
  const [saved, setSaved] = useState(!props.isNew); // une nouvelle matière est enregistrée dès sa première note
  const list = (stored ?? []).filter((g) => g.courseId === c.id);

  const coefN = parseNote(coef);
  const targetN = target.trim() ? parseNote(target) : undefined;
  const valid = c.name.trim().length > 0 && coefN !== undefined && coefN >= 0 && (!target.trim() || (targetN !== undefined && targetN >= 0 && targetN <= 20));
  const r = courseResult({ ...c, target: targetN }, list, props.semesterTarget);

  const fv = form.value.trim() ? parseNote(form.value) : undefined;
  const fo = parseNote(form.outOf);
  const fc = parseNote(form.coef);
  const formValid = c.name.trim().length > 0 && !!fo && fo > 0 && fc !== undefined && fc > 0 && (!form.value.trim() || (fv !== undefined && fv >= 0 && fv <= fo));

  const course = (): Course => ({ ...c, name: c.name.trim(), coef: coefN ?? c.coef, target: targetN });

  // les notes sont enregistrées tout de suite (rien n'est perdu si la feuille est fermée)
  const addGrade = async () => {
    if (!formValid) return;
    if (!saved && valid) {
      await saveCourse(course());
      setSaved(true);
    }
    const base = form.id ? list.find((g) => g.id === form.id) : undefined;
    const g: Grade = {
      ...(base ?? newGrade(c.id)),
      label: form.label.trim() || (fv === undefined ? 'Examen à venir' : 'Note'),
      value: fv,
      outOf: fo!,
      coef: fc!,
      date: form.date || undefined,
    };
    await saveGrade(g);
    setForm({ ...blank, outOf: form.outOf });
  };

  const edit = (g: Grade) =>
    setForm({ id: g.id, label: g.label, value: g.value !== undefined ? fmtNote(g.value) : '', outOf: fmtNote(g.outOf), coef: fmtNote(g.coef), date: g.date ?? '' });

  const save = async () => {
    if (!valid) return;
    await saveCourse(course());
    toast(props.isNew ? 'Matière ajoutée' : 'Matière enregistrée');
    props.onClose();
  };

  const sorted = [...list].sort((a, b) => (a.value === undefined ? 1 : 0) - (b.value === undefined ? 1 : 0) || (a.date ?? '').localeCompare(b.date ?? '') || a.createdAt - b.createdAt);
  const need = r.pending > 0 ? neededText(r.needed, r.target) : null;

  return (
    <Sheet
      title={props.isNew ? 'Nouvelle matière' : c.name || 'Matière'}
      onClose={props.onClose}
      footer={
        <>
          {!saved ? (
            <span />
          ) : (
            <ConfirmButton
              label="Supprimer"
              confirmLabel="Supprimer la matière et ses notes ?"
              onConfirm={async () => {
                await deleteCourse(c.id);
                toast('Matière supprimée');
                props.onClose();
              }}
            />
          )}
          <div className="row">
            <button className="btn" onClick={props.onClose}>Annuler</button>
            <button className="btn primary" disabled={!valid} onClick={save}>{saved ? 'Enregistrer' : 'Ajouter'}</button>
          </div>
        </>
      }
    >
      <input className="input title-input" placeholder="Matière (ex. Droit civil)" aria-label="Nom de la matière" value={c.name} autoFocus={props.isNew} onChange={(e) => setC({ ...c, name: e.target.value })} />
      <div className="field-row" style={{ marginTop: 14 }}>
        <div className="field">
          <label htmlFor="co-coef">Coefficient (ou ECTS)</label>
          <input id="co-coef" className="input" inputMode="decimal" value={coef} onChange={(e) => setCoef(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="co-target">Objectif (facultatif)</label>
          <input id="co-target" className="input" inputMode="decimal" placeholder={`${fmtNote(props.semesterTarget)} (semestre)`} value={target} onChange={(e) => setTarget(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label>Couleur</label>
        <ColorPicker value={c.color} onChange={(color) => setC({ ...c, color })} />
      </div>

      <div className="section-title">Notes</div>
      <div className="course-result">
        <b>{r.average !== null ? `${fmtNote(r.average)}/20` : 'Pas encore de note'}</b>
        {need && <span className={r.needed?.kind === 'impossible' ? 'grade-ko' : r.needed?.kind === 'secured' ? 'grade-ok' : 'grade-need'}>{need}</span>}
      </div>
      {sorted.length > 0 && (
        <div className="list grade-list">
          {sorted.map((g) => (
            <div key={g.id} className={`grade-row ${form.id === g.id ? 'editing' : ''}`}>
              <div className="grow">
                <b>{g.label}</b>
                <span className="small muted">
                  coef {fmtNote(g.coef)}
                  {g.date ? ` · ${new Date(g.date + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}` : ''}
                </span>
              </div>
              <span className={`grade-value ${g.value === undefined ? 'pending' : ''}`}>
                {g.value === undefined ? 'à venir' : `${fmtNote(g.value)}/${fmtNote(g.outOf)}`}
              </span>
              <button className="icon-btn" aria-label={`Modifier ${g.label}`} onClick={() => edit(g)}>
                <Pencil size={16} />
              </button>
              <button
                className="icon-btn"
                aria-label={`Supprimer ${g.label}`}
                onClick={() => {
                  void deleteGrade(g.id);
                  if (form.id === g.id) setForm(blank);
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      )}

      <form className="grade-form" onSubmit={(e) => { e.preventDefault(); void addGrade(); }}>
        <div className="field">
          <label htmlFor="gr-label">{form.id ? 'Modifier la note' : 'Ajouter une note'}</label>
          <input id="gr-label" className="input" placeholder="Partiel, TD, oral, contrôle continu…" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
        </div>
        <div className="grade-form-row">
          <div className="field">
            <label htmlFor="gr-value">Note</label>
            <input id="gr-value" className="input" inputMode="decimal" placeholder="vide = à venir" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="gr-out">Sur</label>
            <input id="gr-out" className="input" inputMode="decimal" value={form.outOf} onChange={(e) => setForm({ ...form, outOf: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="gr-coef">Coef</label>
            <input id="gr-coef" className="input" inputMode="decimal" value={form.coef} onChange={(e) => setForm({ ...form, coef: e.target.value })} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="gr-date">Date (facultatif)</label>
          <input id="gr-date" type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        </div>
        {form.value.trim() && fv !== undefined && fo && fv > fo && <p className="small grade-ko">La note dépasse le barème.</p>}
        <div className="row" style={{ gap: 8 }}>
          <button type="submit" className="btn small primary" disabled={!formValid}>
            {form.id ? 'Mettre à jour' : fv === undefined ? 'Ajouter (à venir)' : 'Ajouter la note'}
          </button>
          {form.id && (
            <button type="button" className="btn small" onClick={() => setForm(blank)}>Annuler</button>
          )}
        </div>
        {!c.name.trim() && <p className="small muted" style={{ marginTop: 8 }}>Donne d'abord un nom à la matière.</p>}
      </form>
    </Sheet>
  );
}
