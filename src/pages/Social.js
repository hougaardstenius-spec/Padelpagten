// Sociale arrangementer: vindere, fremmøde og sæsonens mest sociale
import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../lib/data'
import { longDate, seasonOf, socialStats, todayISO } from '../lib/helpers'
import { Pills, Loading, TrophyIcon } from '../components/ui'

export default function Social() {
  const { data, error } = useData()
  const current = seasonOf(todayISO())
  const [seasonKey, setSeasonKey] = useState(current.key)
  if (!data) return <Loading error={error} />

  const seasons = [...new Set([current.key, ...data.events.map(e => seasonOf(e.event_date).key)])].sort().reverse()
  const { events, rows } = socialStats(data, seasonKey)
  const leaders = rows.filter(r => r.attended === rows[0]?.attended)
  const name = id => data.playerById[id]?.name || 'Ukendt'

  return (
    <div className="narrow">
      <h1 className="title h" style={{ marginBottom: 16 }}>Socialt</h1>
      {seasons.length > 1 && (
        <div style={{ marginBottom: 16 }}>
          <Pills label="Vælg sæson" value={seasonKey} onChange={setSeasonKey}
            options={seasons.map(k => ({ value: k, label: `Sæson ${seasonOf(`${k}-09-01`).label}` }))} />
        </div>
      )}

      {events.length === 0 ? (
        <p className="muted">Ingen arrangementer i denne sæson endnu. De oprettes under Mere → Admin → Socialt.</p>
      ) : (
        <>
          {leaders.length > 0 && (
            <Link to={leaders.length === 1 ? `/spiller/${leaders[0].player_id}` : '/socialt'} className="gold-banner">
              <span className="medal" style={{ margin: 0, background: 'var(--black)', color: 'var(--gold-light)' }}><TrophyIcon size={40} /></span>
              <span>
                <span className="label">{seasonKey === current.key ? 'Sæsonens mest sociale lige nu' : 'Sæsonens mest sociale'}</span>
                <span className="name h">{leaders.length > 3 ? `${leaders.length} spillere står lige` : leaders.map(l => name(l.player_id)).join(' og ')}</span>
                <span className="small">Har været med til {leaders[0].attended} af {events.length} arrangementer</span>
              </span>
            </Link>
          )}

          <h2 className="section-title h gold">Vindere</h2>
          <div className="event-grid">
            {events.map(event => {
              const attending = data.attendance.filter(a => a.event_id === event.id)
              const podium = attending.filter(a => a.placing).sort((a, b) => a.placing - b.placing)
              return (
                <div key={event.id} className="card event">
                  <h3 className="h">{event.title}</h3>
                  <div className="muted small" style={{ marginBottom: 12 }}>{longDate(event.event_date)} · {attending.length} spillere med</div>
                  {podium.length === 0 && <div className="muted small">Ingen placeringer registreret</div>}
                  {podium.map(a => (
                    <div key={a.id} className={a.placing === 1 ? 'winner' : 'runner-up'}>{a.placing}. {name(a.player_id)}</div>
                  ))}
                </div>
              )
            })}
          </div>

          <h2 className="section-title h gold">Fremmøde</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th scope="col">#</th><th scope="col" className="left">Spiller</th><th scope="col">Mødt op</th><th scope="col">Sejre</th></tr>
              </thead>
              <tbody>
                {rows.map(r => {
                  const position = rows.findIndex(x => x.attended === r.attended) + 1
                  return (
                    <tr key={r.player_id} className={position === 1 ? 'lead' : ''}>
                      <td>{position}</td>
                      <td className="left"><Link to={`/spiller/${r.player_id}`}>{name(r.player_id)}</Link></td>
                      <td><b>{r.attended} af {events.length}</b></td>
                      <td>{r.wins}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
