// Holdsiden: tilmelding til kampe, stilling og resultater
import React, { useState, useEffect, useContext } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { useToast } from '../hooks/useToast'
import { AppContext } from '../App'
import { APP_URL, longDate, todayISO } from '../lib/helpers'
import { Pills, Loading } from '../components/ui'

const shortName = name => name.replace(/\s*x\s*rulo\.dk/i, '').trim()

// Kobler vores hold til holdet på Rankedin: først på navnet, ellers på hvem der spiller der
function linkLeagueTeams(clubs, data) {
  // Hold fra tidligere sæsoner opdateres ikke længere og springes over
  const newest = Math.max(0, ...data.leagueTeams.map(t => Date.parse(t.updated_at) || 0))
  const teams = data.leagueTeams.filter(t => newest - (Date.parse(t.updated_at) || 0) < 3 * 86400000)
  const links = {}
  const taken = new Set()
  const link = (clubId, team) => {
    if (links[clubId] || taken.has(team.team_id)) return
    links[clubId] = team
    taken.add(team.team_id)
  }

  clubs.forEach(c => {
    const sameName = teams.find(t => shortName(t.team_name).toLowerCase() === c.name.toLowerCase())
    if (sameName) link(c.id, sameName)
  })

  const candidates = []
  clubs.forEach(c => {
    const ids = data.players
      .filter(p => p.rankedin_id && data.clubPlayers.some(cp => cp.club_id === c.id && cp.player_id === p.id))
      .map(p => p.rankedin_id)
    teams.forEach(team => {
      const overlap = (team.player_rankedin_ids || []).filter(id => ids.includes(id)).length
      if (overlap >= 3) candidates.push({ clubId: c.id, team, overlap })
    })
  })
  candidates.sort((a, b) => b.overlap - a.overlap).forEach(x => link(x.clubId, x.team))
  return links
}

function DateBox({ iso }) {
  const date = iso ? new Date(`${iso}T12:00:00`) : null
  return (
    <div className="date-box">
      <b className="h">{date ? date.getDate() : '?'}</b>
      <span>{date ? date.toLocaleDateString('da-DK', { month: 'short' }).replace('.', '') : ''}</span>
    </div>
  )
}

function Result({ match }) {
  const us = match.is_home ? match.home_score : match.away_score
  const them = match.is_home ? match.away_score : match.home_score
  return (
    <div className="card fixture">
      <DateBox iso={match.date} />
      <div className="fixture-body">
        <div className="opponent">{match.is_home ? match.away : match.home}</div>
        <div className="meta">
          {[match.is_home ? 'Hjemme' : 'Ude', match.round && `Runde ${match.round}`, match.location].filter(Boolean).join(' · ')}
        </div>
      </div>
      <span className={`score h${match.won ? ' win' : ''}`} aria-label={`${match.won ? 'Vundet' : 'Ikke vundet'} ${us} til ${them}`}>
        {us}–{them}
      </span>
    </div>
  )
}

export default function Teams() {
  const { data, error, reload } = useData()
  const { clubs, setSelectedClub } = useContext(AppContext)
  const [params, setParams] = useSearchParams()
  const [me, setMe] = useState(() => localStorage.getItem('padel_me') || '')
  const [answers, setAnswers] = useState({}) // { kamp-id: { spiller-id: status } }
  const { showToast, ToastEl } = useToast()

  useEffect(() => {
    if (!data) return
    let active = true
    const open = data.matches.filter(m => m.club_id && !m.score_us && m.match_date >= todayISO())
    Promise.all(open.map(m => supabase.from('match_lineup').select('*').eq('match_id', m.id))).then(results => {
      if (!active) return
      setAnswers(Object.fromEntries(open.map((m, i) =>
        [m.id, Object.fromEntries((results[i].data || []).map(r => [r.player_id, r.status]))])))
    })
    return () => { active = false }
  }, [data])

  if (!data || clubs.length === 0) return <Loading error={error} />

  const isOn = (clubId, playerId) => data.clubPlayers.some(cp => cp.club_id === clubId && String(cp.player_id) === String(playerId))
  const wanted = params.get('hold') || localStorage.getItem('padel_team')
  const club = clubs.find(c => String(c.id) === wanted) || clubs.find(c => me && isOn(c.id, me)) || clubs[0]
  const pick = id => {
    localStorage.setItem('padel_team', String(id))
    setParams({ hold: String(id) }, { replace: true })
  }
  const chooseMe = id => {
    setMe(id)
    localStorage.setItem('padel_me', id)
  }

  const league = linkLeagueTeams(clubs, data)[club.id]
  const standings = league?.standings || []
  const ours = standings.find(s => s.ours)
  const results = (league?.fixtures || []).filter(f => f.played).reverse()
  const squad = data.players.filter(p => isOn(club.id, p.id))
  const others = data.players.filter(p => !isOn(club.id, p.id))

  // Kampe oprettet i appen + kampe fra Rankedin, som ikke er oprettet endnu
  const clubMatches = data.matches.filter(m => m.club_id === club.id)
  const upcoming = [
    ...clubMatches.filter(m => !m.score_us && m.match_date >= todayISO()).map(m => ({
      key: String(m.id), matchId: m.id, date: m.match_date, official: m.match_type === 'official',
      title: m.opponent ? `Mod ${m.opponent}` : m.title,
      meta: [m.match_type === 'official' ? 'Holdkamp' : 'Ranglistekamp', m.location],
    })),
    ...(league?.fixtures || [])
      .filter(f => !f.played && f.date >= todayISO() && !clubMatches.some(m => m.match_date === f.date))
      .map(f => ({
        key: `r${f.id}`, fixture: f, date: f.date, official: true,
        title: `Mod ${f.is_home ? f.away : f.home}`,
        meta: [f.is_home ? 'Hjemme' : 'Ude', f.time, f.location],
      })),
  ].sort((a, b) => a.date.localeCompare(b.date))

  // En kamp fra Rankedin oprettes i appen, første gang nogen svarer på den
  const createFromFixture = async (f) => {
    const { data: found } = await supabase.from('matches').select('*').eq('club_id', club.id).eq('match_date', f.date)
    if (found?.length) return found[0].id
    const { data: created } = await supabase.from('matches').insert({
      title: `Lunar Ligaen${f.round ? `, runde ${f.round}` : ''}`,
      match_date: f.date, location: f.location || null, match_type: 'official',
      opponent: f.is_home ? f.away : f.home, voting_open: false, club_id: club.id,
    }).select().single()
    return created?.id
  }

  const answer = async (item, status) => {
    if (!me) { showToast('Vælg først dit navn øverst'); return }
    const matchId = item.matchId || await createFromFixture(item.fixture)
    if (!matchId) { showToast('Kunne ikke gemme — prøv igen'); return }
    const next = answers[matchId]?.[me] === status ? 'pending' : status
    const { error: saveError } = await supabase.from('match_lineup')
      .upsert({ match_id: matchId, player_id: me, status: next }, { onConflict: 'match_id,player_id' })
    if (saveError) { showToast('Kunne ikke gemme — prøv igen'); return }
    setAnswers(a => ({ ...a, [matchId]: { ...a[matchId], [me]: next } }))
    showToast(next === 'confirmed' ? 'Du er meldt til' : next === 'declined' ? 'Du er meldt fra' : 'Dit svar er fjernet')
    if (!item.matchId) reload()
  }

  const share = () => {
    navigator.clipboard.writeText(`Meld dig til eller fra kampene for ${club.name}:\n${APP_URL}#/hold?hold=${club.id}`)
    showToast('Link kopieret!')
  }

  return (
    <div className="narrow">
      <h1 className="title h" style={{ marginBottom: 16 }}>Vores <em>hold</em></h1>
      <Pills label="Vælg hold" value={club.id} onChange={pick}
        options={clubs.map(c => ({ value: c.id, label: c.name }))} />

      <section className="hero team-head">
        <div>
          <div className="eyebrow">{league?.pool_name || 'Lunar Ligaen'}</div>
          <h2 className="h">{club.name}</h2>
          {ours && (
            <div className="muted small" style={{ marginTop: 8 }}>
              {ours.played} kampe · {ours.wins} vundet{ours.draws ? ` · ${ours.draws} uafgjort` : ''} · {ours.losses} tabt · {ours.points} point
            </div>
          )}
        </div>
        {ours && (
          <div className="team-pos">
            <b className="h">{ours.position}.</b>
            <span className="muted small">plads af {standings.length}</span>
          </div>
        )}
      </section>

      <h2 className="section-title h gold">Kommende kampe</h2>
      <div className="field">
        <label htmlFor="team-me">Hvem er du? (huskes på denne telefon)</label>
        <select id="team-me" value={me} onChange={e => chooseMe(e.target.value)}>
          <option value="">Vælg dit navn</option>
          {squad.length > 0 && (
            <optgroup label={club.name}>
              {squad.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </optgroup>
          )}
          <optgroup label="Andre spillere">
            {others.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </optgroup>
        </select>
      </div>

      {upcoming.length === 0 ? (
        <p className="muted small">
          Ingen kommende kampe endnu. <Link to="/kampe">Opret en kamp</Link> og vælg {club.name}, så kan holdet melde til og fra her.
        </p>
      ) : (
        <div className="fixtures">
          {upcoming.map(item => {
            const rows = (item.matchId && answers[item.matchId]) || {}
            const people = data.players.filter(p => isOn(club.id, p.id) || ['confirmed', 'declined'].includes(rows[p.id]))
            const yes = people.filter(p => rows[p.id] === 'confirmed')
            const no = people.filter(p => rows[p.id] === 'declined')
            const waiting = people.filter(p => !yes.includes(p) && !no.includes(p))
            const names = list => list.map(p => p.name).join(', ') || 'ingen'
            return (
              <div key={item.key} className="card signup">
                <div className="signup-top">
                  <DateBox iso={item.date} />
                  <div className="fixture-body">
                    <div className="opponent">{item.title}</div>
                    <div className="meta">{item.meta.filter(Boolean).join(' · ')}</div>
                  </div>
                </div>
                <div className="rsvp">
                  <button type="button" className={rows[me] === 'confirmed' ? 'yes' : ''} aria-pressed={rows[me] === 'confirmed'}
                    onClick={() => answer(item, 'confirmed')}>✓ Jeg kan</button>
                  <button type="button" className={rows[me] === 'declined' ? 'no' : ''} aria-pressed={rows[me] === 'declined'}
                    onClick={() => answer(item, 'declined')}>✕ Jeg kan ikke</button>
                </div>
                <div className="who-list">
                  <div><b>Kan spille ({yes.length}):</b> {names(yes)}</div>
                  <div><b>Kan ikke ({no.length}):</b> {names(no)}</div>
                  <div><b>Mangler at svare ({waiting.length}):</b> {names(waiting)}</div>
                  {item.matchId && item.official && (
                    <Link to={`/udtagelse?kamp=${item.matchId}`} onClick={() => setSelectedClub(club.id)}>Sæt holdet →</Link>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
      <button type="button" className="btn-line" onClick={share} style={{ marginTop: 12 }}>Kopiér link til holdet</button>

      {standings.length > 0 && (
        <>
          <h2 className="section-title h gold">Stillingen</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">#</th><th scope="col" className="left">Hold</th>
                  <th scope="col" title="Kampe">K</th><th scope="col" title="Vundet">V</th><th scope="col" title="Tabt">T</th>
                  <th scope="col" title="Forskel i vundne og tabte kampe">+/−</th><th scope="col">Point</th>
                </tr>
              </thead>
              <tbody>
                {standings.map(s => (
                  <tr key={`${s.position}-${s.name}`} className={s.ours ? 'lead' : ''}>
                    <td>{s.position}</td>
                    <td className="left">{shortName(s.name)}</td>
                    <td>{s.played}</td><td>{s.wins}</td><td>{s.losses}</td>
                    <td>{s.difference > 0 ? '+' : ''}{s.difference}</td>
                    <td><b>{s.points}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {results.length > 0 && (
        <>
          <h2 className="section-title h gold">Resultater</h2>
          <div className="fixtures">{results.map(f => <Result key={f.id} match={f} />)}</div>
        </>
      )}

      <h2 className="section-title h gold">Spillere på holdet</h2>
      {squad.length === 0 ? (
        <p className="muted small">Ingen spillere endnu. Tilføj dem under Mere → Admin → Hold.</p>
      ) : (
        <div className="chips">
          {squad.map(p => <Link key={p.id} className="chip" to={`/spiller/${p.id}`}>{p.name}</Link>)}
        </div>
      )}

      {league && (
        <p className="muted small" style={{ marginTop: 20 }}>
          Stilling og resultater fra Rankedin, hvor holdet hedder {shortName(league.team_name)} · opdateret {longDate(new Date(league.updated_at).toISOString().slice(0, 10))}
        </p>
      )}
      {ToastEl}
    </div>
  )
}
