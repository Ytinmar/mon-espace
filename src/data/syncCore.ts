/**
 * Fusion des données entre appareils (partie « pure », sans réseau ni base : testable).
 *
 * Principe : chaque élément porte l'heure de sa dernière modification (`_m`, posée automatiquement
 * à chaque écriture). Pour un même élément présent des deux côtés, la version la plus récente gagne.
 * Une suppression laisse une « pierre tombale » datée : elle l'emporte sur toute version plus ancienne,
 * ce qui empêche un élément supprimé sur un appareil de réapparaître depuis l'autre.
 */

export const SYNC_FORMAT = 'mon-espace-sync';
export const SYNC_VERSION = 1;

/** Réglages propres à chaque appareil : jamais envoyés, jamais écrasés (minuteur en cours, dernière sauvegarde, badges déjà annoncés). */
export const LOCAL_SETTINGS_FIELDS = ['focusTimer', 'lastExportAt', 'badgesSeen'] as const;

/** Durée de conservation des pierres tombales (un appareil absent plus longtemps pourrait voir revenir un élément supprimé). */
export const TOMBSTONE_TTL = 365 * 86_400_000;

export interface Tombstone {
  key: string; // `${table}:${clé}`
  table: string;
  id: string;
  at: number;
}

export interface SyncSnapshot {
  tables: Record<string, Record<string, unknown>[]>;
  tombstones: Tombstone[];
}

export interface SyncFile extends SyncSnapshot {
  format: typeof SYNC_FORMAT;
  version: number;
  updatedAt: string;
  device: string;
}

type Rec = Record<string, unknown>;

/** Heure de modification d'un élément (les éléments créés avant la synchronisation n'ont pas de `_m`). */
export function stampOf(r: Rec): number {
  for (const k of ['_m', 'updatedAt', 'createdAt', 'end']) {
    const v = r[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return 0;
}

/** JSON aux clés triées : deux appareils produisent la même chaîne pour le même contenu. */
export function stable(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  const o = v as Rec;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
    .join(',')}}`;
}

/** Retire les champs propres à l'appareil (avant envoi ou comparaison). */
export function sharedSettings(s: Rec): Rec {
  const out: Rec = { ...s };
  for (const f of LOCAL_SETTINGS_FIELDS) delete out[f];
  return out;
}

/** Choix déterministe entre deux versions : la plus récente, et à égalité la même des deux côtés. */
function pick(a: Rec, b: Rec): Rec {
  const sa = stampOf(a);
  const sb = stampOf(b);
  if (sa !== sb) return sa > sb ? a : b;
  return stable(a) >= stable(b) ? a : b;
}

export type KeyOf = (table: string, r: Rec) => string;

/**
 * Fusionne l'état local et l'état distant.
 * `tables` : tables à synchroniser ; `settings` est traité à part (une seule ligne, champs locaux conservés).
 */
export function mergeSnapshots(local: SyncSnapshot, remote: SyncSnapshot | null, tables: readonly string[], keyOf: KeyOf, now = Date.now()): SyncSnapshot {
  if (!remote) return { tables: { ...local.tables }, tombstones: local.tombstones.filter((t) => now - t.at < TOMBSTONE_TTL) };

  // pierres tombales : la plus récente par clé
  const tombs = new Map<string, Tombstone>();
  for (const t of [...local.tombstones, ...remote.tombstones]) {
    const cur = tombs.get(t.key);
    if (!cur || t.at > cur.at) tombs.set(t.key, t);
  }

  const out: Record<string, Rec[]> = {};
  for (const table of tables) {
    const l = local.tables[table] ?? [];
    const r = remote.tables[table] ?? [];
    if (table === 'settings') {
      const ls = l[0];
      const rs = r[0];
      if (!ls || !rs) {
        out.settings = ls ? [ls] : rs ? [rs] : [];
        continue;
      }
      const winner = pick(sharedSettings(ls), sharedSettings(rs));
      const merged: Rec = { ...winner };
      for (const f of LOCAL_SETTINGS_FIELDS) if (ls[f] !== undefined) merged[f] = ls[f];
      out.settings = [merged];
      continue;
    }
    const byKey = new Map<string, Rec>();
    for (const x of r) byKey.set(keyOf(table, x), x);
    for (const x of l) {
      const k = keyOf(table, x);
      const other = byKey.get(k);
      byKey.set(k, other ? pick(x, other) : x);
    }
    const kept: Rec[] = [];
    for (const [k, x] of byKey) {
      const t = tombs.get(`${table}:${k}`);
      if (t && t.at >= stampOf(x)) continue; // supprimé après sa dernière modification
      if (t) tombs.delete(`${table}:${k}`); // recréé depuis : la pierre tombale ne sert plus
      kept.push(x);
    }
    kept.sort((a, b) => (keyOf(table, a) < keyOf(table, b) ? -1 : 1));
    out[table] = kept;
  }
  return { tables: out, tombstones: [...tombs.values()].filter((t) => now - t.at < TOMBSTONE_TTL).sort((a, b) => (a.key < b.key ? -1 : 1)) };
}

/** Contenu à envoyer (réglages sans les champs locaux), sous forme comparable. */
export function remoteForm(s: SyncSnapshot, tables: readonly string[]): SyncSnapshot {
  const t: Record<string, Rec[]> = {};
  for (const name of tables) t[name] = name === 'settings' ? (s.tables.settings ?? []).map(sharedSettings) : s.tables[name] ?? [];
  return { tables: t, tombstones: s.tombstones };
}

export function sameContent(a: SyncSnapshot, b: SyncSnapshot | null, tables: readonly string[]): boolean {
  if (!b) return false;
  return stable(remoteForm(a, tables)) === stable(remoteForm(b, tables));
}

/** Différences à appliquer localement pour une table : éléments à écrire et clés à supprimer. */
export function localDiff(table: string, before: Rec[], after: Rec[], keyOf: KeyOf): { put: Rec[]; del: string[] } {
  const old = new Map(before.map((x) => [keyOf(table, x), x]));
  const put: Rec[] = [];
  const seen = new Set<string>();
  for (const x of after) {
    const k = keyOf(table, x);
    seen.add(k);
    const o = old.get(k);
    if (!o || stable(o) !== stable(x)) put.push(x);
  }
  const del = [...old.keys()].filter((k) => !seen.has(k));
  return { put, del };
}

// ---------- Encodage pour l'API GitHub (contenu en base64, UTF-8) ----------

export function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function fromBase64(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** « Ytinmar/mon-espace-donnees », un lien github.com ou un lien .git → « propriétaire/dépôt ». */
export function parseRepo(input: string): string | null {
  const s = input.trim().replace(/\.git$/, '').replace(/\/+$/, '');
  const m = s.match(/^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/);
  return m ? `${m[1]}/${m[2]}` : null;
}
