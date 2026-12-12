// DPF-turneringer, som spillere fra klubben er meldt til (hentes dagligt fra Rankedin)
import React, { useContext } from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../lib/data'
import { AppContext } from '../App'
import { todayISO } from '../lib/helpers'
import { TeamPills, Avatar, Loading } from '../components/ui'

const dateText = iso => new Date(`${iso}T12:00:00`)

// Samler tilmeldingerne pr. turnering. Spiller to af vores sammen, vises parret kun én gang.
function groupTournaments(data, include) {
  const today = todayISO()
  const events = new Map()
  data.rankedin.forEach(r => {
    const player = data.playerById[r.player_id]
    if (!player || !include(player.id)) return
    ;(r.lunar?.tournaments || []).filter(t => t.end >= today).forEach(t => {
      if (!events.has(t.id)) events.set(t.id, { ...t, pairs: new Map() })
      const pairs = events.get(t.id).pairs
      const key = [t.class_name, ...[player.rankedin_id, t.partner_rankedin_id || ''].sort()].join('|')
      if (pairs.has(key)) pairs.get(key).players.push(player)
      else pairs.set(key, { key, className: t.class_name, partner: t.partner, players: [player] })
    })
  })
  return [...events.values()].sort((a, b) => a.start.localeCompare(b.start))
}

export default function Tournaments() {
  const { data, error } = useData()
  const { selectedClub } = useContext(AppContext)
  if (!data) return <Loading error={error} />

  const include = id => !selectedClub || data.clubPlayers.some(cp => cp.club_id === selectedClub && cp.player_id === id)
  const events = groupTournaments(data, include)
  const fetched = data.rankedin.some(r => r.lunar?.tournaments)

  return (
    <div className="narrow">
      <h1 className="title h">DPF <em>turneringer</em></h1>
      <p className="muted" style={{ margin: '10px 0 16px' }}>Her er vi meldt til. Hentes fra Rankedin en gang i døgnet.</p>
      <div style={{ marginBottom: 18 }}><TeamPills /></div>

      {events.length === 0 && (
        <p className="muted">
          {fetched ? 'Ingen er meldt til en DPF-turnering lige nu.' : 'Der er ikke hentet tilmeldinger endnu.'}
        </p>
      )}

      <div className="tourn-list">
        {events.map(e => (
          <article key={e.id} className="card tourn">
            <div className="tourn-date" aria-hidden="true">
              <b className="h">{dateText(e.start).getDate()}</b>
              <span>{dateText(e.start).toLocaleDateString('da-DK', { month: 'short' }).replace('.', '')}</span>
            </div>
            <div className="tourn-body">
              <h2>{e.name}</h2>
              <p className="muted small">
                {dateText(e.start).toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'long' })}
                {e.location && ` · ${e.location}`}
              </p>
              <ul>
                {[...e.pairs.values()].map(pair => (
                  <li key={pair.key}>
                    <span className="tourn-faces">
                      {pair.players.map(p => <Avatar key={p.id} player={p} size={34} />)}
                    </span>
                    <span>
                      <span className="tourn-names">
                        {pair.players.map((p, i) => (
                          <React.Fragment key={p.id}>
                            {i > 0 && ' + '}
                            <Link to={`/spiller/${p.id}`}>{p.name}</Link>
                          </React.Fragment>
                        ))}
                        {pair.players.length === 1 && pair.partner && <span className="muted"> + {pair.partner}</span>}
                      </span>
                      {pair.className && <span className="tourn-class">{pair.className}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {/* Linket kommer fra databasen, så kun Rankedin-adresser vises */}
              {String(e.url).startsWith('https://www.rankedin.com/') && (
                <a className="tourn-link" href={e.url} target="_blank" rel="noreferrer">Se turneringen på Rankedin ↗</a>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
