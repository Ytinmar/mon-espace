import { Check as CheckIcon, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { SWATCHES } from '../data/defaults';
import { WEEKDAYS_SHORT } from '../domain/dates';

// ---------- Feuille modale ----------
// Affichée directement dans <body> : sur iPhone, une feuille ouverte depuis une page restait sinon
// sous la barre d'onglets du bas (ses boutons, comme « Remplacer mes données », étaient cachés).
export function Sheet(props: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [props.onClose]);
  return createPortal(
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={props.title} style={props.width ? { width: `min(${props.width}px, 100%)` } : undefined}>
        <div className="sheet-head">
          <h2>{props.title}</h2>
          <button className="icon-btn" onClick={props.onClose} aria-label="Fermer">
            <X size={20} />
          </button>
        </div>
        <div className="sheet-body">{props.children}</div>
        {props.footer && <div className="sheet-foot">{props.footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ---------- Contrôle segmenté ----------
export function Segmented<T extends string | number>(props: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div className="segmented" role="tablist" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="tab"
          aria-selected={o.value === props.value}
          className={o.value === props.value ? 'on' : ''}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Case à cocher ronde ----------
export function Check(props: { on: boolean; color?: string; onToggle: () => void; label: string }) {
  return (
    <button
      type="button"
      className={`check ${props.on ? 'on' : ''}`}
      style={{ ['--c' as string]: props.color }}
      onClick={(e) => {
        e.stopPropagation();
        if (!props.on && 'vibrate' in navigator) navigator.vibrate?.(8);
        props.onToggle();
      }}
      aria-pressed={props.on}
      aria-label={props.label}
    >
      {props.on && <CheckIcon size={15} strokeWidth={3} />}
    </button>
  );
}

// ---------- Sélecteur de couleur ----------
export function ColorPicker(props: { value: string; onChange: (c: string) => void; swatches?: string[] }) {
  const list = props.swatches ?? SWATCHES;
  const custom = !list.some((c) => c.toLowerCase() === props.value.toLowerCase());
  return (
    <div className="swatches">
      {list.map((c) => (
        <button
          key={c}
          type="button"
          className={`swatch ${c.toLowerCase() === props.value.toLowerCase() ? 'on' : ''}`}
          style={{ ['--c' as string]: c }}
          onClick={() => props.onChange(c)}
          aria-label={`Couleur ${c}`}
        />
      ))}
      <label
        className={`swatch-custom ${custom ? 'swatch on' : ''}`}
        style={custom ? { ['--c' as string]: props.value, background: props.value } : undefined}
        title="Couleur personnalisée"
      >
        <input type="color" value={props.value} onChange={(e) => props.onChange(e.target.value)} aria-label="Couleur personnalisée" />
      </label>
    </div>
  );
}

// ---------- Choix des jours de la semaine ----------
export function DaysPicker(props: { value: number[]; onChange: (d: number[]) => void }) {
  return (
    <div className="days-picker">
      {WEEKDAYS_SHORT.map((l, i) => {
        const on = props.value.includes(i);
        return (
          <button
            key={i}
            type="button"
            className={on ? 'on' : ''}
            aria-pressed={on}
            onClick={() => props.onChange(on ? props.value.filter((d) => d !== i) : [...props.value, i].sort())}
          >
            {l}
          </button>
        );
      })}
    </div>
  );
}

// ---------- Anneau de progression ----------
export function Ring(props: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const size = props.size ?? 96;
  const stroke = props.stroke ?? 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, props.value));
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={props.color ?? 'var(--accent)'}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
        />
      </svg>
      <div className="ring-label">{props.children}</div>
    </div>
  );
}

export function Bar(props: { value: number; color?: string }) {
  return (
    <div className="bar" style={{ ['--c' as string]: props.color }}>
      <i style={{ width: `${Math.round(Math.max(0, Math.min(1, props.value)) * 100)}%` }} />
    </div>
  );
}

// ---------- État vide ----------
export function Empty(props: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      {props.icon}
      <p style={{ fontWeight: 600, color: 'var(--ink)' }}>{props.title}</p>
      {props.text && <p className="small" style={{ marginTop: 4 }}>{props.text}</p>}
      {props.action}
    </div>
  );
}

// ---------- Bouton de suppression en deux temps ----------
export function ConfirmButton(props: { label: string; confirmLabel?: string; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      className={props.className ?? 'btn danger'}
      onClick={() => (armed ? props.onConfirm() : setArmed(true))}
    >
      {armed ? props.confirmLabel ?? 'Confirmer' : props.label}
    </button>
  );
}

// ---------- Notifications éphémères (toast) ----------
const ToastCtx = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

// Mode silencieux (écran de concentration) : les messages sont gardés et affichés après la séance.
let quiet = false;
const held: string[] = [];
const quietListeners = new Set<() => void>();
export function setToastQuiet(on: boolean) {
  if (quiet === on) return;
  quiet = on;
  quietListeners.forEach((f) => f());
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const display = useCallback((m: string) => {
    setMsg(m);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), 2600);
  }, []);
  const show = useCallback(
    (m: string) => {
      if (quiet) held.push(m);
      else display(m);
    },
    [display],
  );
  useEffect(() => {
    const onChange = () => {
      if (quiet) {
        window.clearTimeout(timer.current);
        setMsg(null);
        return;
      }
      // fin du silence : les messages gardés défilent, un par un
      const list = held.splice(0);
      list.forEach((m, i) => window.setTimeout(() => !quiet && display(m), i * 2800));
    };
    quietListeners.add(onChange);
    return () => void quietListeners.delete(onChange);
  }, [display]);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </ToastCtx.Provider>
  );
}
