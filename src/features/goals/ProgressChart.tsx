import { useEffect, useRef, useState } from 'react';
import type { DayKey } from '../../data/types';
import { diffDays, formatDayMonth } from '../../domain/dates';

/**
 * Évolution de la progression d'un objectif (0–100 %).
 * Une seule série (couleur de l'objectif) + une référence grise en pointillés (rythme attendu) si une date limite existe.
 * Survol / toucher : ligne verticale + infobulle.
 */
export function ProgressChart(props: {
  points: { date: DayKey; value: number }[];
  start: DayKey;
  end: DayKey; // dernier jour affiché (date limite ou aujourd'hui)
  deadline?: DayKey;
  color: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = 170;
  const pad = { l: 38, r: 12, t: 12, b: 24 };
  const span = Math.max(1, diffDays(props.start, props.end));
  const iw = Math.max(10, width - pad.l - pad.r);
  const ih = H - pad.t - pad.b;
  const x = (d: DayKey) => pad.l + (Math.max(0, Math.min(span, diffDays(props.start, d))) / span) * iw;
  const y = (v: number) => pad.t + (1 - v) * ih;

  // ligne en escalier : la progression reste constante jusqu'au changement suivant
  const pts = props.points.filter((p) => p.date >= props.start);
  let path = '';
  pts.forEach((p, i) => {
    if (i === 0) path += `M${x(p.date)},${y(p.value)}`;
    else path += `H${x(p.date)}V${y(p.value)}`;
  });
  const last = pts[pts.length - 1];

  const onMove = (clientX: number) => {
    const el = wrap.current;
    if (!el || !pts.length) return;
    const px = clientX - el.getBoundingClientRect().left;
    let best = 0;
    pts.forEach((p, i) => {
      if (Math.abs(x(p.date) - px) < Math.abs(x(pts[best].date) - px)) best = i;
    });
    setHover(best);
  };

  const h = hover !== null ? pts[hover] : null;

  return (
    <div
      ref={wrap}
      className="pchart"
      onPointerMove={(e) => onMove(e.clientX)}
      onPointerDown={(e) => onMove(e.clientX)}
      onPointerLeave={() => setHover(null)}
      role="img"
      aria-label={`Évolution de la progression : ${last ? Math.round(last.value * 100) : 0} % aujourd'hui`}
    >
      {width > 0 && (
        <svg width={width} height={H}>
          {[0, 0.5, 1].map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} className="pc-grid" />
              <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" className="pc-axis">{v * 100} %</text>
            </g>
          ))}
          <text x={pad.l} y={H - 6} className="pc-axis">{formatDayMonth(props.start)}</text>
          <text x={width - pad.r} y={H - 6} textAnchor="end" className="pc-axis">{formatDayMonth(props.end)}</text>
          {props.deadline && (
            <>
              <line x1={x(props.start)} y1={y(0)} x2={x(props.deadline)} y2={y(1)} className="pc-expected" />
              <text x={x(props.deadline) - 4} y={y(1) - 4} textAnchor="end" className="pc-axis">Rythme attendu</text>
            </>
          )}
          {path && <path d={path} fill="none" stroke={props.color} strokeWidth={2} strokeLinejoin="round" />}
          {last && <circle cx={x(last.date)} cy={y(last.value)} r={4.5} fill={props.color} stroke="var(--surface)" strokeWidth={2} />}
          {h && (
            <>
              <line x1={x(h.date)} x2={x(h.date)} y1={pad.t} y2={pad.t + ih} className="pc-cross" />
              <circle cx={x(h.date)} cy={y(h.value)} r={5} fill={props.color} stroke="var(--surface)" strokeWidth={2} />
            </>
          )}
        </svg>
      )}
      {h && (
        <div className="pc-tip" style={{ left: Math.min(Math.max(x(h.date), 70), width - 70) }}>
          <b>{Math.round(h.value * 100)} %</b>
          <span>{formatDayMonth(h.date)}</span>
        </div>
      )}
    </div>
  );
}
