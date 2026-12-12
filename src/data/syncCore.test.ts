import { describe, expect, it } from 'vitest';
import { fromBase64, localDiff, mergeSnapshots, parseRepo, sameContent, stable, toBase64, type SyncSnapshot } from './syncCore';

const TABLES = ['settings', 'tasks', 'xp'] as const;
const keyOf = (t: string, r: Record<string, unknown>) => String(r[t === 'xp' ? 'key' : 'id']);
const snap = (p: Partial<Record<(typeof TABLES)[number], Record<string, unknown>[]>>, tombstones: SyncSnapshot['tombstones'] = []): SyncSnapshot => ({
  tables: { settings: [], tasks: [], xp: [], ...p },
  tombstones,
});
const NOW = 2_000_000_000_000;

describe('fusion', () => {
  it('sans dépôt : tout l’état local est envoyé', () => {
    const l = snap({ tasks: [{ id: 'a', _m: 1 }] });
    expect(mergeSnapshots(l, null, TABLES, keyOf, NOW).tables.tasks).toEqual([{ id: 'a', _m: 1 }]);
  });

  it('garde la version la plus récente de chaque élément et réunit le reste', () => {
    const l = snap({ tasks: [{ id: 'a', title: 'iPad', _m: 10 }, { id: 'b', _m: 5 }] });
    const r = snap({ tasks: [{ id: 'a', title: 'iPhone', _m: 20 }, { id: 'c', _m: 7 }] });
    const m = mergeSnapshots(l, r, TABLES, keyOf, NOW);
    expect(m.tables.tasks.map((t) => [t.id, t.title])).toEqual([['a', 'iPhone'], ['b', undefined], ['c', undefined]]);
  });

  it('une suppression récente l’emporte, une modification postérieure fait revivre l’élément', () => {
    const l = snap({ tasks: [{ id: 'a', _m: 10 }, { id: 'b', _m: 30 }] });
    const r = snap({}, [
      { key: 'tasks:a', table: 'tasks', id: 'a', at: 20 },
      { key: 'tasks:b', table: 'tasks', id: 'b', at: 20 },
    ]);
    const m = mergeSnapshots(l, r, TABLES, keyOf, 100);
    expect(m.tables.tasks.map((t) => t.id)).toEqual(['b']);
    expect(m.tombstones.map((t) => t.key)).toEqual(['tasks:a']); // la trace de b ne sert plus
  });

  it('XP retirée sur un appareil : retirée partout', () => {
    const l = snap({ xp: [{ key: 'task:a:once', amount: 10, createdAt: 5, _m: 5 }] });
    const r = snap({ xp: [] }, [{ key: 'xp:task:a:once', table: 'xp', id: 'task:a:once', at: 9 }]);
    expect(mergeSnapshots(l, r, TABLES, keyOf, 100).tables.xp).toEqual([]);
  });

  it('les éléments créés avant la synchronisation utilisent updatedAt / createdAt', () => {
    const l = snap({ tasks: [{ id: 'a', title: 'vieux', updatedAt: 100 }] });
    const r = snap({ tasks: [{ id: 'a', title: 'récent', updatedAt: 200 }] });
    expect(mergeSnapshots(l, r, TABLES, keyOf, NOW).tables.tasks[0].title).toBe('récent');
  });

  it('égalité d’horodatage : même choix sur les deux appareils (pas d’aller-retour sans fin)', () => {
    const x = { id: 'a', title: 'x', _m: 5 };
    const y = { id: 'a', title: 'y', _m: 5 };
    const m1 = mergeSnapshots(snap({ tasks: [x] }), snap({ tasks: [y] }), TABLES, keyOf, NOW);
    const m2 = mergeSnapshots(snap({ tasks: [y] }), snap({ tasks: [x] }), TABLES, keyOf, NOW);
    expect(m1.tables.tasks).toEqual(m2.tables.tasks);
  });

  it('réglages : le plus récent gagne, mais minuteur, dernière sauvegarde et badges annoncés restent ceux de l’appareil', () => {
    const l = snap({ settings: [{ id: 'main', theme: 'dark', focusTimer: { running: true }, lastExportAt: 1, badgesSeen: ['a'], _m: 10 }] });
    const r = snap({ settings: [{ id: 'main', theme: 'light', _m: 20 }] });
    const s = mergeSnapshots(l, r, TABLES, keyOf, NOW).tables.settings[0];
    expect(s.theme).toBe('light');
    expect(s.focusTimer).toEqual({ running: true });
    expect(s.lastExportAt).toBe(1);
    expect(s.badgesSeen).toEqual(['a']);
  });

  it('ordre des propriétés indifférent pour décider s’il faut renvoyer', () => {
    const a = snap({ tasks: [{ id: 'a', x: 1, _m: 1 }] });
    const b = snap({ tasks: [{ _m: 1, x: 1, id: 'a' }] });
    expect(sameContent(a, b, TABLES)).toBe(true);
    // les champs propres à l'appareil ne déclenchent pas d'envoi
    expect(sameContent(snap({ settings: [{ id: 'main', focusTimer: { x: 1 } }] }), snap({ settings: [{ id: 'main' }] }), TABLES)).toBe(true);
  });

  it('les vieilles traces de suppression finissent par être oubliées', () => {
    const r = snap({}, [{ key: 'tasks:z', table: 'tasks', id: 'z', at: NOW - 400 * 86_400_000 }]);
    expect(mergeSnapshots(snap({}), r, TABLES, keyOf, NOW).tombstones).toEqual([]);
  });

  it('différences locales : écrire seulement ce qui change', () => {
    const d = localDiff('tasks', [{ id: 'a', v: 1 }, { id: 'b', v: 1 }], [{ id: 'a', v: 1 }, { id: 'c', v: 2 }], keyOf);
    expect(d.put).toEqual([{ id: 'c', v: 2 }]);
    expect(d.del).toEqual(['b']);
  });
});

describe('outils', () => {
  it('base64 UTF-8 aller-retour (accents, emoji, gros texte)', () => {
    const t = 'Réviser l’été 🌱 ' + 'é'.repeat(100_000);
    expect(fromBase64(toBase64(t))).toBe(t);
  });
  it('JSON stable', () => {
    expect(stable({ b: 1, a: [{ d: 1, c: undefined }] })).toBe('{"a":[{"d":1}],"b":1}');
  });
  it('nom du dépôt à partir d’un lien', () => {
    expect(parseRepo('https://github.com/Ytinmar/mon-espace-donnees')).toBe('Ytinmar/mon-espace-donnees');
    expect(parseRepo(' Ytinmar/mon-espace-donnees.git ')).toBe('Ytinmar/mon-espace-donnees');
    expect(parseRepo('github.com/Ytinmar/mon-espace-donnees/')).toBe('Ytinmar/mon-espace-donnees');
    expect(parseRepo('mon-espace-donnees')).toBeNull();
  });
});
