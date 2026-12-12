import { Award, Flag, Info, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useToday } from '../../data/hooks';
import type { Challenge } from '../../data/types';
import { SPECIAL_COLOR, TIERS, TRACKS, SPECIALS, showValue, type Earned, type TrackResult } from '../../domain/badges';
import { sortChallenges } from '../../domain/challenges';
import { formatDayMonth, relativeLabel } from '../../domain/dates';
import { levelFromXp, levelTitle } from '../../domain/xp';
import { Bar, Empty, Segmented, Sheet } from '../../ui/components';
import { ChallengeCard } from './ChallengeCard';
import { ChallengeEditor } from './ChallengeEditor';
import { Medal } from './Medal';
import { useRewards } from './RewardsProvider';
import './rewards.css';

type Tab = 'challenges' | 'badges';
const readTab = (): Tab => (window.location.hash.replace('#', '').split('/')[1] === 'badges' ? 'badges' : 'challenges');

export const TOTAL_BADGES = TRACKS.reduce((n, t) => n + t.tiers.length, 0) + SPECIALS.length;

export function RewardsPage() {
  const rewards = useRewards();
  const today = useToday();
  const [tab, setTab] = useState<Tab>(readTab);
  const [editing, setEditing] = useState<Challenge | 'new' | null>(null);
  const [trackOpen, setTrackOpen] = useState<string | null>(null);
  const [showOld, setShowOld] = useState(false);

  useEffect(() => {
    const on = () => setTab(readTab());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const switchTab = (t: Tab) => {
    window.location.hash = t === 'badges' ? 'rewards/badges' : 'rewards';
  };

  if (!rewards) return null;
  const { badges, totalXp } = rewards;
  const level = levelFromXp(totalXp);
  const list = sortChallenges(rewards.challenges);
  const current = list.filter(({ c, p }) => p.state === 'active' || p.state === 'upcoming' || (p.state === 'success' && today <= c.end));
  const past = list.filter((x) => !current.includes(x)).sort((a, b) => (a.c.end < b.c.end ? 1 : -1));
  const won = rewards.challenges.filter((x) => x.p.state === 'success').length;
  const pastWon = past.filter((x) => x.p.state === 'success').length;
  const recent = badges.earned.slice(0, 6);
  const track = badges.tracks.find((t) => t.track.id === trackOpen);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Progression</div>
          <h1>Badges et défis</h1>
          <p className="sub">Des repères pour voir le chemin parcouru, sans jamais te pénaliser pour une pause.</p>
        </div>
        {tab === 'challenges' && (
          <button className="btn primary" onClick={() => setEditing('new')}>
            <Plus size={18} /> Nouveau défi
          </button>
        )}
      </div>

      <div className="rw-kpis">
        <div className="card rw-kpi">
          <span className="kpi-label">Niveau {level.level}</span>
          <b>{levelTitle(level.level)}</b>
          <Bar value={level.progress} color="var(--secondary)" />
          <span className="small faint">{level.current} / {level.needed} XP vers le niveau {level.level + 1}</span>
        </div>
        <button className="card rw-kpi" onClick={() => switchTab('badges')}>
          <span className="kpi-label">Badges obtenus</span>
          <b>
            {badges.earned.length} <small>/ {TOTAL_BADGES}</small>
          </b>
          <span className="small faint">{recent[0] ? `Dernier : ${recent[0].name}` : 'Le premier arrive vite'}</span>
        </button>
        <button className="card rw-kpi" onClick={() => switchTab('challenges')}>
          <span className="kpi-label">Défis</span>
          <b>
            {current.filter((x) => x.p.state === 'active').length} <small>en cours</small>
          </b>
          <span className="small faint">{won ? `${won} réussi${won > 1 ? 's' : ''} au total` : 'Aucun réussi pour l’instant'}</span>
        </button>
      </div>

      <div style={{ margin: '4px 0 16px' }}>
        <Segmented<Tab>
          label="Section"
          value={tab}
          onChange={switchTab}
          options={[
            { value: 'challenges', label: 'Défis' },
            { value: 'badges', label: 'Badges' },
          ]}
        />
      </div>

      {tab === 'challenges' && (
        <>
          {current.length === 0 ? (
            <div className="card">
              <Empty
                icon={<Flag size={30} style={{ color: 'var(--accent)' }} />}
                title="Aucun défi en cours"
                text="Lance-toi un petit défi limité dans le temps : 7 jours de journal, 10 h de concentration, 30 jours d'une habitude… Il se remplit tout seul avec ce que tu fais."
                action={
                  <button className="btn primary" style={{ marginTop: 12 }} onClick={() => setEditing('new')}>
                    <Plus size={18} /> Choisir un défi
                  </button>
                }
              />
            </div>
          ) : (
            <div className="ch-list">
              {current.map(({ c, p }) => (
                <ChallengeCard key={c.id} c={c} p={p} onOpen={() => setEditing(c)} />
              ))}
            </div>
          )}

          {past.length > 0 && (
            <div className="card" style={{ marginTop: 16 }}>
              <div className="card-head">
                <h2>Défis terminés</h2>
                <button className="btn ghost small" onClick={() => setShowOld((v) => !v)}>
                  {showOld ? 'Masquer' : `Voir les ${past.length}`}
                </button>
              </div>
              {showOld ? (
                <div className="ch-list">
                  {past.map(({ c, p }) => (
                    <ChallengeCard key={c.id} c={c} p={p} onOpen={() => setEditing(c)} />
                  ))}
                </div>
              ) : (
                <p className="small muted">
                  {pastWon} réussi{pastWon > 1 ? 's' : ''}, {past.length - pastWon} non abouti{past.length - pastWon > 1 ? 's' : ''}.
                </p>
              )}
            </div>
          )}

          <p className="small faint rw-note">
            <Info size={14} /> Un défi réussi rapporte 5 XP par jour de durée (entre 10 et 100 XP), en plus du plafond quotidien. Comme pour le reste de l'app, si tu décoches ce qui l'a fait réussir, l'XP est retirée.
          </p>
        </>
      )}

      {tab === 'badges' && (
        <>
          {recent.length > 0 && (
            <div className="card">
              <div className="card-head">
                <h2>Derniers badges</h2>
              </div>
              <div className="rw-recent">
                {recent.map((e) => (
                  <RecentBadge key={e.id} e={e} today={today} />
                ))}
              </div>
            </div>
          )}

          <h2 className="rw-section">Collections</h2>
          <div className="rw-tracks">
            {badges.tracks.map((t) => (
              <TrackCard key={t.track.id} t={t} onOpen={() => setTrackOpen(t.track.id)} />
            ))}
          </div>

          <h2 className="rw-section">Badges spéciaux</h2>
          <div className="rw-tracks">
            {badges.specials.map((s) => (
              <div key={s.special.id} className={`card rw-track ${s.date ? '' : 'is-locked'}`}>
                <Medal icon={s.special.icon} color={SPECIAL_COLOR} locked={!s.date} />
                <div className="body">
                  <div className="title">{s.special.name}</div>
                  <div className="small muted">{s.special.description}</div>
                  <div className="small faint" style={{ marginTop: 4 }}>
                    {s.date ? `Obtenu le ${formatDayMonth(s.date)}` : s.special.target ? `${Math.min(s.value ?? 0, s.special.target)} / ${s.special.target}` : 'Pas encore obtenu'}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <p className="small faint rw-note">
            <Info size={14} /> Les badges sont calculés à partir de ce que tu as réellement fait, y compris avant leur arrivée dans l'app. Décocher une tâche ou supprimer une séance retire aussi le badge qu'elle avait fait gagner. Les jours de repos et les jours non prévus ne cassent jamais une série.
          </p>
        </>
      )}

      {editing && <ChallengeEditor challenge={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {track && (
        <Sheet title={track.track.name} onClose={() => setTrackOpen(null)}>
          <p className="muted small" style={{ marginBottom: 10 }}>
            Actuellement : <b>{showValue(track.track, track.value)}</b>
            {track.track.id === 'streak' ? ' (meilleure série)' : ''}
          </p>
          <div className="list">
            {track.track.tiers.map((tier, i) => {
              const r = track.reached.find((x) => x.index === i);
              const prev = i === 0 ? 0 : track.track.tiers[i - 1];
              const isNext = !r && track.reached.length === i;
              return (
                <div key={tier} className={`list-item rw-tier ${r ? '' : 'is-locked'}`}>
                  <Medal icon={track.track.icon} color={TIERS[i].color} locked={!r} size={40} />
                  <div className="body">
                    <div className="title">
                      {TIERS[i].name} · {track.track.label(tier)}
                    </div>
                    {r ? (
                      <div className="meta">Obtenu le {formatDayMonth(r.date)}</div>
                    ) : isNext ? (
                      <div className="meta grow-bar">
                        <Bar value={(Math.min(track.value, tier) - prev) / (tier - prev)} color={TIERS[i].color} />
                        <span>{showValue(track.track, track.value)} / {showValue(track.track, tier)}</span>
                      </div>
                    ) : (
                      <div className="meta">À débloquer</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Sheet>
      )}
    </div>
  );
}

function RecentBadge({ e, today }: { e: Earned; today: string }) {
  return (
    <div className="rw-recent-item" title={e.label}>
      <Medal icon={e.icon} color={e.color} size={52} label={e.name} />
      <span className="rw-recent-name">{e.name.split(' · ')[0]}</span>
      {e.name.includes(' · ') && <span className="rw-recent-tier" style={{ color: e.color }}>{e.name.split(' · ')[1]}</span>}
      <span className="small faint">{relativeLabel(e.date, today)}</span>
    </div>
  );
}

function TrackCard({ t, onOpen }: { t: TrackResult; onOpen: () => void }) {
  const idx = t.reached.length - 1;
  const top = idx >= 0 ? TIERS[idx] : undefined;
  const prev = idx >= 0 ? t.track.tiers[idx] : 0;
  return (
    <button className={`card rw-track ${top ? '' : 'is-locked'}`} onClick={onOpen}>
      <Medal icon={t.track.icon} color={top?.color ?? TIERS[0].color} locked={!top} />
      <div className="body">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="title">{t.track.name}</span>
          {top && <span className="chip tinted" style={{ ['--c' as string]: top.color }}>{top.name}</span>}
        </div>
        <div className="small muted">{t.next !== undefined ? `Prochain : ${t.track.label(t.next)}` : 'Collection complète'}</div>
        {t.next !== undefined ? (
          <div className="grow-bar">
            <Bar value={(Math.min(t.value, t.next) - prev) / (t.next - prev)} color={TIERS[idx + 1]?.color} />
            <span className="small faint">
              {showValue(t.track, t.value)} / {showValue(t.track, t.next)}
            </span>
          </div>
        ) : (
          <div className="small faint">{showValue(t.track, t.value)}</div>
        )}
        <div className="rw-pips" aria-label={`${t.reached.length} palier${t.reached.length > 1 ? 's' : ''} sur ${t.track.tiers.length}`}>
          {t.track.tiers.map((_, i) => (
            <i key={i} style={i <= idx ? { background: TIERS[i].color } : undefined} />
          ))}
        </div>
      </div>
    </button>
  );
}

export function BadgeCount() {
  const r = useRewards();
  if (!r) return null;
  return (
    <span className="row small muted" style={{ gap: 4 }}>
      <Award size={14} /> {r.badges.earned.length} badge{r.badges.earned.length > 1 ? 's' : ''}
    </span>
  );
}
