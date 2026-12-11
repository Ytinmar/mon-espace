import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DayKey } from '../../data/types';
import { addDays, formatDayMonth, fromKey, startOfWeek, weekday, WEEKDAYS_SHORT } from '../../domain/dates';
import { niceMax, type DayActivity } from '../../domain/stats';

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export interface Series {
  name: string;
  color: string;
}

/**
 * Barres (empilées si plusieurs séries) sur un seul axe.
 * Survol / toucher : la colonne se met en évidence et une infobulle donne les valeurs exactes.
 */
export function BarChart(props: {
  labels: string[];
  titles: string[];
  series: Series[];
  values: number[][]; // [case][série]
  height?: number;
  unit?: (v: number) => string;
  ariaLabel: string;
}) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const n = props.labels.length;
  const H = props.height ?? 180;
  const pad = { l: 30, r: 6, t: 10, b: 24 };
  const iw = Math.max(10, width - pad.l - pad.r);
  const ih = H - pad.t - pad.b;
  const totals = props.values.map((v) => v.reduce((a, b) => a + b, 0));
  const max = niceMax(Math.max(0, ...totals));
  const band = iw / Math.max(1, n);
  const barW = Math.max(3, Math.min(30, band * 0.68));
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const fmt = props.unit ?? ((v: number) => String(Math.round(v * 10) / 10).replace('.', ','));
  // étiquettes : toutes si peu de cases, sinon une sur k en partant de la dernière
  const every = n <= 13 ? 1 : Math.ceil(n / 8);
  const showLabel = (i: number) => (n - 1 - i) % every === 0;

  const onMove = (clientX: number) => {
    const el = ref.current;
    if (!el) return;
    const px = clientX - el.getBoundingClientRect().left - pad.l;
    const i = Math.floor(px / band);
    setHover(i >= 0 && i < n ? i : null);
  };

  return (
    <div
      ref={ref}
      className="schart"
      onPointerMove={(e) => onMove(e.clientX)}
      onPointerDown={(e) => onMove(e.clientX)}
      onPointerLeave={() => setHover(null)}
      role="img"
      aria-label={props.ariaLabel}
    >
      {width > 0 && (
        <svg width={width} height={H}>
          {[0, max / 2, max].map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} className="pc-grid" />
              <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="pc-axis">{fmt(v)}</text>
            </g>
          ))}
          {hover !== null && <rect x={pad.l + hover * band} y={pad.t} width={band} height={ih} rx={6} className="sc-hover" />}
          {props.values.map((vals, i) => {
            const cx = pad.l + i * band + band / 2;
            let base = 0;
            const segs: ReactNode[] = [];
            const top = vals.reduce((last, v, s) => (v > 0 ? s : last), -1);
            vals.forEach((v, s) => {
              if (v <= 0) return;
              const y0 = y(base);
              const y1 = y(base + v);
              base += v;
              const gap = s > 0 && segs.length ? 2 : 0; // séparation de 2 px entre segments
              const h = Math.max(1, y0 - y1 - gap);
              const x0 = cx - barW / 2;
              const yTop = y0 - gap - h;
              if (s === top) {
                const r = Math.min(4, barW / 2, h);
                segs.push(
                  <path
                    key={s}
                    d={`M${x0},${yTop + h}V${yTop + r}Q${x0},${yTop} ${x0 + r},${yTop}H${x0 + barW - r}Q${x0 + barW},${yTop} ${x0 + barW},${yTop + r}V${yTop + h}Z`}
                    fill={props.series[s].color}
                  />,
                );
              } else {
                segs.push(<rect key={s} x={x0} y={yTop} width={barW} height={h} fill={props.series[s].color} />);
              }
            });
            return (
              <g key={i}>
                {segs}
                {showLabel(i) && (
                  <text x={cx} y={H - 6} textAnchor="middle" className={`pc-axis ${hover === i ? 'sc-on' : ''}`}>
                    {props.labels[i]}
                  </text>
                )}
              </g>
            );
          })}
          <line x1={pad.l} x2={width - pad.r} y1={y(0)} y2={y(0)} className="sc-base" />
        </svg>
      )}
      {hover !== null && (
        <div className="pc-tip sc-tip" style={{ left: Math.min(Math.max(pad.l + hover * band + band / 2, 80), width - 80) }}>
          <b>{props.titles[hover]}</b>
          {props.series.map((s, k) => (
            <span key={s.name} className="row" style={{ gap: 5 }}>
              {props.series.length > 1 && <i className="sc-key" style={{ background: s.color }} />}
              {s.name} : {fmt(props.values[hover][k])}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function Legend(props: { series: Series[] }) {
  return (
    <div className="sc-legend">
      {props.series.map((s) => (
        <span key={s.name}>
          <i className="sc-key" style={{ background: s.color }} /> {s.name}
        </span>
      ))}
    </div>
  );
}

const MONTHS_ABBR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** Calendrier d'activité sur 53 semaines : plus la case est foncée, plus la journée a été active. */
export function ActivityCalendar(props: { activity: Map<DayKey, DayActivity>; today: DayKey; from: DayKey }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<DayKey | null>(null);
  const start = startOfWeek(props.from);
  const weeks = useMemo(() => {
    const out: DayKey[][] = [];
    for (let w = start; w <= props.today; w = addDays(w, 7)) out.push(Array.from({ length: 7 }, (_, i) => addDays(w, i)));
    return out;
  }, [start, props.today]);
  const total = (d: DayKey) => {
    const a = props.activity.get(d);
    return a ? a.tasks + a.habits : 0;
  };
  // 4 niveaux d'intensité, relatifs à la journée la plus active de la période
  const max = Math.max(1, ...weeks.flat().filter((d) => d >= props.from && d <= props.today).map(total));
  const level = (v: number) => (v <= 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)));

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [weeks.length]);

  const a = sel ? props.activity.get(sel) : undefined;
  return (
    <div>
      <div className="cal-scroll" ref={scroller}>
        <div className="cal">
          <div className="cal-days">
            {WEEKDAYS_SHORT.map((d, i) => (
              <span key={i}>{i % 2 === 0 ? d : ''}</span>
            ))}
          </div>
          {weeks.map((w) => {
            // le mois s'affiche au-dessus de la semaine qui contient son 1er jour
            const firstOfMonth = w.find((d) => d >= props.from && d <= props.today && fromKey(d).getDate() === 1);
            return (
              <div key={w[0]} className="cal-week">
                <span className="cal-month">{firstOfMonth ? MONTHS_ABBR[fromKey(firstOfMonth).getMonth()] : ''}</span>
                {w.map((d) =>
                  d < props.from || d > props.today ? (
                    <span key={d} className="cal-cell out" />
                  ) : (
                    <button
                      key={d}
                      type="button"
                      className={`cal-cell l${level(total(d))} ${sel === d ? 'sel' : ''}`}
                      aria-label={`${formatDayMonth(d)} : ${total(d)} action${total(d) > 1 ? 's' : ''}`}
                      onClick={() => setSel(sel === d ? null : d)}
                    />
                  ),
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 8, flexWrap: 'wrap', gap: 8 }}>
        <span className="small muted">
          {sel
            ? `${['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'][weekday(sel)]} ${formatDayMonth(sel)} : ${a?.tasks ?? 0} tâche${(a?.tasks ?? 0) > 1 ? 's' : ''}, ${a?.habits ?? 0} habitude${(a?.habits ?? 0) > 1 ? 's' : ''}`
            : 'Touche une case pour voir le détail du jour.'}
        </span>
        <span className="cal-legend small faint">
          Moins {[0, 1, 2, 3, 4].map((l) => <i key={l} className={`cal-cell l${l}`} />)} Plus
        </span>
      </div>
    </div>
  );
}
