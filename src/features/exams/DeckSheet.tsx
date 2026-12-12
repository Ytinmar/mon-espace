import { FileUp, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { deleteCard, deleteDeck, resetCard, saveCard, saveDeck } from '../../data/actions';
import { useCards, useExams, useToday } from '../../data/hooks';
import type { Card, Deck } from '../../data/types';
import { formatShort } from '../../domain/dates';
import { deckStats, intervalLabel, isNew, MATURE_DAYS } from '../../domain/cards';
import { ColorPicker, ConfirmButton, Segmented, Sheet, useToast } from '../../ui/components';

const NEW_LIMITS = [10, 20, 30, 50, 0];

/** Paquet : réglages et liste des fiches (ajout, modification, suppression). */
export function DeckSheet(props: { deck: Deck; isNew: boolean; onClose: () => void; onImport?: () => void }) {
  const [d, setD] = useState<Deck>(props.deck);
  const cards = useCards();
  const exams = useExams() ?? [];
  const today = useToday();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<{ id?: string; front: string; back: string } | null>(null);
  const set = (patch: Partial<Deck>) => setD((x) => ({ ...x, ...patch }));
  const mine = useMemo(() => (cards ?? []).filter((c) => c.deckId === d.id).sort((a, b) => a.createdAt - b.createdAt), [cards, d.id]);
  const shown = q.trim() ? mine.filter((c) => (c.front + ' ' + c.back).toLowerCase().includes(q.trim().toLowerCase())) : mine;
  const st = deckStats(d, cards ?? [], today);
  const valid = d.name.trim().length > 0;

  const close = async () => {
    // les réglages du paquet sont enregistrés en quittant (s'il a un nom)
    if (valid && !props.isNew) await saveDeck({ ...d, name: d.name.trim() });
    props.onClose();
  };

  const saveEdit = async () => {
    if (!edit || !edit.front.trim() || !edit.back.trim()) return;
    if (props.isNew) await saveDeck({ ...d, name: d.name.trim() });
    await saveCard(d.id, edit.front.trim(), edit.back.trim(), edit.id);
    toast(edit.id ? 'Fiche modifiée' : 'Fiche ajoutée');
    setEdit(edit.id ? null : { front: '', back: '' });
  };

  const status = (c: Card) =>
    isNew(c) ? 'Nouvelle' : c.interval === 0 ? 'À revoir aujourd’hui' : c.due <= today ? 'À revoir' : `${c.interval >= MATURE_DAYS ? 'Sue' : 'En cours'} · revient ${formatShort(c.due).toLowerCase()} (${intervalLabel(c.interval)})`;

  return (
    <Sheet
      title={props.isNew ? 'Nouveau paquet' : d.name || 'Paquet'}
      onClose={() => void close()}
      footer={
        <>
          {props.isNew ? (
            <span />
          ) : (
            <ConfirmButton
              label="Supprimer le paquet"
              confirmLabel={`Supprimer ${mine.length} fiche${mine.length > 1 ? 's' : ''} ?`}
              onConfirm={async () => {
                await deleteDeck(d.id);
                toast('Paquet supprimé');
                props.onClose();
              }}
            />
          )}
          <button
            className="btn primary"
            disabled={!valid}
            onClick={async () => {
              await saveDeck({ ...d, name: d.name.trim() });
              if (props.isNew) toast('Paquet créé');
              props.onClose();
            }}
          >
            {props.isNew ? 'Créer le paquet' : 'Terminé'}
          </button>
        </>
      }
    >
      <input className="input title-input" placeholder="Nom du paquet (ex. Droit civil – chapitre 3)" aria-label="Nom du paquet" value={d.name} autoFocus={props.isNew} onChange={(e) => set({ name: e.target.value })} />
      <div className="field-row" style={{ marginTop: 14 }}>
        <div className="field">
          <label htmlFor="deck-exam">Examen</label>
          <select id="deck-exam" className="select" value={d.examId ?? ''} onChange={(e) => set({ examId: e.target.value || undefined })}>
            <option value="">Aucun</option>
            {exams.map((x) => (
              <option key={x.id} value={x.id}>{x.subject}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Couleur</label>
          <ColorPicker value={d.color} onChange={(color) => set({ color })} />
        </div>
      </div>
      <div className="field">
        <label>Nouvelles fiches par jour, au plus</label>
        <Segmented value={d.newPerDay} options={NEW_LIMITS.map((n) => ({ value: n, label: n ? String(n) : 'Toutes' }))} onChange={(newPerDay) => set({ newPerDay })} label="Nouvelles fiches par jour" />
        <span className="small muted">Les fiches déjà commencées reviennent toujours à leur date, sans limite.</span>
      </div>

      {!props.isNew && (
        <p className="small muted" style={{ margin: '4px 0 10px' }}>
          {st.total} fiche{st.total > 1 ? 's' : ''} · {st.fresh} nouvelle{st.fresh > 1 ? 's' : ''} · {st.learning} en cours · {st.mature} sue{st.mature > 1 ? 's' : ''} (revue{st.mature > 1 ? 's' : ''} au plus tous les {MATURE_DAYS} jours)
        </p>
      )}

      <div className="row wrap" style={{ gap: 8, margin: '8px 0 12px' }}>
        <button className="btn small" disabled={!valid} onClick={() => setEdit({ front: '', back: '' })}>
          <Plus size={14} /> Ajouter une fiche
        </button>
        {props.onImport && !props.isNew && (
          <button
            className="btn small"
            onClick={async () => {
              await saveDeck({ ...d, name: d.name.trim() });
              props.onImport!();
            }}
          >
            <FileUp size={14} /> Importer
          </button>
        )}
      </div>

      {edit && (
        <div className="card-edit">
          <textarea className="textarea" placeholder="Question" aria-label="Question" value={edit.front} autoFocus onChange={(e) => setEdit({ ...edit, front: e.target.value })} />
          <textarea className="textarea" placeholder="Réponse" aria-label="Réponse" value={edit.back} onChange={(e) => setEdit({ ...edit, back: e.target.value })} />
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <button className="btn small" onClick={() => setEdit(null)}>Annuler</button>
            <button className="btn small primary" disabled={!edit.front.trim() || !edit.back.trim()} onClick={saveEdit}>
              {edit.id ? 'Enregistrer' : 'Ajouter'}
            </button>
          </div>
        </div>
      )}

      {mine.length > 8 && (
        <div className="row" style={{ gap: 6, marginBottom: 8 }}>
          <Search size={16} className="muted" />
          <input className="input" placeholder="Chercher une fiche" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      <div className="card-list">
        {shown.map((c) => (
          <div key={c.id} className="card-row">
            <div className="grow">
              <b>{c.front}</b>
              <span>{c.back}</span>
              <span className="small faint">{status(c)}</span>
            </div>
            <div className="card-row-actions">
              <button className="icon-btn" aria-label="Modifier la fiche" onClick={() => setEdit({ id: c.id, front: c.front, back: c.back })}>
                <Pencil size={16} />
              </button>
              {!isNew(c) && (
                <button className="icon-btn" aria-label="Recommencer cette fiche à zéro" title="Recommencer à zéro" onClick={async () => { await resetCard(c.id); toast('Fiche remise à zéro'); }}>
                  <RotateCcw size={16} />
                </button>
              )}
              <button className="icon-btn" aria-label="Supprimer la fiche" onClick={async () => { await deleteCard(c.id); toast('Fiche supprimée'); }}>
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))}
        {mine.length === 0 && !edit && <p className="small muted">Aucune fiche pour l'instant : ajoute-en ou importe celles créées par Claude.</p>}
      </div>
    </Sheet>
  );
}
