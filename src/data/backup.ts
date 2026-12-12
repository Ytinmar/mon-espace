import { BACKUP_TABLES, db } from './db';
import { todayKey } from '../domain/dates';

export const BACKUP_FORMAT = 'mon-espace-backup';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  device?: string; // appareil d'origine (iPad, iPhone, ordinateur)
  tables: Record<string, unknown[]>;
}

/** Type d'appareil, pour nommer les sauvegardes (l'iPad se présente comme un Mac tactile). */
export function deviceName(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  return 'ordinateur';
}

/** Nom du fichier : appareil, date et heure, pour ne jamais confondre deux sauvegardes. */
export function backupFileName(now = new Date()): string {
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `mon-espace-${deviceName()}-${todayKey(now)}-${hh}h${mm}.json`;
}

/** Nombre d'éléments par table sur cet appareil (pour comparer avec une sauvegarde). */
export async function currentCounts(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const t of BACKUP_TABLES) counts[t] = await db.table(t).count();
  return counts;
}

export async function buildBackup(): Promise<BackupFile> {
  const tables: Record<string, unknown[]> = {};
  await db.transaction('r', BACKUP_TABLES.map((t) => db.table(t)), async () => {
    for (const t of BACKUP_TABLES) tables[t] = await db.table(t).toArray();
  });
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), device: deviceName(), tables };
}

/**
 * Exporte toutes les données dans un fichier JSON.
 * Sur iPad/iPhone : ouvre la feuille de partage (« Enregistrer dans Fichiers », AirDrop, iCloud Drive…).
 * Ailleurs : téléchargement classique.
 */
export async function exportBackup(): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const data = await buildBackup();
  const name = backupFileName();
  const file = new File([JSON.stringify(data, null, 1)], name, { type: 'application/json' });
  const result = await saveFile(file, 'Sauvegarde Mon espace');
  if (result !== 'cancelled') await markExported();
  return result;
}

/**
 * Enregistre un fichier : feuille de partage sur iPad/iPhone (« Enregistrer dans Fichiers »…),
 * téléchargement classique ailleurs.
 */
export async function saveFile(file: File, title: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] }) && isTouchDevice()) {
    try {
      await nav.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'cancelled';
      // sinon : on tente le téléchargement
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}

async function markExported() {
  await db.settings.update('main', { lastExportAt: Date.now() });
}

function isTouchDevice() {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
}

export interface ImportSummary {
  exportedAt: string;
  device?: string;
  counts: Record<string, number>;
}

/** Lit et vérifie un fichier de sauvegarde, sans rien modifier. */
export async function readBackup(file: File): Promise<{ data: BackupFile; summary: ImportSummary }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("Ce fichier n'est pas un fichier JSON valide.");
  }
  const d = parsed as Partial<BackupFile>;
  if (!d || d.format !== BACKUP_FORMAT || typeof d.tables !== 'object' || !d.tables) {
    throw new Error("Ce fichier n'est pas une sauvegarde de Mon espace.");
  }
  if ((d.version ?? 0) > BACKUP_VERSION) {
    throw new Error("Cette sauvegarde vient d'une version plus récente de l'application. Mets l'application à jour d'abord.");
  }
  const counts: Record<string, number> = {};
  for (const t of BACKUP_TABLES) {
    const rows = d.tables[t];
    if (rows !== undefined && !Array.isArray(rows)) throw new Error(`Sauvegarde endommagée (table ${t}).`);
    counts[t] = rows?.length ?? 0;
  }
  return { data: d as BackupFile, summary: { exportedAt: d.exportedAt ?? '', device: typeof d.device === 'string' ? d.device : undefined, counts } };
}

/** Remplace toutes les données actuelles par celles de la sauvegarde (opération atomique). */
export async function restoreBackup(data: BackupFile): Promise<void> {
  await db.transaction('rw', BACKUP_TABLES.map((t) => db.table(t)), async () => {
    for (const t of BACKUP_TABLES) {
      await db.table(t).clear();
      const rows = data.tables[t];
      if (rows?.length) await db.table(t).bulkPut(rows);
    }
  });
}

/** Demande au navigateur de ne pas effacer les données en cas de manque d'espace. */
export async function requestPersistence(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  try {
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export async function storageInfo(): Promise<{ persisted: boolean | null; usage?: number }> {
  let persisted: boolean | null = null;
  let usage: number | undefined;
  try {
    if (navigator.storage?.persisted) persisted = await navigator.storage.persisted();
    if (navigator.storage?.estimate) usage = (await navigator.storage.estimate()).usage;
  } catch {
    /* ignoré */
  }
  return { persisted, usage };
}
