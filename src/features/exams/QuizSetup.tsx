import { Timer } from 'lucide-react';
import { useState } from 'react';
import { useCards, useDecks, useExams, useToday } from '../../data/hooks';
import { Check, Segmented, Sheet } from '../../ui/components';

export interface QuizConfig {
  deckIds: string[];
  count: number; // 0 = toutes
  mode: 'mcq' | 'free';
  minutes: number; // 0 = sans chrono
}

const LAST_KEY = 'mon-espace-quiz';

/** Choix des paquets, du nombre de questions, du type de réponse et du chrono. */
export function QuizSetup(props: { deckIds?: string[]; onClose: () => void; onStart: (c: QuizConfig) => void }) {
  const decks = useDecks() ?? [];
  const cards = useCards() ?? [];
  const exams = useExams() ?? [];
  const today = useToday();
  const last: Partial<QuizConfig> = (() => {
    try {
      return JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}');
    } catch {
      return {};
    }
  })();
  const [sel, setSel] = useState<string[] | null>(props.deckIds ?? null);
  const [count, setCount] = useState(last.count ?? 20);
  const [mode, setMode] = useState<'mcq' | 'free'>(last.mode ?? 'mcq');
  const [minutes, setMinutes] = useState(last.minutes ?? 0);

  const sorted = [...decks].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const chosen = sel ?? sorted.map((d) => d.id);
  const counts = new Map(sorted.map((d) => [d.id, cards.filter((c) => c.deckId === d.id).length]));
  const available = chosen.reduce((n, id) => n + (counts.get(id) ?? 0), 0);
  const n = count ? Math.min(count, available) : available;
  const examDecks = exams
    .filter((e) => e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => ({ e, ids: decks.filter((d) => d.examId === e.id).map((d) => d.id) }))
    .filter((x) => x.ids.length);

  const toggle = (id: string) => setSel(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const start = () => {
    const c = { deckIds: chosen, count, mode, minutes };
    localStorage.setItem(LAST_KEY, JSON.stringify({ count, mode, minutes }));
    props.onStart(c);
  };

  return (
    <Sheet
      title="Examen blanc"
      onClose={props.onClose}
      footer={
        <>
          <span className="small muted">{n ? `${n} question${n > 1 ? 's' : ''}` : 'Choisis au moins un paquet'}</span>
          <div className="row">
            <button className="btn" onClick={props.onClose}>Annuler</button>
            <button className="btn primary" disabled={!n} onClick={start}>Commencer</button>
          </div>
        </>
      }
    >
      <p className="small muted" style={{ marginBottom: 12 }}>
        Des questions tirées au hasard dans tes fiches, comme le jour J. À la fin : ta note sur 20 et la liste des fiches ratées. Ça ne change pas le calendrier de révision des fiches.
      </p>
      <div className="field">
        <label>Paquets</label>
        {examDecks.length > 0 && (
          <div className="row wrap" style={{ gap: 6, marginBottom: 4 }}>
            {examDecks.map(({ e, ids }) => (
              <button key={e.id} type="button" className="btn small" onClick={() => setSel(ids)}>
                Pour l'examen : {e.subject}
              </button>
            ))}
            {sorted.length > 1 && (
              <button type="button" className="btn small" onClick={() => setSel(sorted.map((d) => d.id))}>Tous</button>
            )}
          </div>
        )}
        <div className="quiz-decks">
          {sorted.map((d) => (
            <div key={d.id} className="quiz-deck">
              <Check on={chosen.includes(d.id)} color={d.color} onToggle={() => toggle(d.id)} label={d.name} />
              <button type="button" className="link-reset grow" onClick={() => toggle(d.id)}>
                {d.name}
              </button>
              <span className="small muted">{counts.get(d.id)}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="field">
        <label>Nombre de questions</label>
        <Segmented<number>
          value={count}
          onChange={setCount}
          label="Nombre de questions"
          options={[
            { value: 10, label: '10' },
            { value: 20, label: '20' },
            { value: 30, label: '30' },
            { value: 0, label: `Toutes (${available})` },
          ]}
        />
      </div>
      <div className="field">
        <label>Réponses</label>
        <Segmented<'mcq' | 'free'>
          value={mode}
          onChange={setMode}
          label="Type de réponse"
          options={[
            { value: 'mcq', label: 'QCM (4 choix)' },
            { value: 'free', label: 'Réponse libre' },
          ]}
        />
        <span className="small muted">
          {mode === 'mcq'
            ? 'Les mauvais choix sont les réponses d’autres fiches. Il faut au moins 4 réponses différentes, sinon la question passe en réponse libre.'
            : 'Tu écris (ou dis) ta réponse, tu regardes la bonne, puis tu indiques honnêtement si tu avais juste.'}
        </span>
      </div>
      <div className="field">
        <label>
          <Timer size={14} style={{ verticalAlign: -2 }} /> Chrono
        </label>
        <Segmented<number>
          value={minutes}
          onChange={setMinutes}
          label="Chrono"
          options={[
            { value: 0, label: 'Sans' },
            { value: 10, label: '10 min' },
            { value: 20, label: '20 min' },
            { value: 30, label: '30 min' },
          ]}
        />
        {minutes > 0 && <span className="small muted">À la fin du temps, l'examen s'arrête : les questions sans réponse comptent comme fausses.</span>}
      </div>
    </Sheet>
  );
}
