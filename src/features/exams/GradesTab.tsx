import { Calculator, Pencil, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { deleteSemester, newCourse, newSemester, saveSemester } from '../../data/actions';
import { useCourses, useGrades, useSemesters } from '../../data/hooks';
import type { Course, Semester } from '../../data/types';
import { fmtNote, mention, neededText, parseNote, semesterResult, type Needed } from '../../domain/grades';
import { ConfirmButton, Empty, Sheet, useToast } from '../../ui/components';
import { CourseSheet } from './CourseSheet';

const SEM_KEY = 'mon-espace-semester';

export function GradesTab() {
  const semesters = useSemesters();
  const courses = useCourses();
  const grades = useGrades();
  const [semId, setSemId] = useState<string | null>(() => localStorage.getItem(SEM_KEY));
  const [semEdit, setSemEdit] = useState<{ s: Semester; isNew: boolean } | null>(null);
  const [courseEdit, setCourseEdit] = useState<{ c: Course; isNew: boolean } | null>(null);

  const sem = semesters?.find((s) => s.id === semId) ?? semesters?.[semesters.length - 1];
  useEffect(() => {
    if (sem) localStorage.setItem(SEM_KEY, sem.id);
  }, [sem?.id]);
  if (!semesters || !courses || !grades) return null;

  const addSemester = () => setSemEdit({ s: newSemester({ name: `Semestre ${semesters.length + 1}`, target: sem?.target ?? 10 }), isNew: true });

  if (!sem)
    return (
      <>
        <div className="card">
          <Empty
            icon={<Calculator size={28} />}
            title="Calcule tes moyennes"
            text="Crée ton semestre, ajoute tes matières avec leur coefficient, puis tes notes. L'app calcule tes moyennes et la note qu'il te faut aux prochains examens pour atteindre ton objectif."
            action={
              <button className="btn primary" onClick={addSemester}>
                <Plus size={17} /> Créer mon semestre
              </button>
            }
          />
        </div>
        {semEdit && <SemesterSheet semester={semEdit.s} isNew={semEdit.isNew} onClose={() => setSemEdit(null)} onSaved={(s) => setSemId(s.id)} />}
      </>
    );

  const list = courses.filter((c) => c.semesterId === sem.id).sort((a, b) => a.order - b.order);
  const r = semesterResult(sem, courses, grades);
  const m = r.average !== null ? mention(r.average) : null;
  const pendingAll = list.some((c) => (r.courses.get(c.id)?.pending ?? 0) > 0);

  return (
    <>
      <div className="row wrap" style={{ gap: 8, marginBottom: 16 }}>
        {semesters.length > 1 && (
          <select className="select sem-select" aria-label="Semestre" value={sem.id} onChange={(e) => setSemId(e.target.value)}>
            {semesters.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        )}
        <button className="btn" onClick={() => setSemEdit({ s: sem, isNew: false })}>
          <Pencil size={16} /> {semesters.length > 1 ? 'Modifier' : sem.name}
        </button>
        <button className="btn" onClick={addSemester}>
          <Plus size={17} /> Nouveau semestre
        </button>
      </div>

      <div className="card grade-summary">
        <div className="grade-hero">
          <span className="small muted">Moyenne générale · {sem.name}</span>
          <div>
            <b>{r.average !== null ? fmtNote(r.average) : '—'}</b>
            <span className="muted"> /20</span>
          </div>
          <span className="small muted">
            {r.average === null ? 'Ajoute tes premières notes' : m ? `Mention ${m}` : 'Sous la moyenne'} · objectif {fmtNote(sem.target)}
          </span>
        </div>
        <div className="grade-hero-side">
          {pendingAll && <NeededLine n={r.needed} target={sem.target} />}
          {!pendingAll && r.average !== null && (
            <p className={r.average >= sem.target ? 'grade-ok' : 'grade-ko'}>
              {r.average >= sem.target ? `✓ Objectif ${fmtNote(sem.target)} atteint` : `Objectif ${fmtNote(sem.target)} non atteint`}
            </p>
          )}
          {r.credits.total > 0 && (
            <span className="small muted">
              Matières validées (toutes notes connues) : {fmtNote(r.credits.validated)} / {fmtNote(r.credits.total)} coef.
            </span>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <h2>Matières <span className="count">{list.length || ''}</span></h2>
          <button className="btn small" onClick={() => setCourseEdit({ c: newCourse(sem.id), isNew: true })}>
            <Plus size={15} /> Matière
          </button>
        </div>
        {list.length === 0 ? (
          <p className="small muted">
            Ajoute tes matières (ou UE) avec leur coefficient (ou leurs crédits ECTS). Donne-leur le même nom qu'à tes examens et tes paquets de fiches : le bilan les relie automatiquement.
          </p>
        ) : (
          <div className="list">
            {list.map((c) => {
              const cr = r.courses.get(c.id)!;
              const n = grades.filter((g) => g.courseId === c.id);
              const known = n.filter((g) => g.value !== undefined).length;
              return (
                <button key={c.id} className="list-item link-reset course-row" onClick={() => setCourseEdit({ c, isNew: false })}>
                  <i className="deck-dot" style={{ background: c.color }} />
                  <div className="body">
                    <div className="title">{c.name}</div>
                    <div className="meta">
                      <span>coef {fmtNote(c.coef)}</span>
                      <span>
                        {known} note{known > 1 ? 's' : ''}
                        {n.length > known ? ` · ${n.length - known} à venir` : ''}
                      </span>
                      {cr.pending > 0 && cr.needed && <NeededChip n={cr.needed} />}
                    </div>
                  </div>
                  <span className={`course-avg ${cr.average !== null && cr.average < cr.target ? 'below' : ''}`}>
                    {cr.average !== null ? fmtNote(cr.average, 1) : '—'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <p className="small faint" style={{ marginTop: 12 }}>
        Les notes sont ramenées sur 20. Une note laissée vide est « à venir » : l'app calcule ce qu'il te faut dessus pour atteindre ton objectif.
      </p>

      {semEdit && <SemesterSheet semester={semEdit.s} isNew={semEdit.isNew} onClose={() => setSemEdit(null)} onSaved={(s) => setSemId(s.id)} />}
      {courseEdit && <CourseSheet course={courseEdit.c} isNew={courseEdit.isNew} semesterTarget={sem.target} onClose={() => setCourseEdit(null)} />}
    </>
  );
}

function NeededLine({ n, target }: { n: Needed | null; target: number }) {
  const text = neededText(n, target);
  if (!text || !n) return null;
  return <p className={n.kind === 'impossible' ? 'grade-ko' : n.kind === 'secured' ? 'grade-ok' : 'grade-need'}>{text}</p>;
}

function NeededChip({ n }: { n: Needed }) {
  if (n.kind === 'secured') return <span className="grade-ok">objectif assuré</span>;
  if (n.kind === 'impossible') return <span className="grade-ko">objectif hors de portée</span>;
  return <span className="grade-need">il te faut {fmtNote(Math.ceil(n.value * 10) / 10, 1)} à venir</span>;
}

function SemesterSheet(props: { semester: Semester; isNew: boolean; onClose: () => void; onSaved: (s: Semester) => void }) {
  const [name, setName] = useState(props.semester.name);
  const [target, setTarget] = useState(fmtNote(props.semester.target));
  const toast = useToast();
  const t = parseNote(target);
  const valid = name.trim().length > 0 && t !== undefined && t >= 0 && t <= 20;
  const save = async () => {
    if (!valid) return;
    const s = { ...props.semester, name: name.trim(), target: t! };
    await saveSemester(s);
    props.onSaved(s);
    props.onClose();
  };
  return (
    <Sheet
      title={props.isNew ? 'Nouveau semestre' : 'Modifier le semestre'}
      onClose={props.onClose}
      footer={
        <>
          {props.isNew ? (
            <span />
          ) : (
            <ConfirmButton
              label="Supprimer"
              confirmLabel="Supprimer le semestre et ses notes ?"
              onConfirm={async () => {
                await deleteSemester(props.semester.id);
                toast('Semestre supprimé');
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
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="field">
          <label htmlFor="sem-name">Nom</label>
          <input id="sem-name" className="input" value={name} placeholder="Ex. Semestre 1, L2 S3…" onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="sem-target">Moyenne visée (sur 20)</label>
          <input id="sem-target" className="input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
          <span className="small muted">10 pour valider ; 12, 14 ou 16 pour viser une mention.</span>
        </div>
      </form>
    </Sheet>
  );
}
