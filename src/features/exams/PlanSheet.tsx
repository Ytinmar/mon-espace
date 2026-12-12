import { useMemo, useState } from 'react';
import { applyRevisionPlan, removeRevisionPlan } from '../../data/actions';
import { useTasks, useToday } from '../../data/hooks';
import type { Exam, RevisionPlan } from '../../data/types';
import { formatDuration, formatLong, formatShort } from '../../domain/dates';
import { countdown, previewPlan, suggestedSessions } from '../../domain/exams';
import { ConfirmButton, DaysPicker, Segmented, Sheet, useToast } from '../../ui/components';

const DURATIONS = [30, 45, 60, 90, 120];

export function PlanSheet(props: { exam: Exam; onClose: () => void }) {
  const { exam } = props;
  const today = useToday();
  const tasks = useTasks();
  const toast = useToast();
  const [plan, setPlan] = useState<RevisionPlan>(
    () => exam.plan ?? { from: today, sessions: suggestedSessions(exam.date, today), duration: 60, restDays: [], maxPerDay: 1 },
  );
  const set = (patch: Partial<RevisionPlan>) => setPlan((p) => ({ ...p, ...patch }));
  const preview = useMemo(() => previewPlan(exam, plan, tasks ?? [], today), [exam, plan, tasks, today]);
  const cd = countdown(exam.date, today);
  const totalMin = preview.planned * plan.duration;
  const first = preview.slots[0]?.day;
  const last = preview.slots.at(-1)?.day;

  const apply = async () => {
    const n = await applyRevisionPlan(exam.id, plan);
    toast(n ? `${n} séance${n > 1 ? 's' : ''} de révision dans ton planning` : 'Plan enregistré');
    props.onClose();
  };

  return (
    <Sheet
      title={`Plan de révision · ${exam.subject}`}
      onClose={props.onClose}
      footer={
        <>
          {exam.plan ? (
            <ConfirmButton
              label="Supprimer le plan"
              confirmLabel="Retirer les séances non faites ?"
              onConfirm={async () => {
                await removeRevisionPlan(exam.id);
                toast('Plan supprimé : les séances non faites ont été retirées du planning');
                props.onClose();
              }}
            />
          ) : (
            <span />
          )}
          <div className="row">
            <button className="btn" onClick={props.onClose}>Annuler</button>
            <button className="btn primary" disabled={cd.days < 1 || (preview.planned === 0 && preview.wanted > 0)} onClick={apply}>
              {exam.plan ? 'Mettre à jour le plan' : 'Créer le plan'}
            </button>
          </div>
        </>
      }
    >
      <p className="small muted" style={{ marginBottom: 14 }}>
        Examen {formatLong(exam.date).toLowerCase()} ({cd.label.toLowerCase()}). Les séances sont ajoutées à ton planning comme des tâches, réparties régulièrement jusqu'à la veille de l'examen.
      </p>
      <div className="field-row">
        <div className="field">
          <label htmlFor="pl-from">Je commence à réviser le</label>
          <input id="pl-from" type="date" className="input" value={plan.from} max={exam.date} onChange={(e) => e.target.value && set({ from: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="pl-n">Nombre de séances</label>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn" type="button" aria-label="Une séance de moins" onClick={() => set({ sessions: Math.max(1, plan.sessions - 1) })}>−</button>
            <input id="pl-n" type="number" min={1} max={200} className="input" style={{ width: 70, textAlign: 'center' }} value={plan.sessions} onChange={(e) => set({ sessions: Math.max(1, Math.min(200, Number(e.target.value) || 1)) })} />
            <button className="btn" type="button" aria-label="Une séance de plus" onClick={() => set({ sessions: Math.min(200, plan.sessions + 1) })}>+</button>
          </div>
        </div>
      </div>
      <div className="field">
        <label>Durée d'une séance</label>
        <Segmented value={plan.duration} options={DURATIONS.map((d) => ({ value: d, label: formatDuration(d) }))} onChange={(duration) => set({ duration })} label="Durée d'une séance" />
      </div>
      <div className="field">
        <label>Jours sans révision</label>
        <DaysPicker value={plan.restDays} onChange={(restDays) => set({ restDays })} />
      </div>
      <div className="field">
        <label>Séances par jour, au plus</label>
        <Segmented value={plan.maxPerDay} options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))} onChange={(maxPerDay) => set({ maxPerDay })} label="Séances par jour au plus" />
      </div>

      <div className="plan-preview">
        {cd.days < 1 ? (
          <p className="small">L'examen est {cd.days === 0 ? "aujourd'hui" : 'passé'} : plus de jour pour réviser avant.</p>
        ) : (
          <>
            <p className="small">
              {preview.done > 0 && (
                <>
                  <b>{preview.done}</b> séance{preview.done > 1 ? 's' : ''} déjà faite{preview.done > 1 ? 's' : ''} (gardée{preview.done > 1 ? 's' : ''}).{' '}
                </>
              )}
              {preview.planned > 0 ? (
                <>
                  <b>{preview.planned}</b> séance{preview.planned > 1 ? 's' : ''} de {formatDuration(plan.duration)} ({formatDuration(totalMin)} au total)
                  {first && last && (first === last ? `, le ${formatShort(first).toLowerCase()}` : `, du ${formatShort(first).toLowerCase()} au ${formatShort(last).toLowerCase()}`)}
                  {first && last && formatShort(last).endsWith('.') ? '' : '.'}
                </>
              ) : preview.wanted === 0 ? (
                'Toutes les séances prévues sont faites.'
              ) : (
                'Aucun jour disponible avec ces réglages.'
              )}
            </p>
            {preview.planned < preview.wanted && preview.planned > 0 && (
              <p className="small exam-warn" style={{ marginTop: 6 }}>
                Pas assez de jours : seulement {preview.planned} séance{preview.planned > 1 ? 's' : ''} sur {preview.wanted} peuvent être placées. Autorise plus de séances par jour ou retire des jours sans révision.
              </p>
            )}
            {preview.slots.length > 0 && (
              <div className="plan-days">
                {preview.slots.map((s) => (
                  <span key={s.day} className="plan-day">
                    {formatShort(s.day)}
                    {s.count > 1 ? ` ×${s.count}` : ''}
                  </span>
                ))}
              </div>
            )}
            {exam.plan && <p className="small muted" style={{ marginTop: 8 }}>Mettre à jour remplace les séances non faites par cette nouvelle répartition.</p>}
          </>
        )}
      </div>
    </Sheet>
  );
}
