// Admin: sociale arrangementer og trofæer
import React, { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { isAttending, isUpcomingEvent, longDate, todayISO } from '../lib/helpers'

const MISSING = 'Kunne ikke hente data. Er supabase-redesign.sql kørt i Supabase?'
const box = { padding: 16, marginBottom: 12 }

export function SocialAdmin({ players, showToast }) {
  const [events, setEvents] = useState([])
  const [attendance, setAttendance] = useState([])
  const [openId, setOpenId] = useState(null)
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(todayISO())
  const [location, setLocation] = useState('')
  const [error, setError] = useState(false)

  async function load() {
    const [e, a] = await Promise.all([
      supabase.from('padel_social_events').select('*').order('event_date', { ascending: false }),
      supabase.from('padel_social_attendance').select('*'),
    ])
    setError(Boolean(e.error || a.error))
    setEvents(e.data || [])
    setAttendance(a.data || [])
  }
  useEffect(() => { load() }, [])

  const check = ({ error: saveError }) => {
    if (saveError) showToast('Kunne ikke gemme — prøv igen')
    load()
  }

  const create = async () => {
    if (!title.trim() || !date) { showToast('Udfyld navn og dato'); return }
    const res = await supabase.from('padel_social_events')
      .insert({ title: title.trim(), event_date: date, ...(location.trim() && { location: location.trim() }) }).select().single()
    if (res.data) {
      // Et kommende arrangement fyldes op af tilmeldinger; et afholdt åbnes, så fremmødet kan tastes
      setOpenId(date < todayISO() ? res.data.id : null)
      setTitle(''); setLocation('')
      showToast(date < todayISO() ? 'Oprettet — vælg hvem der var med' : 'Oprettet — nu kan man melde sig til under Socialt')
    }
    check(res)
  }

  const toggle = async (eventId, playerId, row) => {
    const table = () => supabase.from('padel_social_attendance')
    if (row && isAttending(row)) check(await table().delete().eq('id', row.id))
    else if (row) check(await table().update({ status: 'confirmed' }).eq('id', row.id))
    else check(await table().insert({ event_id: eventId, player_id: playerId }))
  }

  const place = async (row, value) => {
    check(await supabase.from('padel_social_attendance').update({ placing: value ? Number(value) : null }).eq('id', row.id))
  }

  const remove = async (event) => {
    if (!window.confirm(`Slet "${event.title}" og dens fremmøde? Det kan ikke fortrydes.`)) return
    check(await supabase.from('padel_social_events').delete().eq('id', event.id))
  }

  if (error) return <p className="muted">{MISSING}</p>

  return (
    <>
      <div className="card" style={box}>
        <div className="field"><label htmlFor="event-title">Nyt arrangement</label>
          <input id="event-title" value={title} onChange={e => setTitle(e.target.value)} placeholder="fx Julefrokost-americano" />
        </div>
        <div className="field"><label htmlFor="event-date">Dato</label>
          <input id="event-date" type="date" value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <div className="field"><label htmlFor="event-location">Sted og tidspunkt (valgfrit)</label>
          <input id="event-location" value={location} onChange={e => setLocation(e.target.value)} placeholder="fx Klubhuset kl. 18.00" />
        </div>
        <button type="button" className="btn-primary" onClick={create}>Opret</button>
      </div>

      {events.map(event => {
        const rows = attendance.filter(a => a.event_id === event.id)
        const count = rows.filter(isAttending).length
        const upcoming = isUpcomingEvent({ attendance }, event)
        // Placeringer kan sættes fra selve dagen
        const canPlace = event.event_date <= todayISO()
        const open = openId === event.id
        return (
          <div key={event.id} className="card" style={box}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <strong>{event.title}</strong>
                <div className="muted small">{longDate(event.event_date)} · {count} {upcoming ? 'tilmeldt' : 'med'}</div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button type="button" className="btn-line" aria-expanded={open} onClick={() => setOpenId(open ? null : event.id)}>
                  {open ? 'Luk' : upcoming ? 'Tilmeldte' : 'Fremmøde'}
                </button>
                <button type="button" className="btn-line" aria-label={`Slet ${event.title}`} onClick={() => remove(event)}>🗑 Slet</button>
              </div>
            </div>
            {open && (
              <div style={{ marginTop: 10 }}>
                <p className="muted small" style={{ marginBottom: 6 }}>
                  {canPlace
                    ? 'Ret fluebenene til dem, der var med, og vælg eventuelt placering.'
                    : 'Spillerne melder selv til under Socialt. Du kan også sætte eller fjerne flueben her.'}
                </p>
                {players.map(p => {
                  const row = rows.find(a => a.player_id === p.id)
                  const attending = Boolean(row) && isAttending(row)
                  return (
                    <div key={p.id} className="row" style={{ padding: '8px 0', flexWrap: 'nowrap' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minHeight: 36 }}>
                        <input type="checkbox" checked={attending} onChange={() => toggle(event.id, p.id, row)}
                          style={{ width: 22, height: 22, accentColor: '#d4af37' }} />
                        {p.name}
                      </label>
                      {attending && canPlace && (
                        <select aria-label={`Placering for ${p.name}`} value={row.placing || ''} onChange={e => place(row, e.target.value)}
                          style={{ padding: '6px 8px', fontSize: 16 }}>
                          <option value="">Deltog</option>
                          <option value="1">Nr. 1</option>
                          <option value="2">Nr. 2</option>
                          <option value="3">Nr. 3</option>
                        </select>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </>
  )
}

export function TrophyAdmin({ players, showToast }) {
  const [trophies, setTrophies] = useState([])
  const [playerId, setPlayerId] = useState('')
  const [title, setTitle] = useState('Sæsonens spiller')
  const [subtitle, setSubtitle] = useState('')
  const [error, setError] = useState(false)

  async function load() {
    const res = await supabase.from('padel_trophies').select('*').order('awarded_on', { ascending: false })
    setError(Boolean(res.error))
    setTrophies(res.data || [])
  }
  useEffect(() => { load() }, [])

  const give = async () => {
    if (!playerId || !title.trim()) { showToast('Vælg spiller og skriv et navn på trofæet'); return }
    const { error: saveError } = await supabase.from('padel_trophies')
      .insert({ player_id: playerId, title: title.trim(), subtitle: subtitle.trim() || null })
    showToast(saveError ? 'Kunne ikke gemme — prøv igen' : 'Trofæet er uddelt!')
    load()
  }

  const remove = async (trophy) => {
    if (!window.confirm(`Fjern trofæet "${trophy.title}"?`)) return
    await supabase.from('padel_trophies').delete().eq('id', trophy.id)
    load()
  }

  if (error) return <p className="muted">{MISSING}</p>

  return (
    <>
      <p className="muted small" style={{ marginBottom: 12 }}>
        Kvartalsmester, mest sociale spiller og vindere af arrangementer kommer automatisk. Her uddeler I resten.
      </p>
      <div className="card" style={box}>
        <div className="field"><label htmlFor="trophy-player">Spiller</label>
          <select id="trophy-player" value={playerId} onChange={e => setPlayerId(e.target.value)}>
            <option value="">Vælg spiller</option>
            {players.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="trophy-title">Trofæ</label>
          <input id="trophy-title" value={title} onChange={e => setTitle(e.target.value)} />
        </div>
        <div className="field"><label htmlFor="trophy-sub">Undertekst (valgfri)</label>
          <input id="trophy-sub" value={subtitle} onChange={e => setSubtitle(e.target.value)} placeholder="fx Sæson 2025/26" />
        </div>
        <button type="button" className="btn-primary" onClick={give}>Uddel trofæ</button>
      </div>
      {trophies.length > 0 && (
        <div className="card rows">
          {trophies.map(t => (
            <div key={t.id} className="row">
              <span>{players.find(p => String(p.id) === String(t.player_id))?.name} · <b>{t.title}</b> {t.subtitle}</span>
              <button type="button" className="btn-line" onClick={() => remove(t)}>Fjern</button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
