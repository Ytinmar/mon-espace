import type { ReactNode } from 'react';

// Plantes dessinées en SVG (aucune image à télécharger). Repère : 100 × 100, le pied de la plante en (50, 88).

interface Colors {
  trunk: string;
  leaf: string;
  leaf2: string;
  extra: string; // fleurs, fruits
  pot: string;
}

const PALETTES: Record<string, Colors> = {
  oak: { trunk: '#8d6e63', leaf: '#4caf6a', leaf2: '#3f8f5b', extra: '#a5d6a7', pot: '#c98a5e' },
  fir: { trunk: '#7b5e4f', leaf: '#2e8b65', leaf2: '#236e50', extra: '#f5c542', pot: '#c98a5e' },
  cactus: { trunk: '#5aa469', leaf: '#5aa469', leaf2: '#478a55', extra: '#ff7aa8', pot: '#d9774b' },
  sunflower: { trunk: '#4f9a53', leaf: '#5cad5f', leaf2: '#45894a', extra: '#f5b800', pot: '#c98a5e' },
  cherry: { trunk: '#7a5548', leaf: '#f4a6c0', leaf2: '#e87fa5', extra: '#ffffff', pot: '#c98a5e' },
  maple: { trunk: '#7a5548', leaf: '#ef8a3c', leaf2: '#d9622b', extra: '#f7b267', pot: '#c98a5e' },
};

const WITHERED: Colors = { trunk: '#7d6b5d', leaf: '#b3a089', leaf2: '#9a8770', extra: '#c4b5a3', pot: '#a38d7a' };

function Full({ id, c, details }: { id: string; c: Colors; details: boolean }): ReactNode {
  switch (id) {
    case 'fir':
      return (
        <>
          <rect x="46.5" y="72" width="7" height="16" rx="2" fill={c.trunk} />
          <path d="M50 44 L20 78 Q50 84 80 78 Z" fill={c.leaf2} />
          <path d="M50 28 L25 62 Q50 67 75 62 Z" fill={c.leaf} />
          <path d="M50 12 L30 45 Q50 50 70 45 Z" fill={c.leaf2} />
          {details && <circle cx="50" cy="12" r="3.2" fill={c.extra} />}
        </>
      );
    case 'cactus':
      return (
        <>
          <path d="M30 74 H70 L66 90 H34 Z" fill={c.pot} />
          <rect x="28" y="70" width="44" height="7" rx="3" fill={c.pot} opacity="0.85" />
          <path d="M35 58 V48 a5 5 0 0 1 10 0 V60" fill="none" stroke={c.leaf2} strokeWidth="8" strokeLinecap="round" />
          <path d="M65 52 V40 a5 5 0 0 0 -10 0 V54" fill="none" stroke={c.leaf2} strokeWidth="8" strokeLinecap="round" />
          <rect x="41" y="22" width="18" height="52" rx="9" fill={c.leaf} />
          <path d="M50 26 V70" stroke={c.leaf2} strokeWidth="1.5" opacity="0.6" />
          {details && (
            <>
              <circle cx="50" cy="20" r="5" fill={c.extra} />
              <circle cx="50" cy="20" r="2" fill="#fff6" />
            </>
          )}
        </>
      );
    case 'sunflower':
      return (
        <>
          <path d="M50 88 V30" stroke={c.trunk} strokeWidth="3.5" strokeLinecap="round" />
          <ellipse cx="40" cy="62" rx="10" ry="5" transform="rotate(-25 40 62)" fill={c.leaf} />
          <ellipse cx="60" cy="52" rx="10" ry="5" transform="rotate(25 60 52)" fill={c.leaf2} />
          {Array.from({ length: 12 }, (_, i) => (
            <ellipse key={i} cx="50" cy="13" rx="4" ry="8" transform={`rotate(${i * 30} 50 25)`} fill={c.extra} />
          ))}
          <circle cx="50" cy="25" r="8" fill="#7a4e2d" />
          {details && <circle cx="47" cy="22" r="2" fill="#9b6a42" />}
        </>
      );
    default: {
      // arbres à feuillage rond : chêne, cerisier, érable
      return (
        <>
          <path d="M47 88 L47.5 56 L43 48 M50 60 L57 50 M53 88 L52.5 56" stroke={c.trunk} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <rect x="46" y="58" width="8" height="30" rx="3" fill={c.trunk} />
          <circle cx="33" cy="48" r="15" fill={c.leaf2} />
          <circle cx="67" cy="48" r="15" fill={c.leaf2} />
          <circle cx="50" cy="36" r="21" fill={c.leaf} />
          <circle cx="40" cy="50" r="12" fill={c.leaf} />
          <circle cx="60" cy="50" r="12" fill={c.leaf} />
          {details &&
            (id === 'cherry' ? (
              [[38, 32], [55, 26], [62, 42], [44, 48], [30, 46], [70, 50]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.4" fill={c.extra} />)
            ) : id === 'maple' ? (
              <>
                <circle cx="76" cy="78" r="2.6" fill={c.leaf} />
                <circle cx="24" cy="82" r="2.2" fill={c.leaf2} />
              </>
            ) : (
              [[42, 30], [58, 36], [34, 48]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.5" fill={c.extra} opacity="0.7" />)
            ))}
        </>
      );
    }
  }
}

/** Une plante à un stade donné (0 graine … 4 adulte), éventuellement fanée. */
export function Plant(props: { species?: string; stage: 0 | 1 | 2 | 3 | 4; withered?: boolean; size?: number; title?: string }) {
  const id = props.species && PALETTES[props.species] ? props.species : 'oak';
  const c = props.withered ? WITHERED : PALETTES[id];
  const size = props.size ?? 100;
  const scale = [0, 0, 0.55, 0.8, 1][props.stage];
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={props.title ?? 'Plante'} className={`plant ${props.withered ? 'withered' : ''}`}>
      {props.title && <title>{props.title}</title>}
      <ellipse cx="50" cy="89" rx={props.stage >= 2 ? 30 : 18} ry="4.5" fill="#8d6e63" opacity="0.22" />
      {props.stage === 0 && (
        <>
          <path d="M38 89 Q50 78 62 89 Z" fill="#a1887f" />
          <ellipse cx="50" cy="82" rx="3.5" ry="2.5" fill="#6d4c41" />
        </>
      )}
      {props.stage === 1 && (
        <g transform={props.withered ? 'rotate(14 50 88)' : undefined}>
          <path d="M50 89 V70" stroke={c.leaf2} strokeWidth="3" strokeLinecap="round" />
          <ellipse cx="42" cy="70" rx="8" ry="4.5" transform="rotate(-30 42 70)" fill={c.leaf} />
          <ellipse cx="58" cy="67" rx="8" ry="4.5" transform="rotate(30 58 67)" fill={c.leaf2} />
        </g>
      )}
      {props.stage >= 2 && (
        <g transform={`translate(50 88) scale(${scale}) ${props.withered ? 'rotate(6)' : ''} translate(-50 -88)`}>
          <Full id={id} c={c} details={props.stage === 4 && !props.withered} />
        </g>
      )}
    </svg>
  );
}
