import { AlertTriangle, CheckCircle2, CloudCog, ExternalLink, KeyRound, Loader2, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { connect, disconnect, previewConnect, syncNow, SyncError, updateToken, useSync, type ConnectPreview, type SyncConfig, type SyncMode } from '../../data/sync';
import { parseRepo } from '../../data/syncCore';
import { ConfirmButton, Sheet, useToast } from '../../ui/components';

const NEW_REPO_URL = 'https://github.com/new?name=mon-espace-donnees&visibility=private&description=Donn%C3%A9es%20de%20Mon%20espace%20(priv%C3%A9)';
const NEW_TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';
const TOKENS_URL = 'https://github.com/settings/personal-access-tokens';

/** Pseudo GitHub déduit de l'adresse de l'app (pseudo.github.io), pour pré-remplir le dépôt. */
function guessRepo(): string {
  const m = window.location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
  return m ? `${m[1]}/mon-espace-donnees` : '';
}

function ago(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  const d = new Date(ts);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? `à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : `le ${d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
}

export function SyncCard() {
  const { config, state } = useSync();
  const toast = useToast();
  const [setup, setSetup] = useState(false);
  const [tokenEdit, setTokenEdit] = useState(false);

  return (
    <div className="card">
      <div className="card-head">
        <h2 className="row" style={{ gap: 6 }}>
          <CloudCog size={18} /> Synchronisation iPad ↔ iPhone
        </h2>
      </div>
      {!config ? (
        <>
          <p className="small muted">
            Pour retrouver les mêmes données sur tous tes appareils, l'app peut les ranger dans un dépôt GitHub <b>privé</b> à toi (gratuit). Chaque appareil garde aussi ses données : l'app marche
            toujours sans connexion et se met à jour au retour du réseau.
          </p>
          <button className="btn primary" style={{ marginTop: 12 }} onClick={() => setSetup(true)}>
            Configurer la synchronisation
          </button>
        </>
      ) : (
        <>
          <div className={`sync-status ${state.lastError ? 'is-error' : ''}`}>
            {state.running ? <Loader2 size={18} className="spin" /> : state.lastError ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
            <div className="grow">
              <div style={{ fontWeight: 600 }}>
                {state.running ? 'Synchronisation…' : state.lastError ? 'La synchronisation a échoué' : 'Synchronisation active'}
              </div>
              <div className="small muted">
                Dépôt privé <b>{config.repo}</b>
                {state.lastSyncAt ? ` · dernière synchro ${ago(state.lastSyncAt)}` : ''}
                {state.dirty && !state.running ? ' · modifications en attente d’envoi' : ''}
              </div>
              {state.lastError && <div className="small" style={{ color: 'var(--danger)', marginTop: 4 }}>{state.lastError.message}</div>}
            </div>
          </div>
          <div className="row wrap" style={{ marginTop: 12 }}>
            <button
              className="btn"
              disabled={state.running}
              onClick={async () => {
                try {
                  const n = await syncNow();
                  toast(n ? `Synchronisé : ${n} élément${n > 1 ? 's' : ''} mis à jour ici` : 'Tout est à jour');
                } catch {
                  /* message affiché dans la carte */
                }
              }}
            >
              <RefreshCw size={16} /> Synchroniser maintenant
            </button>
            <button className="btn" onClick={() => setTokenEdit(true)}>
              <KeyRound size={16} /> Changer la clé
            </button>
            <ConfirmButton
              className="btn danger"
              label="Déconnecter cet appareil"
              confirmLabel="Confirmer (les données restent ici)"
              onConfirm={() => {
                disconnect();
                toast('Synchronisation désactivée sur cet appareil');
              }}
            />
          </div>
          <p className="small faint" style={{ marginTop: 10 }}>
            Automatique : à l'ouverture, au retour sur l'app, quelques secondes après chaque modification et toutes les 2 minutes. La clé d'accès reste sur cet appareil (elle n'est pas dans les
            sauvegardes).
          </p>
        </>
      )}
      {setup && <SetupSheet onClose={() => setSetup(false)} />}
      {tokenEdit && <TokenSheet onClose={() => setTokenEdit(false)} />}
    </div>
  );
}

const ROWS: [string, string[]][] = [
  ['Tâches', ['tasks']],
  ['Habitudes', ['habits']],
  ['Objectifs et projets', ['goals', 'projects']],
  ['Notes', ['notes']],
  ['Journal et bilans', ['journal', 'reviews']],
  ['Séances de concentration', ['focus']],
  ['Examens', ['exams']],
  ['Fiches de révision', ['cards']],
  ['Notes et moyennes', ['grades']],
  ['Examens blancs', ['quizzes']],
];

function SetupSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [repo, setRepo] = useState(guessRepo);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errInfo, setErrInfo] = useState<{ kind: string; suggest?: string } | null>(null);
  const [preview, setPreview] = useState<{ cfg: SyncConfig; p: ConnectPreview } | null>(null);
  const parsed = parseRepo(repo);
  const tok = token.trim();

  async function check(repoName = parsed) {
    if (!repoName || !tok) return;
    setBusy(true);
    setError(null);
    setErrInfo(null);
    try {
      const cfg = { repo: repoName, token: tok };
      setPreview({ cfg, p: await previewConnect(cfg) });
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof SyncError) setErrInfo({ kind: e.kind, suggest: e.suggest });
    } finally {
      setBusy(false);
    }
  }

  async function go(mode: SyncMode) {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      await connect(preview.cfg, mode);
      toast(mode === 'take-remote' ? 'Données récupérées : synchronisation activée' : 'Synchronisation activée');
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const p = preview?.p;
  const sum = (c: Record<string, number>, keys: string[]) => keys.reduce((n, k) => n + (c[k] ?? 0), 0);

  return (
    <Sheet title="Configurer la synchronisation" onClose={onClose}>
      {!preview ? (
        <>
          <p className="small muted" style={{ marginBottom: 12 }}>
            À faire une seule fois, depuis cet appareil, dans Safari (connecté à ton compte GitHub). Compte 5 minutes.
          </p>
          <ol className="sync-steps">
            <li>
              <b>Crée un dépôt privé</b> pour tes données.
              <a className="btn small" href={NEW_REPO_URL} target="_blank" rel="noreferrer">
                <ExternalLink size={14} /> Nouveau dépôt sur GitHub
              </a>
              <span className="small muted">Nom : <code>mon-espace-donnees</code>, coche bien <b>Private</b>, puis « Create repository ».</span>
            </li>
            <li>
              <b>Crée une clé d'accès</b> limitée à ce dépôt.
              <a className="btn small" href={NEW_TOKEN_URL} target="_blank" rel="noreferrer">
                <ExternalLink size={14} /> Nouvelle clé sur GitHub
              </a>
              <span className="small muted">
                Le dépôt doit déjà exister (étape 1). <b>Token name</b> : Mon espace (iPad, par exemple) · <b>Expiration</b> : la durée la plus longue proposée · <b>Repository access</b> : change
                « Public repositories » (choix par défaut, qui ne marche pas) en <b>« Only select repositories »</b> puis choisis mon-espace-donnees ·{' '}
                <b>Permissions</b> → <b>Contents : Read and write</b> · puis « Generate token » et <b>copie</b> la clé (elle commence par <code>github_pat_</code>).
              </span>
              <span className="small faint">Sur ton autre appareil, refais cette étape pour créer une deuxième clé : chacune peut être supprimée séparément.</span>
            </li>
            <li>
              <b>Colle les informations ici.</b>
              <div className="field" style={{ marginTop: 8 }}>
                <label htmlFor="sync-repo">Dépôt</label>
                <input id="sync-repo" className="input" placeholder="pseudo/mon-espace-donnees" value={repo} onChange={(e) => setRepo(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
                {repo && !parsed && <span className="small" style={{ color: 'var(--danger)' }}>Format attendu : pseudo/nom-du-depot</span>}
              </div>
              <div className="field">
                <label htmlFor="sync-token">Clé d'accès</label>
                <input id="sync-token" className="input" type="password" placeholder="github_pat_…" value={token} onChange={(e) => setToken(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} autoComplete="off" />
              </div>
            </li>
          </ol>
          {error && <p className="small" style={{ color: 'var(--danger)', marginBottom: 10 }}>{error}</p>}
          {errInfo && (errInfo.suggest || errInfo.kind === 'notfound' || errInfo.kind === 'auth') && (
            <div className="row wrap" style={{ marginBottom: 12 }}>
              {errInfo.suggest && (
                <button className="btn small" disabled={busy} onClick={() => { setRepo(errInfo.suggest!); void check(errInfo.suggest); }}>
                  Utiliser {errInfo.suggest}
                </button>
              )}
              {(errInfo.kind === 'notfound' || errInfo.kind === 'auth') && (
                <a className="btn small" href={TOKENS_URL} target="_blank" rel="noreferrer">
                  <ExternalLink size={14} /> Voir mes clés sur GitHub
                </a>
              )}
            </div>
          )}
          <button className="btn primary" disabled={!parsed || !tok || busy} onClick={() => void check()}>
            {busy ? <Loader2 size={16} className="spin" /> : null} Vérifier
          </button>
        </>
      ) : (
        <>
          <p className="row small" style={{ gap: 6, color: 'var(--success)', marginBottom: 12 }}>
            <CheckCircle2 size={16} /> Clé valide, dépôt <b>{preview.cfg.repo}</b> privé.
          </p>
          {!p!.remote ? (
            <>
              <p>Le dépôt est vide : c'est le premier appareil. Les données de cet appareil vont y être envoyées, puis tes autres appareils pourront les récupérer.</p>
              {error && <p className="small" style={{ color: 'var(--danger)', marginTop: 10 }}>{error}</p>}
              <button className="btn primary" style={{ marginTop: 14 }} disabled={busy} onClick={() => go('merge')}>
                {busy ? <Loader2 size={16} className="spin" /> : null} Envoyer et activer
              </button>
            </>
          ) : (
            <>
              <p style={{ marginBottom: 10 }}>
                Le dépôt contient déjà des données, envoyées depuis <b>{p!.remote.device}</b> le{' '}
                {new Date(p!.remote.updatedAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}.
              </p>
              <table className="restore-table" style={{ marginBottom: 12 }}>
                <thead>
                  <tr>
                    <th />
                    <th>Dans le dépôt</th>
                    <th>Sur cet appareil</th>
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map(([label, keys]) => (
                    <tr key={label}>
                      <th>{label}</th>
                      <td>{sum(p!.remote!.counts, keys)}</td>
                      <td>{sum(p!.local.counts, keys)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {error && <p className="small" style={{ color: 'var(--danger)', marginBottom: 10 }}>{error}</p>}
              <div className="sync-choices">
                <button className="sync-choice" disabled={busy} onClick={() => go('take-remote')}>
                  <b>Utiliser les données du dépôt</b>
                  <span className="small muted">
                    {p!.local.count === 0 ? 'Cet appareil est vide : recommandé.' : 'Ce qu’il y a sur cet appareil est remplacé. À choisir si cet appareil ne contient que des essais.'}
                  </span>
                </button>
                <button className="sync-choice" disabled={busy} onClick={() => go('merge')}>
                  <b>Fusionner les deux</b>
                  <span className="small muted">Tout est gardé : ce qui existe des deux côtés prend la version la plus récente.</span>
                </button>
              </div>
            </>
          )}
          <button className="btn ghost small" style={{ marginTop: 12 }} disabled={busy} onClick={() => setPreview(null)}>
            Retour
          </button>
        </>
      )}
    </Sheet>
  );
}

function TokenSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet
      title="Changer la clé d'accès"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Annuler</button>
          <button
            className="btn primary"
            disabled={!token.trim() || busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await updateToken(token);
                toast('Nouvelle clé enregistrée');
                onClose();
              } catch (e) {
                setError((e as Error).message);
                setBusy(false);
              }
            }}
          >
            Enregistrer
          </button>
        </>
      }
    >
      <p className="small muted" style={{ marginBottom: 12 }}>
        Utile quand la clé a expiré. Crée une nouvelle clé (même réglages : dépôt mon-espace-donnees, Contents : Read and write) puis colle-la ici. Tes données ne changent pas.
      </p>
      <a className="btn small" href={NEW_TOKEN_URL} target="_blank" rel="noreferrer" style={{ marginBottom: 12 }}>
        <ExternalLink size={14} /> Nouvelle clé sur GitHub
      </a>
      <div className="field">
        <label htmlFor="sync-token2">Nouvelle clé</label>
        <input id="sync-token2" className="input" type="password" placeholder="github_pat_…" value={token} onChange={(e) => setToken(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} autoComplete="off" />
      </div>
      {error && <p className="small" style={{ color: 'var(--danger)' }}>{error}</p>}
    </Sheet>
  );
}
