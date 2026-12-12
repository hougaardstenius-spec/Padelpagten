// Truppen: overblik over alle spillere
import React, { useState, useContext } from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../lib/data'
import { AppContext } from '../App'
import { ratingProfile, seasonOf, sideCode, SIDE_NAMES, STROKE_LAYOUT, todayISO } from '../lib/helpers'
import { TeamPills, Pills, Avatar, Loading, InternalClimber } from '../components/ui'

const SIDE_FILTERS = [
  { value: 'alle', label: 'Alle sider' },
  { value: 'VN', label: 'Venstre' },
  { value: 'HØ', label: 'Højre' },
  { value: 'HY', label: 'Hybrid' },
]
const GROUPS = [
  { side: 'VN', title: 'Venstre side' },
  { side: 'HØ', title: 'Højre side' },
  { side: 'HY', title: 'Hybrid' },
]
const STROKES = STROKE_LAYOUT.flatMap(b => b.sections.flatMap(s => s.strokes))

const splitName = name => {
  const parts = name.trim().split(/\s+/)
  return parts.length > 1 ? [parts.slice(0, -1).join(' '), parts[parts.length - 1]] : ['', name]
}

function PlayerTile({ player, shownValue, clubLabel, rankedin }) {
  const [first, last] = splitName(player.name)
  const side = SIDE_NAMES[sideCode(player.position)]
  const dpf = rankedin?.standing ? ` · DPF ${rankedin.standing}` : ''

  // Har spilleren et tegnet kort, står navn og hold allerede på billedet
  if (player.card_url) {
    return (
      <Link to={`/spiller/${player.id}`} className="pc pc-art">
        <img src={player.card_url} alt={player.name} width="600" height="818" loading="lazy" />
        <span className="pc-art-foot">
          <span className="pc-rating h">{shownValue}</span>
          <span>{rankedin?.standing ? `DPF ${rankedin.standing}` : side}</span>
        </span>
      </Link>
    )
  }

  return (
    <Link to={`/spiller/${player.id}`} className="pc">
      <span className="pc-top">
        <span className="pc-rating h">{shownValue}</span>
        {clubLabel && <span className="pc-badge">{clubLabel}</span>}
      </span>
      <Avatar player={player} size={92} />
      <span className="pc-first">{first || ' '}</span>
      <span className="pc-last h">{last}</span>
      <span className="pc-foot">
        {side}{dpf}
      </span>
    </Link>
  )
}

export default function Cards() {
  const { data, error } = useData()
  const { clubs, selectedClub } = useContext(AppContext)
  const [side, setSide] = useState('alle')
  const [sort, setSort] = useState('navn')
  const [search, setSearch] = useState('')
  if (!data) return <Loading error={error} />

  const profiles = Object.fromEntries(data.players.map(p => [p.id, ratingProfile(data.statsByPlayer[p.id])]))
  const clubsOf = id => data.clubPlayers.filter(cp => cp.player_id === id).map(cp => cp.club_id)
  const clubLabel = id => clubsOf(id)
    .map(cid => clubs.find(c => c.id === cid)?.name.replace(/^Padel(værket|pagten) /i, ''))
    .filter(Boolean).join(' · ')

  const shown = data.players.filter(p =>
    (!selectedClub || clubsOf(p.id).includes(selectedClub)) &&
    (side === 'alle' || sideCode(p.position) === side) &&
    p.name.toLowerCase().includes(search.trim().toLowerCase())
  )

  const valueFor = p => {
    const profile = profiles[p.id]
    if (sort === 'off') return profile.off
    if (sort === 'def') return profile.def
    return profile.values[sort] ?? profile.overall
  }
  const ranked = [...shown].sort((a, b) => sort === 'dpf'
    ? (data.rankedinByPlayer[a.id]?.standing || 1e9) - (data.rankedinByPlayer[b.id]?.standing || 1e9)
    : valueFor(b) - valueFor(a))

  const climber = data.rankedin
    .filter(r => r.standing_diff > 0 && data.playerById[r.player_id])
    .sort((a, b) => b.standing_diff - a.standing_diff)[0]

  const tile = p => (
    <PlayerTile key={p.id} player={p} clubLabel={clubLabel(p.id)} rankedin={data.rankedinByPlayer[p.id]}
      shownValue={sort === 'navn' || sort === 'dpf' ? profiles[p.id].overall : valueFor(p)} />
  )

  return (
    <>
      <section className="hero squad-hero">
        <div>
          <div className="eyebrow">Sæson {seasonOf(todayISO()).label}</div>
          <h1 className="h">TRUPPEN</h1>
        </div>
        <div className="banner-stack">
          {climber && (
            <Link to={`/spiller/${climber.player_id}`} className="gold-banner">
              <span className="big h">▲{climber.standing_diff}</span>
              <span>
                <span className="label">Ugens højdespringer, DPF · uge {climber.week}</span>
                <span className="name h">{data.playerById[climber.player_id].name}</span>
                <span className="small">Nu nr. {climber.standing} på DPF's rangliste</span>
              </span>
            </Link>
          )}
          <InternalClimber data={data} />
        </div>
      </section>

      <div className="filters">
        <TeamPills />
        <Pills label="Vælg side" value={side} onChange={setSide} options={SIDE_FILTERS} />
        <div className="filter-row">
          <input aria-label="Søg efter spiller" placeholder="Søg efter navn" value={search} onChange={e => setSearch(e.target.value)} />
          <select aria-label="Sortér spillere" value={sort} onChange={e => setSort(e.target.value)}>
            <option value="navn">Opdelt på side</option>
            <option value="samlet">Bedst samlet</option>
            <option value="off">Bedst offensiv</option>
            <option value="def">Bedst defensiv</option>
            <option value="dpf">DPF-ranglisten</option>
            <optgroup label="Bedste slag">
              {STROKES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </optgroup>
          </select>
        </div>
      </div>

      <p className="muted small" style={{ marginTop: 12 }}>Viser {shown.length} af {data.players.length} spillere</p>
      {shown.length === 0 && <p className="muted" style={{ marginTop: 20 }}>Ingen spillere matcher filtrene.</p>}

      {sort === 'navn'
        ? GROUPS.map(g => {
            const players = shown.filter(p => sideCode(p.position) === g.side)
            if (players.length === 0) return null
            return (
              <section key={g.side}>
                <h2 className="section-title h gold">{g.title}</h2>
                <div className="player-grid">{players.map(tile)}</div>
              </section>
            )
          })
        : <div className="player-grid" style={{ marginTop: 20 }}>{ranked.map(tile)}</div>}
    </>
  )
}
