// Spillersiden: FIFA-kort, alle slag, statistik og trofæer
import React, { useState, useContext } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useData } from '../lib/data'
import ClipList, { MeSelect, useMe } from './ClipList'
import { AppContext } from '../App'
import {
  computeRanking, isAttending, longDate, percent, playerMatches, quarterOf, ratingProfile, seasonOf, shortDate,
  sideCode, SIDE_NAMES, socialStats, todayISO, trophiesFor,
} from '../lib/helpers'
import { Pills, Loading, TrophyIcon } from './ui'

const TABS = [
  { value: 'intern', label: 'Kampresultater' },
  { value: 'lunar', label: 'Lunar Ligaen' },
  { value: 'social', label: 'Socialt' },
]

function lunarStats(rankedin) {
  const lunar = rankedin?.lunar
  const played = lunar?.played || 0
  const tiles = [
    [played, 'Kampe'],
    [lunar?.won || 0, 'Sejre'],
    [percent(lunar?.won || 0, played), 'Sejrsprocent'],
  ]
  if (rankedin?.wins_year != null) tiles.push([`${rankedin.wins_year}–${rankedin.losses_year}`, 'Alle kampe i år (V–T)'])
  return {
    tiles,
    rows: (lunar?.matches || []).slice(0, 6).map(m => ({
      key: m.id,
      what: `${shortDate(m.date)} · mod ${m.opponent} · med ${m.partner}`,
      result: `${m.won ? 'Vundet' : 'Tabt'} ${m.score}`,
    })),
    empty: 'Ingen Lunar-kampe registreret på Rankedin i denne sæson.',
    source: 'Hentes automatisk fra Rankedin.',
  }
}

const RESULTS_SHOWN = 6

function internalStats(data, player, points) {
  const played = playerMatches(data, player.id)
  const won = played.filter(m => m.won).length
  return {
    tiles: [[played.length, 'Kampe'], [won, 'Sejre'], [percent(won, played.length), 'Sejrsprocent'], [points, 'Point i kvartalet']],
    rows: played.map(m => ({
      key: m.match.id,
      what: [
        shortDate(m.match.match_date),
        m.match.match_type === 'official' ? 'Holdkamp' : 'Ranglistekamp',
        m.match.title,
        m.partner && `med ${m.partner}`,
        m.opponents.length > 0 && `mod ${m.opponents.join(' og ')}`,
      ].filter(Boolean).join(' · '),
      result: `${m.won ? 'Vundet' : 'Tabt'} ${m.sets.join(' ')}`.trim(),
    })),
    empty: 'Ingen kampresultater registreret endnu.',
    source: 'Holdkampe og ranglistekampe med resultat i appen. Siden Statistik tæller kun holdkampe.',
  }
}

function socialSummary(data, player) {
  const season = seasonOf(todayISO())
  const { events, rows } = socialStats(data, season.key)
  const mine = rows.find(r => r.player_id === player.id) || { attended: 0, wins: 0, podiums: 0 }
  return {
    tiles: [[`${mine.attended} af ${events.length}`, 'Mødt op'], [percent(mine.attended, events.length), 'Fremmøde'], [mine.wins, 'Sejre'], [mine.podiums, 'Podiepladser']],
    rows: events
      .map(e => ({ e, a: data.attendance.find(a => a.event_id === e.id && a.player_id === player.id && isAttending(a)) }))
      .filter(x => x.a)
      .map(({ e, a }) => ({ key: e.id, what: `${e.title} · ${longDate(e.event_date)}`, result: a.placing ? `Nr. ${a.placing}` : 'Deltog' })),
    empty: 'Ingen arrangementer i denne sæson endnu.',
    source: `Sæson ${season.label}.`,
  }
}

function StrokeCard({ block }) {
  return (
    <div className="card stroke-card">
      <div className="stroke-head">
        <h3 className="h">{block.title}</h3>
        <div className="ring" style={{ background: `conic-gradient(var(--gold) ${block.score * 3.6}deg, #332e1f 0)` }}>
          <span className="h">{block.score}</span>
        </div>
      </div>
      {block.sections.map(section => (
        <div key={section.title}>
          <div className="stroke-section">{section.title}</div>
          {section.strokes.map(s => (
            <div key={s.key} className="stroke">
              <div className="stroke-label"><span>{s.label}</span><b>{s.value}</b></div>
              <div className="bar"><div style={{ width: `${s.value}%` }} /></div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

export default function PlayerPage() {
  const { id } = useParams()
  const { data, error, reload } = useData()
  const { clubs } = useContext(AppContext)
  const [chosenTab, setTab] = useState(null) // null = vælg automatisk
  const [showAll, setShowAll] = useState(false)
  const [me, setMe] = useMe(data)
  if (!data) return <Loading error={error} />

  const player = data.players.find(p => String(p.id) === id)
  if (!player) return <p className="muted">Spilleren findes ikke. <Link to="/truppen">Til truppen</Link></p>

  const profile = ratingProfile(data.statsByPlayer[player.id])
  const rankedin = data.rankedinByPlayer[player.id]
  const side = sideCode(player.position)
  const teamNames = data.clubPlayers
    .filter(cp => cp.player_id === player.id)
    .map(cp => clubs.find(c => c.id === cp.club_id)?.name)
    .filter(Boolean)
  const points = computeRanking(data, quarterOf(todayISO()).key).find(r => r.player_id === player.id)?.points || 0
  const trophies = trophiesFor(data, player.id)
  // Kampresultaterne vises først, når spilleren har nogen
  const tab = chosenTab || (data.matchPlayers.some(mp => mp.player_id === player.id) ? 'intern' : 'lunar')
  const stats = tab === 'lunar' ? lunarStats(rankedin)
    : tab === 'intern' ? internalStats(data, player, points)
    : socialSummary(data, player)
  const partners = data.partnerStats
    .filter(s => s.player_id === player.id && s.matches_played >= 3 && data.playerById[s.partner_id])
    .sort((a, b) => b.matches_won / b.matches_played - a.matches_won / a.matches_played)
    .slice(0, 3)
  const diff = rankedin?.standing_diff
  const clips = data.clips.filter(c => c.player_ids?.includes(player.id))

  return (
    <>
      <Link to="/truppen" className="back-link">← Truppen</Link>
      <section className="hero player-hero">
        {player.card_url ? (
          <div className="art-card">
            <img src={player.card_url} alt={`Spillerkort for ${player.name}`} width="600" height="818" />
            <div className="art-stats">
              <div className="fifa-rating h">{profile.overall}</div>
              <div className="fifa-grid">
                {profile.summary.map(s => <div key={s.label}><span className="h">{s.value}</span> {s.label}</div>)}
              </div>
            </div>
          </div>
        ) : (
        <div className="fifa">
          <div className="fifa-inner">
            <div className="fifa-rating h">{profile.overall}</div>
            <div className="fifa-side">{SIDE_NAMES[side]}</div>
            {player.avatar_url && <img className="fifa-photo" src={player.avatar_url} alt="" />}
            <div className="fifa-name h">{player.name.trim().split(/\s+/).pop()}</div>
            <div className="fifa-grid">
              {profile.summary.map(s => <div key={s.label}><span className="h">{s.value}</span> {s.label}</div>)}
            </div>
          </div>
        </div>
        )}
        <div className="player-info">
          <div className="eyebrow" style={{ letterSpacing: 1 }}>
            {[side === 'HY' ? 'Hybrid, begge sider' : `${SIDE_NAMES[side]} side`, ...teamNames].join(' · ')}
          </div>
          <h1 className="h">{player.name}</h1>
          <div className="stat-boxes">
            <div className="stat-box">
              <b className="h">{rankedin?.standing || '–'}</b>
              <span>DPF {rankedin?.ranking_list || 'rangliste'}</span>
            </div>
            <div className="stat-box">
              <b className="h gold">{diff > 0 ? `▲${diff}` : diff < 0 ? `▼${-diff}` : diff === 0 ? '0' : '–'}</b>
              <span>Denne uge</span>
            </div>
            <div className="stat-box">
              <b className="h">{points}</b>
              <span>Interne point</span>
            </div>
          </div>
          {profile.strong.length > 0 && (
            <>
              <div className="chip-label">Styrker</div>
              <div className="chips">{profile.strong.map(s => <span key={s.key} className="chip filled">{s.label} {s.value}</span>)}</div>
              <div className="chip-label">Skal trænes</div>
              <div className="chips">{profile.weak.map(s => <span key={s.key} className="chip">{s.label} {s.value}</span>)}</div>
            </>
          )}
        </div>
      </section>

      <h2 className="section-title h">Alle slag</h2>
      <div className="stroke-grid">
        {profile.blocks.map(b => <StrokeCard key={b.title} block={b} />)}
      </div>

      <h2 className="section-title h">Statistik</h2>
      <Pills label="Vælg statistik" value={tab} onChange={setTab} options={TABS} />
      <div className="tiles">
        {stats.tiles.map(([value, label]) => (
          <div key={label} className="card tile"><b className="h">{value}</b><span>{label}</span></div>
        ))}
      </div>
      <div className="card rows">
        {stats.rows.length === 0
          ? <div className="row muted">{stats.empty}</div>
          : (showAll ? stats.rows : stats.rows.slice(0, RESULTS_SHOWN)).map(r => <div key={r.key} className="row"><span>{r.what}</span><b>{r.result}</b></div>)}
      </div>
      {stats.rows.length > RESULTS_SHOWN && (
        <button type="button" className="btn-line" style={{ marginTop: 10 }} onClick={() => setShowAll(v => !v)}>
          {showAll ? 'Vis færre' : `Vis alle (${stats.rows.length})`}
        </button>
      )}
      <p className="muted small" style={{ marginTop: 8 }}>{stats.source}</p>

      {tab === 'intern' && partners.length > 0 && (
        <>
          <div className="chip-label">Bedste makkere (mindst 3 kampe)</div>
          <div className="chips">
            {partners.map(s => (
              <Link key={s.partner_id} to={`/spiller/${s.partner_id}`} className="chip">
                {data.playerById[s.partner_id].name} · {percent(s.matches_won, s.matches_played)}
              </Link>
            ))}
          </div>
        </>
      )}

      <h2 className="section-title h">Trofæskabet</h2>
      {trophies.length === 0 ? (
        <p className="muted">Ingen trofæer endnu.</p>
      ) : (
        <div className="trophy-grid">
          {trophies.map(t => (
            <div key={t.id} className="card trophy">
              <div className="medal"><TrophyIcon /></div>
              <strong>{t.title}</strong>
              <small>{t.subtitle}</small>
            </div>
          ))}
        </div>
      )}

      {clips.length > 0 && (
        <div className="narrow" style={{ margin: 0 }}>
          <h2 className="section-title h">Klip</h2>
          <MeSelect data={data} me={me} onChange={setMe} />
          <ClipList clips={clips} data={data} reload={reload} me={me} />
        </div>
      )}
    </>
  )
}
