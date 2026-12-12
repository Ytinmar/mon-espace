import { ArrowDown, ArrowUp, Check as CheckIcon, Download, Plus, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { deleteCategory, saveCategory, updateSettings } from '../../data/actions';
import { currentCounts, deviceName, exportBackup, readBackup, requestPersistence, restoreBackup, storageInfo, type BackupFile, type ImportSummary } from '../../data/backup';
import { getConfig } from '../../data/sync';
import { SyncCard } from './SyncCard';
import { PALETTES, SWATCHES } from '../../data/defaults';
import { useCategories, useSettings } from '../../data/hooks';
import type { Category, DashboardBlockId, Settings } from '../../data/types';
import { ColorPicker, ConfirmButton, Segmented, Sheet, useToast } from '../../ui/components';
import './settings.css';

const BLOCK_LABELS: Record<DashboardBlockId, string> = {
  progress: 'Progression du jour',
  journal: 'Journal : intentions et rappel du soir',
  overdue: 'Tâches en retard',
  schedule: 'Planning du jour',
  habits: 'Habitudes',
  flexible: "À faire aujourd'hui",
  inbox: 'À planifier',
  goals: 'Objectifs en cours',
  projects: 'Projets en cours',
  challenges: 'Défis en cours',
  exams: 'Examens à venir',
  cards: 'Fiches à réviser',
  level: 'Niveau et expérience',
};

export function SettingsPage() {
  const settings = useSettings();
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Réglages</div>
          <h1>Personnalisation</h1>
        </div>
      </div>
      <div className="grid-2">
        <div className="grid">
          <AppearanceCard settings={settings} />
          <CategoriesCard />
        </div>
        <div className="grid">
          <ProfileCard settings={settings} />
          <DashboardCard settings={settings} />
          <SyncCard />
          <DataCard settings={settings} />
        </div>
      </div>
    </div>
  );
}

function AppearanceCard({ settings }: { settings: Settings }) {
  return (
    <div className="card">
      <div className="card-head"><h2>Apparence</h2></div>
      <div className="field">
        <label>Thème</label>
        <Segmented
          label="Thème"
          value={settings.theme}
          onChange={(theme) => updateSettings({ theme })}
          options={[
            { value: 'system', label: 'Automatique' },
            { value: 'light', label: 'Clair' },
            { value: 'dark', label: 'Sombre' },
          ]}
        />
      </div>
      <div className="field">
        <label>Palettes</label>
        <div className="palettes">
          {PALETTES.map((p) => {
            const on = p.accent === settings.accent && p.secondary === settings.secondary;
            return (
              <button key={p.name} className={`palette ${on ? 'on' : ''}`} onClick={() => updateSettings({ accent: p.accent, secondary: p.secondary })}>
                <span className="palette-colors">
                  <i style={{ background: p.accent }} />
                  <i style={{ background: p.secondary }} />
                </span>
                {p.name}
                {on && <CheckIcon size={14} />}
              </button>
            );
          })}
        </div>
      </div>
      <div className="field">
        <label>Couleur principale</label>
        <ColorPicker value={settings.accent} onChange={(accent) => updateSettings({ accent })} swatches={PALETTES.map((p) => p.accent)} />
      </div>
      <div className="field">
        <label>Couleur secondaire (niveaux, expérience)</label>
        <ColorPicker value={settings.secondary} onChange={(secondary) => updateSettings({ secondary })} swatches={PALETTES.map((p) => p.secondary)} />
      </div>
    </div>
  );
}

function ProfileCard({ settings }: { settings: Settings }) {
  const [name, setName] = useState(settings.name);
  useEffect(() => setName(settings.name), [settings.name]);
  return (
    <div className="card">
      <div className="card-head"><h2>Profil et journée</h2></div>
      <div className="field">
        <label>Prénom (pour le message d'accueil)</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== settings.name && updateSettings({ name: name.trim() })} />
      </div>
      <div className="field-row">
        <div className="field">
          <label>Début de journée</label>
          <input type="time" className="input" value={settings.dayStart} onChange={(e) => e.target.value && e.target.value < settings.dayEnd && updateSettings({ dayStart: e.target.value })} />
        </div>
        <div className="field">
          <label>Fin de journée</label>
          <input type="time" className="input" value={settings.dayEnd} onChange={(e) => e.target.value && e.target.value > settings.dayStart && updateSettings({ dayEnd: e.target.value })} />
        </div>
      </div>
      <p className="small faint">Utilisé pour afficher le planning et chercher des créneaux libres.</p>
    </div>
  );
}

function CategoriesCard() {
  const categories = useCategories();
  const [editing, setEditing] = useState<Partial<Category> & { name: string; color: string } | null>(null);
  return (
    <div className="card">
      <div className="card-head">
        <h2>Catégories</h2>
        <button className="btn small" onClick={() => setEditing({ name: '', color: SWATCHES[categories.length % SWATCHES.length] })}>
          <Plus size={16} /> Ajouter
        </button>
      </div>
      <div className="list">
        {categories.map((c) => (
          <div key={c.id} className="list-item">
            <span className="dot" style={{ ['--c' as string]: c.color, width: 14, height: 14 }} />
            <div className="body" onClick={() => setEditing(c)} role="button" tabIndex={0}>
              <div className="title">{c.name}</div>
            </div>
            <button className="btn ghost small" onClick={() => setEditing(c)}>Modifier</button>
          </div>
        ))}
      </div>
      {editing && (
        <Sheet
          title={editing.id ? 'Modifier la catégorie' : 'Nouvelle catégorie'}
          onClose={() => setEditing(null)}
          footer={
            <>
              {editing.id ? (
                <ConfirmButton
                  label="Supprimer"
                  confirmLabel="Confirmer (les éléments restent, sans catégorie)"
                  onConfirm={async () => {
                    await deleteCategory(editing.id!);
                    setEditing(null);
                  }}
                />
              ) : (
                <span />
              )}
              <button
                className="btn primary"
                disabled={!editing.name.trim()}
                onClick={async () => {
                  await saveCategory({ ...editing, name: editing.name.trim() });
                  setEditing(null);
                }}
              >
                Enregistrer
              </button>
            </>
          }
        >
          <div className="field">
            <label>Nom</label>
            <input className="input" autoFocus value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
          </div>
          <div className="field">
            <label>Couleur</label>
            <ColorPicker value={editing.color} onChange={(color) => setEditing({ ...editing, color })} />
          </div>
        </Sheet>
      )}
    </div>
  );
}

function DashboardCard({ settings }: { settings: Settings }) {
  const blocks = settings.dashboard;
  const move = (i: number, dir: number) => {
    const next = [...blocks];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    updateSettings({ dashboard: next });
  };
  return (
    <div className="card">
      <div className="card-head"><h2>Tableau de bord</h2></div>
      <p className="small muted" style={{ marginBottom: 8 }}>Choisis les blocs affichés et leur ordre. Un bloc sans rien d'utile pour la journée est masqué automatiquement.</p>
      <div className="list">
        {blocks.map((b, i) => (
          <div key={b.id} className="list-item" style={{ minHeight: 48, paddingBlock: 4 }}>
            <input
              type="checkbox"
              className="switch"
              checked={b.visible}
              aria-label={`Afficher ${BLOCK_LABELS[b.id]}`}
              onChange={() => updateSettings({ dashboard: blocks.map((x) => (x.id === b.id ? { ...x, visible: !x.visible } : x)) })}
            />
            <span className="grow" style={{ color: b.visible ? undefined : 'var(--ink-3)' }}>{BLOCK_LABELS[b.id]}</span>
            <button className="icon-btn" aria-label="Monter" disabled={i === 0} onClick={() => move(i, -1)}>
              <ArrowUp size={18} />
            </button>
            <button className="icon-btn" aria-label="Descendre" disabled={i === blocks.length - 1} onClick={() => move(i, 1)}>
              <ArrowDown size={18} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

const RESTORE_ROWS: [string, string[]][] = [
  ['Tâches et événements', ['tasks']],
  ['Habitudes', ['habits']],
  ['Validations d’habitudes', ['habitLogs']],
  ['Objectifs', ['goals']],
  ['Projets et notes', ['projects', 'notes']],
  ['Entrées de journal et bilans', ['journal', 'reviews']],
  ['Séances de concentration', ['focus']],
  ['Défis', ['challenges']],
  ['Examens', ['exams']],
  ['Fiches de révision', ['cards']],
  ['Notes et moyennes', ['grades']],
  ['Examens blancs', ['quizzes']],
];

function DataCard({ settings }: { settings: Settings }) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ data: BackupFile; summary: ImportSummary; here: Record<string, number> } | null>(null);
  const [guide, setGuide] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<{ persisted: boolean | null; usage?: number }>({ persisted: null });
  useEffect(() => {
    storageInfo().then(setInfo);
  }, []);

  const last = settings.lastExportAt ? new Date(settings.lastExportAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : null;

  return (
    <div className="card">
      <div className="card-head"><h2>Données et sauvegardes</h2></div>
      <p className="small muted" style={{ marginBottom: 12 }}>
        Tes données sont enregistrées uniquement sur cet appareil, sans compte ni serveur. Fais une sauvegarde régulièrement (dans Fichiers ou iCloud Drive) :
        si tu supprimes l'application de l'écran d'accueil, ses données sont effacées.
      </p>
      <div className="row wrap">
        <button
          className="btn primary"
          onClick={async () => {
            const r = await exportBackup();
            if (r !== 'cancelled') toast('Sauvegarde créée');
          }}
        >
          <Download size={17} /> Sauvegarder
        </button>
        <button className="btn" onClick={() => fileRef.current?.click()}>
          <Upload size={17} /> Restaurer
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              setError(null);
              const r = await readBackup(f);
              setPending({ ...r, here: await currentCounts() });
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        />
      </div>
      <p className="small faint" style={{ marginTop: 8 }}>{last ? `Dernière sauvegarde : ${last}` : 'Aucune sauvegarde pour le moment.'}</p>
      <button className="btn ghost small" style={{ marginTop: 4, paddingInline: 0 }} onClick={() => setGuide((v) => !v)} aria-expanded={guide}>
        Passer mes données de l'iPad à l'iPhone (ou l'inverse)
      </button>
      {guide && (
        <ol className="small muted transfer-steps">
          <li>Sur l'appareil qui a les bonnes données : <b>Réglages → Sauvegarder</b>, puis choisis <b>AirDrop</b> vers l'autre appareil (ou « Enregistrer dans Fichiers » → iCloud Drive).</li>
          <li>Sur l'autre appareil : ouvre Mon espace <b>depuis son icône</b>, puis <b>Réglages → Restaurer</b>.</li>
          <li>Choisis le fichier qui porte le nom de l'appareil d'origine, par exemple <code>mon-espace-iPad-…</code> (dans Téléchargements si tu l'as reçu par AirDrop).</li>
          <li>Vérifie les nombres dans le tableau, puis touche <b>Remplacer mes données</b> et <b>Confirmer le remplacement</b>.</li>
        </ol>
      )}
      {error && <p className="small" style={{ color: 'var(--danger)', marginTop: 8 }}>{error}</p>}

      <div className="toggle-row" style={{ marginTop: 8 }}>
        <span className="row small" style={{ gap: 6 }}>
          <ShieldCheck size={16} style={{ color: info.persisted ? 'var(--success)' : 'var(--ink-3)' }} />
          {info.persisted ? 'Stockage protégé contre l\'effacement automatique' : 'Stockage standard'}
          {info.usage !== undefined && <span className="faint">· {(info.usage / 1024 / 1024).toFixed(1)} Mo utilisés</span>}
        </span>
        {!info.persisted && (
          <button
            className="btn small"
            onClick={async () => {
              const ok = await requestPersistence();
              setInfo(await storageInfo());
              toast(ok ? 'Stockage protégé' : "Le navigateur n'a pas accordé la protection (normal hors écran d'accueil)");
            }}
          >
            Protéger
          </button>
        )}
      </div>

      {pending && (
        <Sheet
          title="Restaurer une sauvegarde"
          onClose={() => setPending(null)}
          footer={
            <>
              <button className="btn" onClick={() => setPending(null)}>Annuler</button>
              <ConfirmButton
                className="btn primary"
                label="Remplacer mes données"
                confirmLabel="Confirmer le remplacement"
                onConfirm={async () => {
                  await restoreBackup(pending.data);
                  setPending(null);
                  toast('Données restaurées');
                }}
              />
            </>
          }
        >
          <p style={{ marginBottom: 10 }}>
            Sauvegarde faite {pending.summary.device ? <>sur <b>{pending.summary.device}</b> </> : ''}le{' '}
            <b>{pending.summary.exportedAt ? new Date(pending.summary.exportedAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : 'date inconnue'}</b>
          </p>
          <table className="restore-table">
            <thead>
              <tr>
                <th />
                <th>Dans la sauvegarde</th>
                <th>Sur cet {deviceName() === 'ordinateur' ? 'ordinateur' : 'appareil'} (remplacé)</th>
              </tr>
            </thead>
            <tbody>
              {RESTORE_ROWS.map(([label, keys]) => (
                <tr key={label}>
                  <th>{label}</th>
                  <td>{keys.reduce((n, k) => n + (pending.summary.counts[k] ?? 0), 0)}</td>
                  <td>{keys.reduce((n, k) => n + (pending.here[k] ?? 0), 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {RESTORE_ROWS.reduce((n, [, keys]) => n + keys.reduce((m, k) => m + (pending.summary.counts[k] ?? 0), 0), 0) <
            RESTORE_ROWS.reduce((n, [, keys]) => n + keys.reduce((m, k) => m + (pending.here[k] ?? 0), 0), 0) && (
            <p className="small" style={{ marginTop: 10, color: 'var(--warning)' }}>
              Cette sauvegarde contient moins de choses que cet appareil. Vérifie que c'est bien le bon fichier (son nom indique l'appareil, la date et l'heure).
            </p>
          )}
          {getConfig() && (
            <p className="small" style={{ marginTop: 12, color: 'var(--warning)' }}>
              La synchronisation est active : la restauration sera aussi envoyée à tes autres appareils.
            </p>
          )}
          <p className="small" style={{ marginTop: 12, color: 'var(--danger)' }}>
            Toutes les données actuelles de cet appareil seront remplacées. Fais d'abord une sauvegarde si tu as un doute.
          </p>
          <button
            className="btn small"
            style={{ marginTop: 8 }}
            onClick={async () => {
              const r = await exportBackup();
              if (r !== 'cancelled') toast('Sauvegarde des données actuelles créée');
            }}
          >
            <Download size={15} /> Sauvegarder d'abord les données actuelles
          </button>
        </Sheet>
      )}
      <p className="small faint" style={{ marginTop: 14 }}>
        <Trash2 size={12} style={{ verticalAlign: -1 }} /> Pour tout effacer : supprime l'application de l'écran d'accueil.
      </p>
    </div>
  );
}
