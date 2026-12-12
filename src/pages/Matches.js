import React, { useState, useEffect, useContext } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { downloadICS, formatDate, todayISO, APP_URL } from '../lib/helpers'
import { getAuthLevel } from '../lib/auth'
import { useToast } from '../hooks/useToast'
import { AppContext } from '../App'
import { MeSelect, useMe } from '../components/ClipList'

const EMPTY_FORM = {
  title: '', match_date: '', location: '', match_type: 'training', opponent: '', club_id: '',
  set1_us: '', set1_them: '', set2_us: '', set2_them: '', set3_us: '', set3_them: '',
}
const MIN_PLAYERS = 6

function SetInput({ label, us, them, onUs, onThem }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
      <span style={{ fontSize: 12, color: 'var(--color-text-secondary)', width: 44 }}>{label}</span>
      <input type="number" inputMode="numeric" min="0" max="7" value={us} onChange={e => onUs(e.target.value)} placeholder="Os"
        aria-label={`${label} — vores partier`}
        style={{ width: 52, padding: '7px 8px', borderRadius: 7, border: '1px solid rgba(212,175,55,.3)', fontSize: 16, textAlign: 'center' }} />
      <span style={{ color: 'var(--color-text-tertiary)', fontWeight: 700 }} aria-hidden="true">–</span>
      <input type="number" inputMode="numeric" min="0" max="7" value={them} onChange={e => onThem(e.target.value)} placeholder="Dem"
        aria-label={`${label} — modstanders partier`}
        style={{ width: 52, padding: '7px 8px', borderRadius: 7, border: '1px solid rgba(212,175,55,.3)', fontSize: 16, textAlign: 'center' }} />
    </div>
  )
}

function computePreview(form) {
  const sets = [
    [Number(form.set1_us), Number(form.set1_them)],
    [Number(form.set2_us), Number(form.set2_them)],
    [Number(form.set3_us), Number(form.set3_them)],
  ].filter(([u, t]) => form.set1_us !== '' && !isNaN(u) && !isNaN(t) && (u > 0 || t > 0))
  if (sets.length < 2) return null
  let setsUs = 0, setsThem = 0
  sets.forEach(([u, t]) => { if (u > t) setsUs++; else setsThem++ })
  const won = setsUs > setsThem
  const multiplier = form.match_type === 'official' ? 2 : 1
  let base = won ? 3 : 0, bonus = 0
  if (won) {
    if (setsThem === 0) bonus += 1
    const setsToZero = sets.filter(([u, t]) => u > t && t === 0).length
    if (setsToZero === 1) bonus += 1
    else if (setsToZero >= 2) bonus += 3
  } else { if (setsUs === 1) bonus += 1 }
  return { won, setsUs, setsThem, total: (base + bonus) * multiplier, scoreStr: sets.map(([u, t]) => `${u}-${t}`).join(' / '), multiplier }
}

export default function Matches() {
  const [matches, setMatches] = useState([])
  const [players, setPlayers] = useState([])
  const [lineups, setLineups] = useState({}) // { match_id: [{player_id, status}] }
  const [clubPlayers, setClubPlayers] = useState([])
  const { clubs, auth, login } = useContext(AppContext)
  const canCreateOfficial = auth?.level === 'master' || auth?.level === 'captain'
  const [pin, setPin] = useState('')
  const [params] = useSearchParams()
  const focusId = params.get('kamp')
  const playerById = Object.fromEntries(players.map(p => [p.id, p]))
  const [me, setMe] = useMe({ playerById })
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [modalMode, setModalMode] = useState('add')
  const [selectedMatch, setSelectedMatch] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [winPair, setWinPair] = useState([null, null])
  const [losePair, setLosePair] = useState([null, null])
  const { showToast, ToastEl } = useToast()

  useEffect(() => { load() }, [])

  // Kommer man fra et delt link, rulles der hen til kampen
  useEffect(() => {
    if (focusId && !loading) document.getElementById(`kamp-${focusId}`)?.scrollIntoView({ block: 'center' })
  }, [focusId, loading])

  async function load() {
    const [{ data: m }, { data: p }, { data: lu }, { data: cp }] = await Promise.all([
      supabase.from('matches').select('*').order('match_date', { ascending: false }),
      supabase.from('players').select('*').order('name'),
      supabase.from('match_lineup').select('*'),
      supabase.from('club_players').select('*'),
    ])
    setMatches(m || [])
    setPlayers(p || [])
    setClubPlayers(cp || [])
    // Gruppér lineups per kamp
    const grouped = {}
    ;(lu || []).forEach(l => {
      if (!grouped[l.match_id]) grouped[l.match_id] = []
      grouped[l.match_id].push(l)
    })
    setLineups(grouped)
    setLoading(false)
  }

  function setF(key, val) { setForm(f => ({ ...f, [key]: val })) }

  async function addMatch() {
    if (!form.title || !form.match_date) { showToast('Udfyld titel og dato'); return }
    const official = form.match_type === 'official'
    // En kaptajn opretter kun holdkampe for sit eget hold
    const clubId = official && auth?.level === 'captain' ? auth.club.id : form.club_id
    if (official && !canCreateOfficial) { showToast('Kun kaptajner og admin kan oprette holdkampe'); return }
    if (official && !clubId) { showToast('Vælg et hold'); return }
    const { data: newMatch, error } = await supabase.from('matches').insert({
      title: form.title, match_date: form.match_date, location: form.location,
      match_type: form.match_type, opponent: form.opponent, voting_open: false,
      club_id: clubId || null,
    }).select().single()
    if (error) { showToast('Fejl — prøv igen'); return }
    // Holdkampe: holdets spillere står som "mangler svar". Ranglistekampe: man melder sig selv til
    const squad = official
      ? players.filter(p => clubPlayers.some(cp => String(cp.club_id) === String(clubId) && cp.player_id === p.id))
      : []
    if (squad.length) {
      await supabase.from('match_lineup').insert(
        squad.map(p => ({ match_id: newMatch.id, player_id: p.id, status: 'pending' }))
      )
    }
    showToast('Kamp tilføjet!')
    setShowModal(false); setForm(EMPTY_FORM); load()
  }

  async function saveResult() {
    if (!selectedMatch) return
    const preview = computePreview(form)
    if (!preview) { showToast('Udfyld mindst 2 sæt'); return }
    if (winPair.some(x => !x) || losePair.some(x => !x)) { showToast('Vælg alle 4 spillere'); return }
    await supabase.from('matches').update({
      set1_us: form.set1_us || null, set1_them: form.set1_them || null,
      set2_us: form.set2_us || null, set2_them: form.set2_them || null,
      set3_us: form.set3_us || null, set3_them: form.set3_them || null,
      score_us: String(preview.setsUs), score_them: String(preview.setsThem),
    }).eq('id', selectedMatch.id)
    const matchPlayers = [
      { match_id: selectedMatch.id, player_id: winPair[0], partner_id: winPair[1], won: true },
      { match_id: selectedMatch.id, player_id: winPair[1], partner_id: winPair[0], won: true },
      { match_id: selectedMatch.id, player_id: losePair[0], partner_id: losePair[1], won: false },
      { match_id: selectedMatch.id, player_id: losePair[1], partner_id: losePair[0], won: false },
    ]
    await supabase.from('match_players').delete().eq('match_id', selectedMatch.id)
    await supabase.from('match_players').insert(matchPlayers)
    await supabase.rpc('calculate_match_points', { p_match_id: selectedMatch.id })
    showToast('Resultat gemt og point beregnet!')
    setShowModal(false); setSelectedMatch(null)
    setForm(EMPTY_FORM); setWinPair([null, null]); setLosePair([null, null]); load()
  }

  async function toggleVoting(match) {
    await supabase.from('matches').update({ voting_open: !match.voting_open }).eq('id', match.id)
    showToast(match.voting_open ? 'Afstemning lukket' : 'Afstemning åbnet!')
    load()
  }

  const unlock = () => {
    const { level } = getAuthLevel(pin, clubs)
    if (level !== 'master' && level !== 'captain') { showToast('Forkert kode'); return }
    login(pin)
    setPin('')
  }

  const answer = async (m, status) => {
    if (!me) { showToast('Vælg dit navn under "Hvem er du?" først'); return }
    const mine = (lineups[m.id] || []).find(l => l.player_id === me)
    const next = mine?.status === status ? 'pending' : status
    const { error } = await supabase.from('match_lineup')
      .upsert({ match_id: m.id, player_id: me, status: next }, { onConflict: 'match_id,player_id' })
    if (error) { showToast('Kunne ikke gemme — prøv igen'); return }
    showToast(next === 'confirmed' ? 'Du er meldt til' : next === 'declined' ? 'Du er meldt fra' : 'Dit svar er fjernet')
    load()
  }

  const namesWith = (m, status) => (lineups[m.id] || [])
    .filter(l => l.status === status).map(l => playerById[l.player_id]?.name).filter(Boolean)

  // Færdigt opslag til fx Facebook-gruppen
  const shareMatch = (m) => {
    const official = m.match_type === 'official'
    const club = clubs.find(c => c.id === m.club_id)
    const date = new Date(`${m.match_date}T12:00:00`).toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'long' })
    const yes = namesWith(m, 'confirmed')
    const no = namesWith(m, 'declined')
    const missing = namesWith(m, 'pending')
    const lines = [
      official
        ? `🎾 Holdkamp: ${club?.name || 'Padelpagten'}${m.opponent ? ` mod ${m.opponent}` : ''}`
        : `🎾 Intern ranglistekamp: ${m.title}`,
      [date.charAt(0).toUpperCase() + date.slice(1), m.location].filter(Boolean).join(' · '),
      '',
      `✅ ${official ? 'Kan spille' : 'Tilmeldt'} (${yes.length}): ${yes.join(', ') || 'ingen endnu'}`,
    ]
    if (no.length) lines.push(`❌ Kan ikke: ${no.join(', ')}`)
    if (official && missing.length) lines.push(`❓ Mangler svar: ${missing.join(', ')}`)
    lines.push('', 'Meld til eller fra her:',
      official && m.club_id ? `${APP_URL}#/hold?hold=${m.club_id}` : `${APP_URL}#/kampe?kamp=${m.id}`)
    const text = lines.join('\n')
    // Kopiér altid: Facebook tager ikke altid teksten med fra del-menuen
    navigator.clipboard.writeText(text).catch(() => {})
    if (navigator.share) navigator.share({ text }).catch(() => {})
    showToast('Opslaget er kopieret — sæt det ind i gruppen')
  }

  const copyRankingMessage = () => {
    const lines = ['Ranglisten er opdateret!', '', 'Se den nye rangliste i appen:', `${APP_URL}#/rangliste`]
    navigator.clipboard.writeText(lines.join('\n'))
    showToast('Besked kopieret!')
  }

  const preview = modalMode === 'result' ? computePreview(form) : null
  const today = todayISO()
  const isUpcoming = m => !m.score_us && m.match_date >= today
  const upcoming = matches.filter(isUpcoming).sort((a, b) => a.match_date.localeCompare(b.match_date))
  const earlier = matches.filter(m => !isUpcoming(m))
  const locked = form.match_type === 'official' && !canCreateOfficial

  const PlayerSelect = ({ value, onChange, exclude = [], label }) => (
    <select value={value || ''} onChange={e => onChange(e.target.value || null)}
      aria-label={label || 'Vælg spiller'}
      style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(212,175,55,.3)', fontSize: 16 }}>
      <option value="">Vælg spiller</option>
      {players.filter(p => !exclude.includes(p.id)).map(p => (
        <option key={p.id} value={p.id}>{p.name}</option>
      ))}
    </select>
  )

  const MatchCard = ({ m }) => {
    const { day, mon } = formatDate(m.match_date)
    const hasResult = m.score_us
    const lu = lineups[m.id] || []
    const confirmed = lu.filter(l => l.status === 'confirmed').map(l => players.find(p => p.id === l.player_id)).filter(Boolean)
    const declined = lu.filter(l => l.status === 'declined').map(l => players.find(p => p.id === l.player_id)).filter(Boolean)
    const pending = lu.filter(l => l.status === 'pending').map(l => players.find(p => p.id === l.player_id)).filter(Boolean)
    const sets = [m.set1_us != null ? `${m.set1_us}-${m.set1_them}` : null, m.set2_us != null ? `${m.set2_us}-${m.set2_them}` : null, m.set3_us != null ? `${m.set3_us}-${m.set3_them}` : null].filter(Boolean)
    const enoughPlayers = confirmed.length >= MIN_PLAYERS

    const signup = m.match_type !== 'official' && isUpcoming(m)
    const mine = lu.find(l => l.player_id === me)?.status
    const focused = String(m.id) === focusId

    return (
      <div id={`kamp-${m.id}`} style={{ background: 'var(--color-background-primary)', border: focused ? '2px solid #d4af37' : `0.5px solid ${enoughPlayers ? 'rgba(212,175,55,.6)' : 'var(--color-border-tertiary)'}`, borderRadius: 12, marginBottom: 10, overflow: 'hidden' }}>
        {/* Top row */}
        <div style={{ padding: '14px 14px 10px', display: 'flex', gap: 12, alignItems: 'center' }}>
          <div style={{ background: '#2a2415', borderRadius: 8, padding: '8px 10px', textAlign: 'center', minWidth: 44, flexShrink: 0 }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#fff', lineHeight: 1 }}>{day}</div>
            <div style={{ fontSize: 9, color: '#b5ad95', fontWeight: 600, letterSpacing: '.5px' }}>{mon}</div>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 500, marginBottom: 2 }}>
              {m.title}
              {hasResult && <span style={{ color: '#d4af37', fontSize: 12, marginLeft: 6 }}>{m.score_us}–{m.score_them}</span>}
              <span className={`match-type-pill ${m.match_type === 'official' ? 'pill-official' : 'pill-training'}`}>{m.match_type === 'official' ? 'Holdkamp' : 'Rangliste'}</span>
            </div>
            {sets.length > 0 && <div style={{ fontSize: 11, color: '#d4af37', fontWeight: 500, marginBottom: 2 }}>{sets.join(' / ')}</div>}
            <div style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>
              {m.location && `${m.location} · `}{m.opponent && `mod ${m.opponent} · `}
              {new Date(m.match_date).toLocaleDateString('da-DK', { weekday: 'short', day: 'numeric', month: 'short' })}
            </div>
          </div>
          {!hasResult && (
            <button className="match-cal-btn" onClick={() => { downloadICS(m); showToast('Tilføjet til kalender!') }} aria-label="Tilføj til kalender">📅</button>
          )}
        </div>

        {/* Spiller-status badges — kun officielle kampe */}
        {m.match_type === 'official' && <div style={{ padding: '0 14px 10px', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ fontSize: 11, color: '#d4af37', fontWeight: 600 }}>✓ {confirmed.length}</div>
          {confirmed.map(p => (
            <div key={p.id} title={p.name} style={{ width: 28, height: 28, borderRadius: '50%', background: p.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, color: '#fff', border: '2px solid rgba(212,175,55,.6)' }}>{p.initials}</div>
          ))}
          {declined.length > 0 && <>
            <div style={{ width: 1, height: 20, background: 'var(--color-border-tertiary)' }} />
            <div style={{ fontSize: 11, color: '#e24b4a', fontWeight: 600 }}>✗ {declined.length}</div>
            {declined.map(p => (
              <div key={p.id} title={p.name} style={{ width: 28, height: 28, borderRadius: '50%', background: p.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, color: '#fff', opacity: 0.5, border: '2px solid rgba(226,75,74,.55)' }}>{p.initials}</div>
            ))}
          </>}
          {pending.length > 0 && <>
            <div style={{ width: 1, height: 20, background: 'var(--color-border-tertiary)' }} />
            <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)', fontWeight: 600 }}>? {pending.length}</div>
          </>}
        </div>}

        {/* Tilmelding til ranglistekampe */}
        {signup && <div style={{ padding: '0 14px 12px' }}>
          <div className="rsvp" style={{ marginTop: 0 }}>
            <button type="button" className={mine === 'confirmed' ? 'yes' : ''} aria-pressed={mine === 'confirmed'}
              onClick={() => answer(m, 'confirmed')}>✓ Jeg kommer</button>
            <button type="button" className={mine === 'declined' ? 'no' : ''} aria-pressed={mine === 'declined'}
              onClick={() => answer(m, 'declined')}>✕ Jeg kan ikke</button>
          </div>
          <div className="who-list">
            <div><b>Tilmeldt ({confirmed.length}):</b> {confirmed.map(p => p.name).join(', ') || 'ingen endnu'}</div>
            {declined.length > 0 && <div><b>Kan ikke ({declined.length}):</b> {declined.map(p => p.name).join(', ')}</div>}
          </div>
        </div>}

        {/* Action buttons */}
        <div style={{ padding: '0 14px 12px', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {m.match_type === 'official' && (
            <Link to={`/udtagelse?kamp=${m.id}`}
              style={{ fontSize: 11, padding: '4px 10px', borderRadius: 6, border: '0.5px solid var(--color-border-secondary)', color: 'var(--color-text-secondary)', textDecoration: 'none' }}>
              Holdudtagelse
            </Link>
          )}
          <button onClick={() => { setSelectedMatch(m); setModalMode('result'); setForm({ ...EMPTY_FORM, match_type: m.match_type, set1_us: m.set1_us??'', set1_them: m.set1_them??'', set2_us: m.set2_us??'', set2_them: m.set2_them??'', set3_us: m.set3_us??'', set3_them: m.set3_them??'' }); setShowModal(true) }}
            style={{ fontSize: 11, padding: '4px 10px', borderRadius: 6, border: '0.5px solid var(--color-border-secondary)', background: hasResult ? 'rgba(212,175,55,.16)' : 'none', color: hasResult ? '#d4af37' : 'var(--color-text-secondary)', cursor: 'pointer' }}>
            {hasResult ? '✓ Resultat' : '+ Resultat'}
          </button>
          <button onClick={() => shareMatch(m)}
            style={{ fontSize: 11, padding: '4px 10px', borderRadius: 6, border: '0.5px solid var(--color-border-secondary)', background: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
            📣 Del til Facebook
          </button>
        </div>

      </div>
    )
  }

  return (
    <>
      <div className="page-header">
        <span className="page-title">Kampprogram</span>
        <button className="btn-primary" style={{ width: 'auto', padding: '7px 14px', fontSize: 13 }}
          onClick={() => { setModalMode('add'); setForm(EMPTY_FORM); setShowModal(true) }}>
          + Tilføj kamp
        </button>
      </div>

      <MeSelect data={{ players }} me={me} onChange={setMe} />

      {upcoming.length > 0 && <h2 className="section-title h" style={{ marginTop: 8 }}>Kommende</h2>}
      {upcoming.map(m => <MatchCard key={m.id} m={m} />)}
      {earlier.length > 0 && <h2 className="section-title h">Tidligere</h2>}
      {earlier.map(m => <MatchCard key={m.id} m={m} />)}
      {matches.length === 0 && <div className="empty"><div className="empty-icon">📅</div><div className="empty-text">Tilføj den første kamp!</div></div>}

      {showModal && (
        <div className="modal-backdrop" onClick={e => e.target === e.currentTarget && setShowModal(false)}>
          <div className="modal" style={{ paddingBottom: 32 }}>
            {modalMode === 'add' && <>
              <div className="modal-title">Tilføj kamp<button className="modal-close" onClick={() => setShowModal(false)} aria-label="Luk">✕</button></div>
              <div className="field"><label htmlFor="match-type">Type</label>
                <select id="match-type" value={form.match_type} onChange={e => setF('match_type', e.target.value)}>
                  <option value="training">Intern ranglistekamp</option>
                  <option value="official">Holdkamp (kaptajn/admin)</option>
                </select>
              </div>
              {locked ? <>
                <div className="field"><label htmlFor="match-pin">Kaptajn- eller admin-kode</label>
                  <input id="match-pin" type="password" inputMode="numeric" autoComplete="off" value={pin}
                    onChange={e => setPin(e.target.value)} onKeyDown={e => e.key === 'Enter' && unlock()} />
                </div>
                <button className="btn-primary" onClick={unlock}>Lås op</button>
              </> : <>
                <div className="field"><label htmlFor="match-title">Titel</label><input id="match-title" value={form.title} onChange={e => setF('title', e.target.value)} placeholder="fx Tirsdagspadel" /></div>
                <div className="field"><label htmlFor="match-date">Dato</label><input id="match-date" type="date" value={form.match_date} onChange={e => setF('match_date', e.target.value)} /></div>
                <div className="field"><label htmlFor="match-location">Sted og tidspunkt</label><input id="match-location" value={form.location} onChange={e => setF('location', e.target.value)} placeholder="fx Padel Yard kl. 18.00" /></div>
                {form.match_type === 'official' && <>
                  <div className="field"><label htmlFor="match-club">Hold</label>
                    {auth?.level === 'captain'
                      ? <input id="match-club" value={auth.club?.name || ''} readOnly />
                      : <select id="match-club" value={form.club_id} onChange={e => setF('club_id', e.target.value)}>
                          <option value="">Vælg hold</option>
                          {clubs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>}
                  </div>
                  <div className="field"><label htmlFor="match-opponent">Modstander</label><input id="match-opponent" value={form.opponent} onChange={e => setF('opponent', e.target.value)} placeholder="fx Kerteminde Padel" /></div>
                </>}
                <button className="btn-primary" onClick={addMatch}>Gem kamp</button>
              </>}
            </>}

            {modalMode === 'result' && <>
              <div className="modal-title">Registrer resultat<button className="modal-close" onClick={() => setShowModal(false)} aria-label="Luk">✕</button></div>
              <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 14 }}>{selectedMatch?.title}</div>
              <div style={{ background: '#201c12', borderRadius: 10, padding: '12px 14px', marginBottom: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#b5ad95', letterSpacing: '.5px', textTransform: 'uppercase', marginBottom: 10 }}>Sætscore</div>
                <div style={{ display: 'flex', gap: 32, marginBottom: 6 }}>
                  <span style={{ fontSize: 11, color: '#b5ad95', width: 44 }}></span>
                  <span style={{ fontSize: 11, color: '#b5ad95', width: 52, textAlign: 'center' }}>Os</span>
                  <span style={{ fontSize: 11, color: '#b5ad95', width: 52, textAlign: 'center' }}>Dem</span>
                </div>
                <SetInput label="Sæt 1" us={form.set1_us} them={form.set1_them} onUs={v => setF('set1_us', v)} onThem={v => setF('set1_them', v)} />
                <SetInput label="Sæt 2" us={form.set2_us} them={form.set2_them} onUs={v => setF('set2_us', v)} onThem={v => setF('set2_them', v)} />
                <SetInput label="Sæt 3 (valgfrit)" us={form.set3_us} them={form.set3_them} onUs={v => setF('set3_us', v)} onThem={v => setF('set3_them', v)} />
              </div>
              {preview && (
                <div style={{ background: preview.won ? 'rgba(212,175,55,.16)' : 'rgba(226,75,74,.18)', border: `1px solid ${preview.won ? 'rgba(212,175,55,.6)' : 'rgba(226,75,74,.55)'}`, borderRadius: 10, padding: '10px 14px', marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: preview.won ? '#d4af37' : '#ff9a99' }}>{preview.won ? `Sejr ${preview.setsUs}-${preview.setsThem}` : `Tab ${preview.setsUs}-${preview.setsThem}`}</div>
                    <div style={{ fontSize: 11, color: '#b5ad95', marginTop: 2 }}>{preview.scoreStr} · {form.match_type === 'official' ? 'Officiel ×2' : 'Træning ×1'}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 24, fontWeight: 700, color: preview.won ? '#d4af37' : '#ff9a99' }}>+{preview.total}</div>
                    <div style={{ fontSize: 10, color: '#b5ad95' }}>point per spiller</div>
                  </div>
                </div>
              )}
              <div style={{ background: 'rgba(212,175,55,.16)', borderRadius: 10, padding: '12px 14px', marginBottom: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#d4af37', letterSpacing: '.5px', textTransform: 'uppercase', marginBottom: 10 }}>Vinderpar</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <PlayerSelect label="Vinderpar spiller 1" value={winPair[0]} onChange={v => setWinPair([v, winPair[1]])} exclude={[winPair[1], losePair[0], losePair[1]].filter(Boolean)} />
                  <PlayerSelect label="Vinderpar spiller 2" value={winPair[1]} onChange={v => setWinPair([winPair[0], v])} exclude={[winPair[0], losePair[0], losePair[1]].filter(Boolean)} />
                </div>
              </div>
              <div style={{ background: 'rgba(226,75,74,.18)', borderRadius: 10, padding: '12px 14px', marginBottom: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#ff9a99', letterSpacing: '.5px', textTransform: 'uppercase', marginBottom: 10 }}>Taberpar</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <PlayerSelect label="Taberpar spiller 1" value={losePair[0]} onChange={v => setLosePair([v, losePair[1]])} exclude={[winPair[0], winPair[1], losePair[1]].filter(Boolean)} />
                  <PlayerSelect label="Taberpar spiller 2" value={losePair[1]} onChange={v => setLosePair([losePair[0], v])} exclude={[winPair[0], winPair[1], losePair[0]].filter(Boolean)} />
                </div>
              </div>
              <button className="btn-primary" onClick={saveResult}>Gem resultat og beregn point</button>
            </>}
          </div>
        </div>
      )}
      {ToastEl}
    </>
  )
}
