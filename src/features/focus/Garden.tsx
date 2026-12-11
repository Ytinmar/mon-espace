import { Lock } from 'lucide-react';
import { useState } from 'react';
import { focusSetPlant } from '../../data/actions';
import type { FocusSession } from '../../data/types';
import { formatDayMonth, startOfMonth, startOfWeek } from '../../domain/dates';
import { formatMinutes } from '../../domain/focus';
import { grownMinutes, isUnlocked, nextUnlock, plantName, PLANTS, sessionStage } from '../../domain/plants';
import { Segmented, Sheet, useToast } from '../../ui/components';
import { Plant } from './Plant';

type Range = 'day' | 'week' | 'month';

/** Le jardin : une plante par séance, à la taille atteinte ; fanée si l'app a été quittée en mode « rester concentré ». */
export function GardenCard({ sessions, today }: { sessions: FocusSession[]; today: string }) {
  const [range, setRange] = useState<Range>('day');
  const from = range === 'day' ? today : range === 'week' ? startOfWeek(today) : startOfMonth(today);
  const list = sessions.filter((s) => s.date >= from && s.date <= today).sort((a, b) => a.start - b.start);
  const grown = list.filter((s) => !s.withered && sessionStage(s) === 4).length;
  const withered = list.filter((s) => s.withered).length;
  const minutes = list.filter((s) => !s.withered).reduce((n, s) => n + s.minutes, 0);
  const time = (ts: number) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const label = { day: "aujourd'hui", week: 'cette semaine', month: 'ce mois-ci' }[range];

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="card-head" style={{ flexWrap: 'wrap' }}>
        <h2>Mon jardin</h2>
        <Segmented
          label="Période"
          value={range}
          onChange={setRange}
          options={[
            { value: 'day', label: 'Jour' },
            { value: 'week', label: 'Semaine' },
            { value: 'month', label: 'Mois' },
          ]}
        />
      </div>
      {list.length === 0 ? (
        <div className="garden-empty">
          <Plant stage={0} size={64} />
          <p className="small muted">
            {range === 'day' ? 'Aucune plante aujourd’hui. Lance une séance : une graine sera plantée et grandira avec toi.' : `Aucune plante ${label}.`}
          </p>
        </div>
      ) : (
        <>
          <p className="small muted" style={{ marginBottom: 10 }}>
            {list.length} plante{list.length > 1 ? 's' : ''} {label} · {grown} adulte{grown > 1 ? 's' : ''}
            {withered > 0 && ` · ${withered} fanée${withered > 1 ? 's' : ''}`} · {formatMinutes(minutes)} de concentration
          </p>
          <div className="garden">
            {list.map((s) => {
              const title = `${plantName(s.plant)}${s.withered ? ' (fanée)' : ''} · ${range === 'day' ? '' : formatDayMonth(s.date) + ' '}${time(s.start)} · ${formatMinutes(s.minutes)}${s.taskTitle ? ' · ' + s.taskTitle : ''}`;
              return (
                <div key={s.id} className="garden-cell" title={title}>
                  <Plant species={s.plant} stage={sessionStage(s)} withered={s.withered} size={58} title={title} />
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

export function PlantSheet({ sessions, current, onClose }: { sessions: FocusSession[]; current: string; onClose: () => void }) {
  const toast = useToast();
  const minutes = grownMinutes(sessions);
  const next = nextUnlock(minutes);
  return (
    <Sheet title="Choisir une plante" onClose={onClose} width={560}>
      <p className="small muted" style={{ marginBottom: 12 }}>
        Tu as cumulé <b style={{ color: 'var(--ink)' }}>{formatMinutes(minutes)}</b> de concentration.
        {next ? ` Prochaine espèce : ${next.name}, dans ${formatMinutes(next.left)}.` : ' Toutes les espèces sont débloquées !'}
      </p>
      <div className="plant-grid">
        {PLANTS.map((p) => {
          const open = isUnlocked(p.id, minutes);
          return (
            <button
              key={p.id}
              type="button"
              className={`plant-choice ${current === p.id ? 'on' : ''}`}
              disabled={!open}
              aria-pressed={current === p.id}
              onClick={async () => {
                await focusSetPlant(p.id);
                toast(`${p.name} choisi pour les prochaines séances`);
                onClose();
              }}
            >
              <span className={open ? '' : 'plant-locked'}>
                <Plant species={p.id} stage={4} size={72} title={p.name} />
              </span>
              <b>{p.name}</b>
              <span className="small muted">
                {open ? (current === p.id ? 'Choisi' : 'Disponible') : (
                  <>
                    <Lock size={11} /> après {formatMinutes(p.unlockMin)}
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <p className="small faint" style={{ marginTop: 12 }}>Les plantes fanées ne comptent pas pour débloquer de nouvelles espèces.</p>
    </Sheet>
  );
}
