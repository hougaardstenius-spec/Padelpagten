// Sociale arrangementer: tilmelding til kommende, vindere, fremmøde og sæsonens mest sociale
import React, { useState, useEffect, useContext } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { AppContext } from '../App'
import { useToast } from '../hooks/useToast'
import { APP_URL, isAttending, isUpcomingEvent, longDate, seasonOf, socialStats, todayISO } from '../lib/helpers'
import { MeSelect, useMe } from '../components/ClipList'
import { Pills, Loading, TrophyIcon, DateBox } from '../components/ui'

export default function Social() {
  const { data, error, reload } = useData()
  const current = seasonOf(todayISO())
  const [seasonKey, setSeasonKey] = useState(current.key)
  const [me, setMe] = useMe(data)
  const [params] = useSearchParams()
  const focusId = params.get('arr')
  const { showToast, ToastEl } = useToast()
  const { auth } = useContext(AppContext)
  // Kun kaptajner og admin kan slette. Databasen afviser alle andre
  const canDelete = auth?.level === 'master' || auth?.level === 'captain'

  // Kommer man fra et delt link, rulles der hen til arrangementet
  const ready = Boolean(data)
  useEffect(() => {
    if (focusId && ready) document.getElementById(`arr-${focusId}`)?.scrollIntoView({ block: 'center' })
  }, [focusId, ready])

  if (!data) return <Loading error={error} />

  const seasons = [...new Set([current.key, ...data.events.map(e => seasonOf(e.event_date).key)])].sort().reverse()
  const { events, rows } = socialStats(data, seasonKey)
  const leaders = rows.filter(r => r.attended === rows[0]?.attended)
  const name = id => data.playerById[id]?.name || 'Ukendt'
  const upcoming = data.events
    .filter(e => isUpcomingEvent(data, e))
    .sort((a, b) => a.event_date.localeCompare(b.event_date))

  const answersFor = event => data.attendance.filter(a => a.event_id === event.id && data.playerById[a.player_id])

  const answer = async (event, status) => {
    if (!me) { showToast('Vælg dit navn under "Hvem er du?" først'); return }
    const mine = answersFor(event).find(a => a.player_id === me)
    // Tryk på det samme svar igen ændrer ikke noget
    if (mine && (isAttending(mine) ? 'confirmed' : 'declined') === status) return
    const { error: saveError } = await supabase.from('padel_social_attendance')
      .upsert({ event_id: event.id, player_id: me, status }, { onConflict: 'event_id,player_id' })
    if (saveError) { showToast('Kunne ikke gemme — prøv igen'); return }
    showToast(status === 'confirmed' ? 'Du er meldt til' : 'Du er meldt fra')
    reload()
  }

  const remove = async event => {
    if (!window.confirm(`Slet "${event.title}" og dens tilmeldinger? Det kan ikke fortrydes.`)) return
    // .select() viser, om der faktisk blev slettet noget: en afvist sletning giver ingen fejl
    const { data: gone, error: saveError } = await supabase.from('padel_social_events').delete().eq('id', event.id).select()
    if (saveError || !gone?.length) { showToast('Kunne ikke slette — log ind igen og prøv'); return }
    showToast('Arrangementet er slettet')
    reload()
  }

  // Færdigt opslag til fx Facebook-gruppen
  const share = event => {
    const yes = answersFor(event).filter(isAttending).map(a => name(a.player_id))
    const date = new Date(`${event.event_date}T12:00:00`).toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'long' })
    const text = [
      `🎉 ${event.title}`,
      [date.charAt(0).toUpperCase() + date.slice(1), event.location].filter(Boolean).join(' · '),
      '',
      `✅ Tilmeldt (${yes.length}): ${yes.join(', ') || 'ingen endnu'}`,
      '',
      'Meld til eller fra her:',
      `${APP_URL}#/socialt?arr=${event.id}`,
    ].join('\n')
    // Kopiér altid: Facebook tager ikke altid teksten med fra del-menuen
    navigator.clipboard.writeText(text).catch(() => {})
    if (navigator.share) navigator.share({ text }).catch(() => {})
    showToast('Opslaget er kopieret — sæt det ind i gruppen')
  }

  return (
    <div className="narrow">
      <h1 className="title h" style={{ marginBottom: 16 }}>Socialt</h1>

      <h2 className="section-title h gold" style={{ marginTop: 0 }}>Kommende</h2>
      {upcoming.length === 0 ? (
        <p className="muted">Ingen kommende arrangementer. De oprettes under Mere → Admin → Socialt.</p>
      ) : (
        <>
          <MeSelect data={data} me={me} onChange={setMe} />
          <div className="fixtures">
            {upcoming.map(event => {
              const answers = answersFor(event)
              const yes = answers.filter(isAttending).map(a => name(a.player_id))
              const no = answers.filter(a => !isAttending(a)).map(a => name(a.player_id))
              const mine = answers.find(a => a.player_id === me)
              const going = Boolean(mine) && isAttending(mine)
              const absent = Boolean(mine) && !isAttending(mine)
              return (
                <div key={event.id} id={`arr-${event.id}`} className={`card signup${String(event.id) === focusId ? ' focused' : ''}`}>
                  <div className="signup-top">
                    <DateBox iso={event.event_date} />
                    <div className="fixture-body">
                      <div className="opponent">{event.title}</div>
                      <div className="meta">{[longDate(event.event_date), event.location].filter(Boolean).join(' · ')}</div>
                    </div>
                  </div>
                  <div className="rsvp">
                    <button type="button" className={going ? 'yes' : ''} aria-pressed={going}
                      onClick={() => answer(event, 'confirmed')}>✓ Jeg kommer</button>
                    <button type="button" className={absent ? 'no' : ''} aria-pressed={absent}
                      onClick={() => answer(event, 'declined')}>✕ Jeg kan ikke</button>
                  </div>
                  <div className="who-list">
                    <div><b>Tilmeldt ({yes.length}):</b> {yes.join(', ') || 'ingen endnu'}</div>
                    {no.length > 0 && <div><b>Kan ikke ({no.length}):</b> {no.join(', ')}</div>}
                  </div>
                  <div className="match-actions">
                    <button type="button" className="btn-line" onClick={() => share(event)}>📣 Del til Facebook</button>
                    {canDelete && <button type="button" className="btn-line" onClick={() => remove(event)}>🗑 Slet</button>}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {seasons.length > 1 && (
        <div style={{ marginTop: 28 }}>
          <Pills label="Vælg sæson" value={seasonKey} onChange={setSeasonKey}
            options={seasons.map(k => ({ value: k, label: `Sæson ${seasonOf(`${k}-09-01`).label}` }))} />
        </div>
      )}

      {events.length === 0 ? (
        <p className="muted" style={{ marginTop: 28 }}>Ingen afholdte arrangementer i denne sæson endnu.</p>
      ) : (
        <>
          {leaders.length > 0 && (
            <Link to={leaders.length === 1 ? `/spiller/${leaders[0].player_id}` : '/socialt'} className="gold-banner" style={{ marginTop: 28 }}>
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
              const attending = data.attendance.filter(a => a.event_id === event.id && isAttending(a))
              const podium = attending.filter(a => a.placing).sort((a, b) => a.placing - b.placing)
              return (
                <div key={event.id} className="card event">
                  <h3 className="h">{event.title}</h3>
                  <div className="muted small" style={{ marginBottom: 12 }}>{longDate(event.event_date)} · {attending.length} spillere med</div>
                  {podium.length === 0 && <div className="muted small">Ingen placeringer registreret</div>}
                  {podium.map(a => (
                    <div key={a.id} className={a.placing === 1 ? 'winner' : 'runner-up'}>{a.placing}. {name(a.player_id)}</div>
                  ))}
                  {canDelete && <button type="button" className="btn-line" style={{ marginTop: 10 }} onClick={() => remove(event)}>🗑 Slet</button>}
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
      {ToastEl}
    </div>
  )
}
