import { Annoyed, Frown, Laugh, Meh, Smile, type LucideIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Enregistrement automatique : 600 ms après la dernière frappe, et immédiatement
 * quand on quitte l'écran ou que l'app passe en arrière-plan (rien n'est perdu).
 */
export function useAutosave<T>(value: T, dirty: boolean, save: (v: T) => Promise<void>): 'idle' | 'saving' | 'saved' {
  const latest = useRef(value);
  const saveRef = useRef(save);
  const pending = useRef(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  latest.current = value;
  saveRef.current = save;

  useEffect(() => {
    if (!dirty) return;
    pending.current = true;
    const id = window.setTimeout(async () => {
      pending.current = false;
      setStatus('saving');
      await saveRef.current(latest.current);
      setStatus('saved');
    }, 600);
    return () => window.clearTimeout(id);
  }, [value, dirty]);

  useEffect(() => {
    const flush = () => {
      if (!pending.current) return;
      pending.current = false;
      void saveRef.current(latest.current);
    };
    const onVis = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      flush();
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return status;
}

export function SaveStatus({ status }: { status: 'idle' | 'saving' | 'saved' }) {
  if (status === 'idle') return null;
  return <span className="save-status">{status === 'saving' ? 'Enregistrement…' : 'Enregistré'}</span>;
}

/** Zone de texte qui s'agrandit avec son contenu. */
export function AutoText(props: { label: string; hint?: string; value: string; placeholder?: string; onChange: (v: string) => void; minRows?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [props.value]);
  return (
    <label className="field jfield">
      <span className="jlabel">
        {props.label}
        {props.hint && <span className="faint"> · {props.hint}</span>}
      </span>
      <textarea
        ref={ref}
        className="textarea"
        rows={props.minRows ?? 2}
        value={props.value}
        placeholder={props.placeholder}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </label>
  );
}

const FACES: LucideIcon[] = [Frown, Annoyed, Meh, Smile, Laugh];

/** Choix de 1 à 5 (humeur, note) : toucher la valeur choisie l'efface. */
export function Scale(props: { label: string; labels: readonly string[]; value?: number; onChange: (v: number | undefined) => void; kind: 'faces' | 'bars' }) {
  return (
    <div className="field">
      <span className="jlabel">
        {props.label}
        <span className="faint"> · {props.value ? props.labels[props.value - 1] : 'non renseignée'}</span>
      </span>
      <div className={`scale scale-${props.kind}`} role="radiogroup" aria-label={props.label}>
        {props.labels.map((l, i) => {
          const v = i + 1;
          const on = props.kind === 'bars' ? (props.value ?? 0) >= v : props.value === v;
          const Icon = FACES[i];
          return (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={props.value === v}
              aria-label={l}
              title={l}
              className={on ? 'on' : ''}
              onClick={() => props.onChange(props.value === v ? undefined : v)}
            >
              {props.kind === 'faces' ? <Icon size={24} strokeWidth={1.8} /> : <i style={{ height: 8 + i * 5 }} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function MoodIcon({ mood, size = 16 }: { mood: number; size?: number }) {
  const Icon = FACES[mood - 1];
  return <Icon size={size} strokeWidth={1.8} />;
}
