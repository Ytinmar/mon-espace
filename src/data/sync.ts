// Synchronisation entre appareils via un dépôt GitHub PRIVÉ appartenant à l'utilisateur.
// La clé d'accès reste sur l'appareil (localStorage) : elle n'est ni dans les sauvegardes ni dans le dépôt.
import { useEffect, useState } from 'react';
import { deviceName } from './backup';
import { db, markRemote, onLocalChange, SYNC_TABLES } from './db';
import { SYNC_FORMAT, SYNC_VERSION, fromBase64, localDiff, mergeSnapshots, remoteForm, sameContent, toBase64, type SyncFile, type SyncSnapshot, type Tombstone } from './syncCore';

const CONFIG_KEY = 'mon-espace-sync';
const STATE_KEY = 'mon-espace-sync-state';
const API = 'https://api.github.com';
export const SYNC_PATH = 'mon-espace.json';

export interface SyncConfig {
  repo: string; // « propriétaire/dépôt »
  token: string;
}

export type SyncErrorKind = 'auth' | 'notfound' | 'public' | 'network' | 'conflict' | 'other';

export interface SyncState {
  lastSyncAt?: number;
  lastError?: { kind: SyncErrorKind; message: string; at: number };
  running?: boolean;
  /** modification locale pas encore envoyée */
  dirty?: boolean;
}

export class SyncError extends Error {
  /** nom de dépôt proposé à la place (diagnostic) */
  suggest?: string;
  constructor(public kind: SyncErrorKind, message: string, suggest?: string) {
    super(message);
    this.suggest = suggest;
  }
}

// ---------- configuration et état (propres à l'appareil) ----------

export function getConfig(): SyncConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    return raw ? (JSON.parse(raw) as SyncConfig) : null;
  } catch {
    return null;
  }
}

function setConfig(c: SyncConfig | null) {
  if (c) localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
  else localStorage.removeItem(CONFIG_KEY);
}

function readState(): SyncState {
  try {
    return JSON.parse(localStorage.getItem(STATE_KEY) ?? '{}') as SyncState;
  } catch {
    return {};
  }
}

let state: SyncState = readState();
const listeners = new Set<() => void>();
function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  const { running, ...persist } = state;
  void running;
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(persist));
  } catch {
    /* ignoré */
  }
  listeners.forEach((l) => l());
}

export function getSyncState(): SyncState {
  return state;
}

/** État de la synchronisation, mis à jour en direct. */
export function useSync(): { config: SyncConfig | null; state: SyncState } {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return { config: getConfig(), state };
}

// ---------- API GitHub ----------

async function gh(cfg: SyncConfig, path: string, init: RequestInit = {}, accept = 'application/vnd.github+json'): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: accept,
        Authorization: `Bearer ${cfg.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    throw new SyncError('network', 'Pas de connexion à Internet (ou GitHub injoignable).');
  }
  if (res.status === 401) throw new SyncError('auth', 'La clé d’accès GitHub est refusée : elle a peut-être expiré ou été supprimée. Crée une nouvelle clé et colle-la ici.');
  if (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0') throw new SyncError('network', 'Trop de demandes envoyées à GitHub : la synchronisation reprendra dans quelques minutes.');
  if (res.status === 403) throw new SyncError('auth', 'La clé d’accès n’a pas le droit d’écrire dans ce dépôt. Vérifie la permission « Contents : Read and write ».');
  return res;
}

const contentsPath = (cfg: SyncConfig) => `/repos/${cfg.repo}/contents/${SYNC_PATH}`;

/** Vérifie la clé et le dépôt (qui doit être privé). */
export async function checkRepo(cfg: SyncConfig): Promise<void> {
  const res = await gh(cfg, `/repos/${cfg.repo}`);
  if (res.status === 404) throw await diagnoseNotFound(cfg);
  if (!res.ok) throw new SyncError('other', `GitHub a répondu une erreur (${res.status}).`);
  const repo = (await res.json()) as { private?: boolean };
  if (!repo.private) throw new SyncError('public', 'Ce dépôt est PUBLIC : tes données seraient visibles par tout le monde. Rends-le privé (Settings du dépôt → Change visibility) ou crée un dépôt privé.');
}

/** GitHub répond « introuvable » aussi quand la clé n'a pas accès au dépôt : on cherche la vraie raison. */
async function diagnoseNotFound(cfg: SyncConfig): Promise<SyncError> {
  const [owner, name] = cfg.repo.split('/');
  let login = '';
  let repos: { full_name: string; private?: boolean }[] | null = null;
  try {
    const r = await gh(cfg, '/user');
    if (r.ok) login = ((await r.json()) as { login?: string }).login ?? '';
  } catch {
    /* diagnostic seulement */
  }
  try {
    const r = await gh(cfg, '/user/repos?per_page=100&sort=updated');
    if (r.ok) repos = (await r.json()) as { full_name: string; private?: boolean }[];
  } catch {
    /* diagnostic seulement */
  }
  if (login && login.toLowerCase() !== owner.toLowerCase())
    return new SyncError('notfound', `Cette clé appartient au compte GitHub « ${login} », pas à « ${owner} » : le nom du dépôt doit commencer par ${login}/.`, `${login}/${name}`);
  const priv = (repos ?? []).filter((r) => r.private);
  if (repos && priv.length === 0)
    return new SyncError(
      'notfound',
      'La clé n’a accès à aucun dépôt privé. Le plus probable : à « Repository access », la clé est restée sur « Public repositories » (le choix par défaut de GitHub). Modifie la clé sur GitHub (bouton ci-dessous, puis « Edit ») : choisis « Only select repositories » → mon-espace-donnees, et vérifie « Contents : Read and write ». Si le dépôt n’existe pas encore, crée-le d’abord (étape 1).',
    );
  if (priv.length) {
    const similar = priv.find((r) => /mon.?espace|donn/i.test(r.full_name.split('/')[1] ?? ''));
    const names = priv.slice(0, 5).map((r) => r.full_name).join(', ');
    return new SyncError(
      'notfound',
      `La clé a accès à : ${names}${priv.length > 5 ? '…' : ''} — mais pas à « ${cfg.repo} ». Vérifie le nom du dépôt, ou ajoute-le à la clé sur GitHub (« Only select repositories »).`,
      similar && similar.full_name.toLowerCase() !== cfg.repo.toLowerCase() ? similar.full_name : undefined,
    );
  }
  return new SyncError('notfound', 'Dépôt introuvable : vérifie son nom, qu’il a bien été créé, et que la clé a accès à ce dépôt (« Only select repositories »).');
}

interface Remote {
  file: SyncFile;
  sha: string;
}

export async function fetchRemote(cfg: SyncConfig): Promise<Remote | null> {
  const res = await gh(cfg, contentsPath(cfg));
  if (res.status === 404) return null;
  if (!res.ok) throw new SyncError('other', `Lecture impossible sur GitHub (${res.status}).`);
  const meta = (await res.json()) as { sha: string; content?: string; encoding?: string; size?: number };
  let text: string;
  if (meta.content && meta.encoding === 'base64') text = fromBase64(meta.content);
  else {
    // fichier de plus de 1 Mo : contenu brut
    const raw = await gh(cfg, contentsPath(cfg), {}, 'application/vnd.github.raw+json');
    if (!raw.ok) throw new SyncError('other', `Lecture impossible sur GitHub (${raw.status}).`);
    text = await raw.text();
  }
  let file: SyncFile;
  try {
    file = JSON.parse(text) as SyncFile;
  } catch {
    throw new SyncError('other', `Le fichier ${SYNC_PATH} du dépôt est illisible.`);
  }
  if (file.format !== SYNC_FORMAT) throw new SyncError('other', `Le fichier ${SYNC_PATH} du dépôt n’a pas été créé par Mon espace.`);
  if (file.version > SYNC_VERSION) throw new SyncError('other', 'Les données du dépôt viennent d’une version plus récente de l’app : mets cet appareil à jour (Recharger).');
  return { file, sha: meta.sha };
}

async function pushRemote(cfg: SyncConfig, snap: SyncSnapshot, sha?: string): Promise<boolean> {
  const file: SyncFile = { format: SYNC_FORMAT, version: SYNC_VERSION, updatedAt: new Date().toISOString(), device: deviceName(), ...remoteForm(snap, SYNC_TABLES) };
  const res = await gh(cfg, contentsPath(cfg), {
    method: 'PUT',
    body: JSON.stringify({ message: `Synchronisation depuis ${deviceName()}`, content: toBase64(JSON.stringify(file)), ...(sha ? { sha } : {}) }),
  });
  if (res.status === 409 || res.status === 422) return false; // modifié entre-temps par l'autre appareil : on recommence
  if (res.status === 404) throw new SyncError('notfound', 'Dépôt introuvable : vérifie que la clé a bien accès à ce dépôt.');
  if (!res.ok) throw new SyncError('other', `Envoi impossible sur GitHub (${res.status}).`);
  return true;
}

// ---------- données locales ----------

const keyOf = (table: string, r: Record<string, unknown>) => String(r[table === 'xp' ? 'key' : 'id']);

async function readLocal(): Promise<SyncSnapshot> {
  const tables: SyncSnapshot['tables'] = {};
  await db.transaction('r', [...SYNC_TABLES.map((t) => db.table(t)), db.tombstones], async () => {
    for (const t of SYNC_TABLES) tables[t] = (await db.table(t).toArray()) as Record<string, unknown>[];
  });
  return { tables, tombstones: await db.tombstones.toArray() };
}

/** Écrit l'état fusionné sur l'appareil, sans le considérer comme une modification locale. */
async function applyLocal(before: SyncSnapshot, after: SyncSnapshot): Promise<number> {
  let changes = 0;
  await db.transaction('rw', [...SYNC_TABLES.map((t) => db.table(t)), db.tombstones], async (tx) => {
    markRemote(tx.idbtrans);
    for (const t of SYNC_TABLES) {
      const { put, del } = localDiff(t, before.tables[t] ?? [], after.tables[t] ?? [], keyOf);
      if (put.length) await db.table(t).bulkPut(put);
      if (del.length) await db.table(t).bulkDelete(del);
      changes += put.length + del.length;
    }
    await db.tombstones.clear();
    if (after.tombstones.length) await db.tombstones.bulkPut(after.tombstones as Tombstone[]);
  });
  return changes;
}

/** Nombre d'éléments « personnels » (tout sauf réglages et catégories par défaut). */
export function contentCount(s: SyncSnapshot): number {
  return ['tasks', 'habits', 'goals', 'journal', 'reviews', 'focus', 'projects', 'notes', 'challenges'].reduce((n, t) => n + (s.tables[t]?.length ?? 0), 0);
}

// ---------- synchronisation ----------

export type SyncMode = 'merge' | 'take-remote';

let running: Promise<number> | null = null;
let again = false;

/**
 * Récupère les données du dépôt, fusionne avec celles de l'appareil, applique le résultat ici
 * et l'envoie au dépôt si besoin. Renvoie le nombre d'éléments modifiés sur cet appareil.
 */
export function syncNow(mode: SyncMode = 'merge'): Promise<number> {
  const cfg = getConfig();
  if (!cfg) return Promise.resolve(0);
  if (running) {
    again = true;
    return running;
  }
  setState({ running: true });
  running = (async () => {
    try {
      let changed = 0;
      for (let attempt = 0; attempt < 4; attempt++) {
        const remote = await fetchRemote(cfg);
        const local = await readLocal();
        const remoteSnap = remote ? { tables: remote.file.tables, tombstones: remote.file.tombstones ?? [] } : null;
        let merged: SyncSnapshot;
        if (mode === 'take-remote' && remoteSnap) {
          // les données du dépôt remplacent celles de l'appareil (réglages propres à l'appareil conservés)
          merged = { tables: {}, tombstones: remoteSnap.tombstones };
          for (const t of SYNC_TABLES) merged.tables[t] = remoteSnap.tables[t] ?? [];
          const rs = remoteSnap.tables.settings?.[0];
          const ls = local.tables.settings?.[0];
          merged.tables.settings = rs && ls ? [{ ...rs, focusTimer: ls.focusTimer, lastExportAt: ls.lastExportAt, badgesSeen: ls.badgesSeen }] : local.tables.settings ?? [];
        } else merged = mergeSnapshots(local, remoteSnap, SYNC_TABLES, keyOf);
        changed += await applyLocal(local, merged);
        if (sameContent(merged, remoteSnap, SYNC_TABLES)) break;
        if (await pushRemote(cfg, merged, remote?.sha)) break;
        if (attempt === 3) throw new SyncError('conflict', 'L’autre appareil envoyait ses données au même moment : nouvel essai bientôt.');
        mode = 'merge';
      }
      setState({ lastSyncAt: Date.now(), lastError: undefined, dirty: false });
      return changed;
    } catch (e) {
      const err = e instanceof SyncError ? e : new SyncError('other', String((e as Error)?.message ?? e));
      setState({ lastError: { kind: err.kind, message: err.message, at: Date.now() } });
      throw err;
    } finally {
      running = null;
      setState({ running: false });
      if (again) {
        again = false;
        setTimeout(() => void syncNow().catch(() => {}), 500);
      }
    }
  })();
  return running;
}

// ---------- connexion ----------

export interface ConnectPreview {
  remote: { device: string; updatedAt: string; count: number; counts: Record<string, number> } | null;
  local: { count: number; counts: Record<string, number> };
}

const countsOf = (s: SyncSnapshot) => Object.fromEntries(Object.entries(s.tables).map(([t, rows]) => [t, rows.length]));

/** Étape 1 : vérifie la clé et le dépôt, et décrit ce qui s'y trouve déjà (sans rien modifier). */
export async function previewConnect(cfg: SyncConfig): Promise<ConnectPreview> {
  await checkRepo(cfg);
  const remote = await fetchRemote(cfg);
  const local = await readLocal();
  return {
    remote: remote
      ? { device: remote.file.device, updatedAt: remote.file.updatedAt, count: contentCount(remote.file), counts: countsOf(remote.file) }
      : null,
    local: { count: contentCount(local), counts: countsOf(local) },
  };
}

/** Étape 2 : enregistre la connexion et fait la première synchronisation. */
export async function connect(cfg: SyncConfig, mode: SyncMode): Promise<number> {
  setConfig(cfg);
  setState({ lastError: undefined, lastSyncAt: undefined });
  try {
    return await syncNow(mode);
  } catch (e) {
    setConfig(null);
    throw e;
  }
}

/** Remplace la clé (ex. clé expirée) sans toucher aux données. */
export async function updateToken(token: string): Promise<void> {
  const cfg = getConfig();
  if (!cfg) return;
  const next = { ...cfg, token: token.trim() };
  await checkRepo(next);
  setConfig(next);
  await syncNow();
}

export function disconnect() {
  setConfig(null);
  setState({ lastSyncAt: undefined, lastError: undefined, dirty: false });
}

// ---------- déclenchement automatique ----------

let timer: number | undefined;
let started = false;

function schedule(delay: number) {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (getConfig() && navigator.onLine) void syncNow().catch(() => {});
  }, delay);
}

/**
 * Synchronise : à l'ouverture, au retour sur l'app, au retour du réseau, quelques secondes après
 * une modification, en quittant l'app, et toutes les 2 minutes tant qu'elle est ouverte.
 */
export function startSync() {
  if (started) return;
  started = true;
  onLocalChange(() => {
    if (!getConfig()) return;
    if (!state.dirty) setState({ dirty: true });
    schedule(4000);
  });
  const soon = () => {
    if (!getConfig() || !navigator.onLine) return;
    if (!state.lastSyncAt || Date.now() - state.lastSyncAt > 15_000 || state.dirty) void syncNow().catch(() => {});
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') soon();
    else if (state.dirty && getConfig()) void syncNow().catch(() => {}); // envoie avant que l'app passe en arrière-plan
  });
  window.addEventListener('online', soon);
  window.setInterval(() => {
    if (document.visibilityState === 'visible') soon();
  }, 120_000);
  // à l'ouverture de l'app : toujours une synchro complète
  if (getConfig() && navigator.onLine) void syncNow().catch(() => {});
}
