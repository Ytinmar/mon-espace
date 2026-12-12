import { ClipboardCopy, FileUp } from 'lucide-react';
import { useRef, useState } from 'react';
import { importCards, newDeck, saveDeck } from '../../data/actions';
import { useDecks, useExams, useToday } from '../../data/hooks';
import { CLAUDE_PROMPT, parseCards, type ParsedCards } from '../../domain/cards';
import { sortExams } from '../../domain/exams';
import { Sheet, useToast } from '../../ui/components';

const MAX_CARDS = 3000;

/** Importer des fiches : fichier créé par Claude (fiches.json), CSV, ou texte collé. */
export function ImportSheet(props: { deckId?: string; onClose: () => void; onDone?: (deckId: string) => void }) {
  const decks = useDecks() ?? [];
  const exams = useExams() ?? [];
  const today = useToday();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedCards | null>(null);
  const [source, setSource] = useState('');
  const [paste, setPaste] = useState('');
  const [target, setTarget] = useState<string>(props.deckId ?? 'new');
  const [name, setName] = useState('');
  const [examId, setExamId] = useState('');
  const [busy, setBusy] = useState(false);
  const upcoming = sortExams(exams, today).upcoming;

  const read = (text: string, from: string) => {
    const r = parseCards(text);
    setParsed(r);
    setSource(from);
    if (r.name && !name) setName(r.name);
    if (!r.cards.length) toast('Aucune fiche trouvée : vérifie le format (voir la demande à copier pour Claude).');
  };

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(CLAUDE_PROMPT);
      toast('Demande copiée : colle-la dans Claude avec ton PDF');
    } catch {
      toast('Copie impossible : sélectionne le texte et copie-le à la main');
    }
  };

  const doImport = async () => {
    if (!parsed?.cards.length) return;
    setBusy(true);
    let deckId = target;
    if (target === 'new') {
      const d = newDeck({ name: name.trim() || 'Fiches importées', examId: examId || undefined, color: examId ? exams.find((e) => e.id === examId)?.color ?? '#9b4dca' : '#9b4dca' });
      await saveDeck(d);
      deckId = d.id;
    }
    const r = await importCards(deckId, parsed.cards.slice(0, MAX_CARDS));
    toast(`${r.added} fiche${r.added > 1 ? 's' : ''} importée${r.added > 1 ? 's' : ''}${r.duplicates ? ` (${r.duplicates} déjà présente${r.duplicates > 1 ? 's' : ''}, ignorée${r.duplicates > 1 ? 's' : ''})` : ''}`);
    props.onClose();
    props.onDone?.(deckId);
  };

  return (
    <Sheet
      title="Importer des fiches"
      onClose={props.onClose}
      footer={
        <>
          <span />
          <div className="row">
            <button className="btn" onClick={props.onClose}>Annuler</button>
            <button className="btn primary" disabled={!parsed?.cards.length || busy || (target === 'new' && !name.trim())} onClick={doImport}>
              Importer {parsed?.cards.length ? Math.min(parsed.cards.length, MAX_CARDS) : ''} fiche{(parsed?.cards.length ?? 0) > 1 ? 's' : ''}
            </button>
          </div>
        </>
      }
    >
      <ol className="sync-steps">
        <li>
          <b>Demande à Claude de créer tes fiches.</b> Copie cette demande, ouvre Claude, joins le PDF de ton cours et colle la demande.
          <button className="btn small" onClick={copyPrompt}>
            <ClipboardCopy size={14} /> Copier la demande pour Claude
          </button>
          <details className="small muted">
            <summary>Voir la demande</summary>
            <pre className="prompt-box">{CLAUDE_PROMPT}</pre>
          </details>
          <span className="small muted">Claude te donne un fichier <code>fiches.json</code> : touche-le puis « Enregistrer dans Fichiers ». Un long cours ? Fais un chapitre à la fois.</span>
        </li>
        <li>
          <b>Importe le fichier</b> (ou colle la réponse de Claude).
          <button className="btn small" onClick={() => fileRef.current?.click()}>
            <FileUp size={14} /> Choisir le fichier
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.csv,.tsv,.txt,application/json,text/csv,text/plain"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) read(await f.text(), f.name);
            }}
          />
          <textarea
            className="textarea"
            style={{ minHeight: 90, width: '100%', marginTop: 4 }}
            placeholder={'…ou colle ici le texte de la réponse de Claude.\nAutre format accepté : une fiche par ligne « question ; réponse ».'}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            onBlur={() => paste.trim() && read(paste, 'texte collé')}
          />
          {paste.trim() && source !== 'texte collé' && (
            <button className="btn small" onClick={() => read(paste, 'texte collé')}>
              Lire le texte collé
            </button>
          )}
        </li>
        {parsed && (
          <li>
            <b>
              {parsed.cards.length} fiche{parsed.cards.length > 1 ? 's' : ''} trouvée{parsed.cards.length > 1 ? 's' : ''}
            </b>{' '}
            <span className="small muted">
              ({source}
              {parsed.skipped ? `, ${parsed.skipped} ligne${parsed.skipped > 1 ? 's' : ''} ignorée${parsed.skipped > 1 ? 's' : ''}` : ''}
              {parsed.cards.length > MAX_CARDS ? `, seules les ${MAX_CARDS} premières seront importées` : ''})
            </span>
            {parsed.cards.length > 0 && (
              <>
                <div className="import-preview">
                  {parsed.cards.slice(0, 3).map((c, i) => (
                    <div key={i}>
                      <b>{c.front}</b>
                      <span>{c.back}</span>
                    </div>
                  ))}
                  {parsed.cards.length > 3 && <span className="small muted">… et {parsed.cards.length - 3} autres</span>}
                </div>
                <div className="field" style={{ width: '100%' }}>
                  <label htmlFor="imp-target">Ajouter dans</label>
                  <select id="imp-target" className="select" value={target} onChange={(e) => setTarget(e.target.value)}>
                    <option value="new">Un nouveau paquet</option>
                    {decks.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
                {target === 'new' && (
                  <>
                    <div className="field" style={{ width: '100%' }}>
                      <label htmlFor="imp-name">Nom du paquet</label>
                      <input id="imp-name" className="input" value={name} placeholder="Ex. Droit civil – chapitre 3" onChange={(e) => setName(e.target.value)} />
                    </div>
                    {upcoming.length > 0 && (
                      <div className="field" style={{ width: '100%' }}>
                        <label htmlFor="imp-exam">Pour l'examen (facultatif)</label>
                        <select id="imp-exam" className="select" value={examId} onChange={(e) => setExamId(e.target.value)}>
                          <option value="">Aucun</option>
                          {upcoming.map((x) => (
                            <option key={x.id} value={x.id}>{x.subject}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </li>
        )}
      </ol>
    </Sheet>
  );
}
