// Holdudtagelse med forslag til makkerpar
import React, { useState, useEffect, useContext } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { useToast } from '../hooks/useToast'
import { AppContext } from '../App'
import { ratingProfile, shortDate, sideCode, SIDE_NAMES, suggestPairs, todayISO, percent } from '../lib/helpers'
import { TeamPills, Loading, Avatar } from '../components/ui'

const ANSWERS = [
  { status: 'confirmed', symbol: '✓', label: 'Kan spille' },
  { status: 'pending', symbol: '?', label: 'Har ikke svaret' },
  { status: 'declined', symbol: '✕', label: 'Kan ikke' },
]

export default function Lineup() {
  const { data, error } = useData()
  const { clubs, selectedClub } = useContext(AppContext)
  const [params, setParams] = useSearchParams()
  const [statuses, setStatuses] = useState({})
  const { showToast, ToastEl } = useToast()

  const upcoming = (data?.matches || [])
    .filter(m => m.match_type === 'official' && !m.score_us && m.match_date >= todayISO())
    .filter(m => !selectedClub || !m.club_id || m.club_id === selectedClub)
    .sort((a, b) => a.match_date.localeCompare(b.match_date))
  const chosen = params.get('kamp')
  const match = chosen === 'ingen' ? null : upcoming.find(m => String(m.id) === chosen) || upcoming[0] || null
  const matchId = match?.id

  useEffect(() => {
    setStatuses({})
    if (!matchId) return
    let active = true
    supabase.from('match_lineup').select('*').eq('match_id', matchId).then(({ data: rows }) => {
      if (active) setStatuses(Object.fromEntries((rows || []).map(r => [r.player_id, r.status])))
    })
    return () => { active = false }
  }, [matchId])

  if (!data) return <Loading error={error} />

  const clubId = match?.club_id || selectedClub
  const squad = clubId
    ? data.players.filter(p => data.clubPlayers.some(cp => cp.club_id === clubId && cp.player_id === p.id))
    : data.players
  const ready = squad.filter(p => statuses[p.id] === 'confirmed')
  const ratingById = Object.fromEntries(data.players.map(p => [p.id, ratingProfile(data.statsByPlayer[p.id]).overall]))
  const pairs = suggestPairs(ready, data.partnerStats, ratingById)
  const paired = new Set(pairs.flatMap(pr => pr.players.map(p => p.id)))
  const spare = ready.filter(p => !paired.has(p.id))

  const answer = async (playerId, status) => {
    setStatuses(s => ({ ...s, [playerId]: status }))
    if (!matchId) return
    const { error: saveError } = await supabase.from('match_lineup')
      .upsert({ match_id: matchId, player_id: playerId, status }, { onConflict: 'match_id,player_id' })
    if (saveError) showToast('Kunne ikke gemme — prøv igen')
  }

  const copy = () => {
    const lines = [match ? `${match.title}, ${shortDate(match.match_date)}` : 'Holdudtagelse', '']
    pairs.forEach((pr, i) => lines.push(`${i + 1}. ${pr.players.map(p => p.name).join(' + ')}`))
    if (spare.length) lines.push('', `Reserver: ${spare.map(p => p.name).join(', ')}`)
    navigator.clipboard.writeText(lines.join('\n'))
    showToast('Udtagelsen er kopieret!')
  }

  return (
    <div className="narrow">
      <h1 className="title h" style={{ marginBottom: 16 }}>Hold<em>udtagelse</em></h1>
      <TeamPills />

      <div className="field" style={{ marginTop: 16 }}>
        <label htmlFor="lineup-match">Kamp</label>
        <select id="lineup-match" value={match ? String(match.id) : 'ingen'} onChange={e => setParams({ kamp: e.target.value }, { replace: true })}>
          {upcoming.map(m => (
            <option key={m.id} value={String(m.id)}>
              {shortDate(m.match_date)} · {m.title}{m.opponent ? ` mod ${m.opponent}` : ''}
              {m.club_id ? ` (${clubs.find(c => c.id === m.club_id)?.name || ''})` : ''}
            </option>
          ))}
          <option value="ingen">Uden kamp (gemmes ikke)</option>
        </select>
      </div>
      {upcoming.length === 0 && (
        <p className="muted small">Ingen kommende holdkampe. <Link to="/kampe">Opret en kamp</Link> for at gemme svarene.</p>
      )}

      <h2 className="section-title h gold">Hvem kan spille?</h2>
      {squad.length === 0 ? (
        <p className="muted">Der er ingen spillere på holdet endnu.</p>
      ) : (
        <>
          <p className="muted small" style={{ marginBottom: 10 }}>{ready.length} af {squad.length} har meldt klar</p>
          <div className="card availability">
            {squad.map(p => (
              <div key={p.id} className="row">
                <Avatar player={p} size={36} />
                <div className="who">
                  <div style={{ fontWeight: 600 }}>{p.name}</div>
                  <div className="muted small">{SIDE_NAMES[sideCode(p.position)]}</div>
                </div>
                {ANSWERS.map(a => {
                  const on = (statuses[p.id] || 'pending') === a.status
                  return (
                    <button key={a.status} type="button" className={`answer${on ? ` on-${a.status}` : ''}`}
                      aria-label={`${p.name}: ${a.label}`} aria-pressed={on} onClick={() => answer(p.id, a.status)}>
                      {a.symbol}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </>
      )}

      <h2 className="section-title h gold">Foreslåede par</h2>
      {ready.length > 16 ? (
        <p className="muted">Vælg et hold for at få forslag.</p>
      ) : pairs.length === 0 ? (
        <p className="muted">Meld mindst en venstre- og en højrespiller klar for at få forslag.</p>
      ) : (
        <>
          {pairs.map((pr, i) => (
            <div key={pr.players.map(p => p.id).join()} className="card pair">
              <div style={{ flex: '1 1 200px' }}>
                <div className="h" style={{ fontSize: 23, lineHeight: 1.1 }}>{i + 1}. {pr.players.map(p => p.name).join(' + ')}</div>
                <div className="muted small" style={{ marginTop: 4 }}>
                  {pr.played ? `Har vundet ${pr.won} af ${pr.played} kampe sammen` : 'Har ikke spillet sammen endnu'}
                </div>
              </div>
              <div className="pair-badge h">{pr.played >= 3 ? percent(pr.won, pr.played) : 'Ny'}</div>
            </div>
          ))}
          {spare.length > 0 && <p className="muted small">Uden makker: {spare.map(p => p.name).join(', ')}</p>}
          <button type="button" className="btn-line" onClick={copy} style={{ marginTop: 8 }}>Kopiér til beskeden</button>
        </>
      )}
      {ToastEl}
    </div>
  )
}
