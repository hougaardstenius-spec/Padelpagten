// Kampe: åbne kampe med tilmelding, arkiv over spillede kampe og registrering af resultater
import React, { useState, useEffect, useContext, useCallback } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { createFromFixture, linkLeagueTeams, openFixtures } from '../lib/league'
import {
  downloadICS, todayISO, weekStart, setScores, suggestPairs, ratingProfile, sideCode, SIDE_NAMES, APP_URL,
} from '../lib/helpers'
import { LoginForm } from '../components/Login'
import { useToast } from '../hooks/useToast'
import { AppContext } from '../App'
import { MeSelect, useMe } from '../components/ClipList'
import { Pills, Loading, DateBox } from '../components/ui'

const EMPTY_FORM = {
  title: '', match_date: '', location: '', match_type: 'training', opponent: '', club_id: '',
  set1_us: '', set1_them: '', set2_us: '', set2_them: '', set3_us: '', set3_them: '', created_by: '',
}
const NO_FILTERS = { type: 'alle', team: '', player: '' }
const TYPES = [
  { value: 'alle', label: 'Alle' },
  { value: 'training', label: 'Ranglistekampe' },
  { value: 'official', label: 'Holdkampe' },
]

const monthName = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('da-DK', { month: 'long', year: 'numeric' })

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

function PlayerSelect({ players, value, onChange, exclude, label }) {
  return (
    <select value={value || ''} onChange={e => onChange(e.target.value || null)} aria-label={label}
      style={{ flex: 1, minWidth: 0, padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(212,175,55,.3)', fontSize: 16 }}>
      <option value="">Vælg spiller</option>
      {players.filter(p => !exclude.includes(p.id)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  )
}

export default function Matches() {
  const { data, error, reload } = useData()
  const { clubs, auth } = useContext(AppContext)
  const canRecord = auth?.level === 'master' || auth?.level === 'captain'
  const [params] = useSearchParams()
  const focusId = params.get('kamp')
  const [lineups, setLineups] = useState(null) // { kamp-id: [{ player_id, status }] }
  const [me, setMe] = useMe(data)
  const [chosenTab, setChosenTab] = useState(null)
  const [pickingKey, setPickingKey] = useState(null) // kampen, hvor der vælges hold lige nu
  const [filters, setFilters] = useState(NO_FILTERS)
  const [showModal, setShowModal] = useState(false)
  const [modalMode, setModalMode] = useState('add')
  const [selectedMatch, setSelectedMatch] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [winPair, setWinPair] = useState([null, null])
  const [losePair, setLosePair] = useState([null, null])
  const { showToast, ToastEl } = useToast()

  const loadLineups = useCallback(async () => {
    const { data: rows } = await supabase.from('match_lineup').select('*')
    const grouped = {}
    ;(rows || []).forEach(l => { (grouped[l.match_id] = grouped[l.match_id] || []).push(l) })
    setLineups(grouped)
  }, [])
  useEffect(() => { loadLineups() }, [loadLineups])

  // Kommer man fra et delt link, rulles der hen til kampen
  const ready = Boolean(data && lineups)
  useEffect(() => {
    if (focusId && ready) document.getElementById(`kamp-${focusId}`)?.scrollIntoView({ block: 'center' })
  }, [focusId, ready])

  if (!ready) return <Loading error={error} />

  const refresh = () => Promise.all([reload(), loadLineups()])
  const today = todayISO()
  const monday = weekStart(today)
  const clubName = id => clubs.find(c => c.id === id)?.name
  const onTeam = (clubId, playerId) => data.clubPlayers.some(cp => String(cp.club_id) === String(clubId) && cp.player_id === playerId)

  // Kampe oprettet i appen + kommende holdkampe fra Rankedin, som ingen har svaret på endnu
  const league = linkLeagueTeams(clubs, data)
  const items = [
    ...data.matches.map(m => ({ key: String(m.id), match: m })),
    ...clubs.flatMap(c => openFixtures(league[c.id], data.matches.filter(m => m.club_id === c.id)).map(f => ({
      key: `r${f.id}`,
      fixture: f,
      match: {
        title: `Lunar Ligaen${f.round ? `, runde ${f.round}` : ''}`, match_date: f.date, match_type: 'official',
        location: [f.time && `kl. ${f.time}`, f.location].filter(Boolean).join(' · '),
        opponent: f.is_home ? f.away : f.home, club_id: c.id,
      },
    }))),
  ].map(item => {
    const m = item.match
    const results = m.id ? data.matchPlayers.filter(x => x.match_id === m.id) : []
    const answers = (m.id && lineups[m.id]) || []
    const idsWith = status => answers.filter(l => l.status === status).map(l => l.player_id)
    const open = !m.score_us && m.match_date >= today
    return {
      ...item,
      results,
      open,
      archived: !open && m.match_date < monday,
      official: m.match_type === 'official',
      yes: idsWith('confirmed'),
      no: idsWith('declined'),
      // Valgt til at spille blandt de tilmeldte
      chosen: answers.filter(l => l.selected && l.status === 'confirmed').map(l => l.player_id),
      // Med i kampen: dem på resultatet, ellers dem der er meldt til
      players: results.length ? results.map(r => r.player_id) : idsWith('confirmed'),
    }
  })

  const focused = items.find(i => i.key === focusId)
  const tab = chosenTab || (focused?.archived ? 'arkiv' : 'kampe')
  const filtering = filters.type !== 'alle' || filters.team || filters.player
  const setFilter = (key, value) => setFilters(f => ({ ...f, [key]: value }))

  const matchesFilters = i =>
    (filters.type === 'alle' || i.match.match_type === filters.type) &&
    (!filters.team || String(i.match.club_id) === filters.team || (!i.official && i.players.some(id => onTeam(filters.team, id)))) &&
    (!filters.player || i.players.includes(filters.player))

  const shown = items.filter(matchesFilters)
  const byDate = (a, b) => a.match.match_date.localeCompare(b.match.match_date)
  const openMatches = shown.filter(i => i.open).sort(byDate)
  const thisWeek = shown.filter(i => !i.open && !i.archived).sort((a, b) => byDate(b, a))
  const archive = shown.filter(i => i.archived).sort((a, b) => byDate(b, a))
  const months = [...new Set(archive.map(i => monthName(i.match.match_date)))]

  const names = ids => ids.map(id => data.playerById[id]?.name).filter(Boolean)
  // Holdkampe: holdets spillere, der hverken har meldt til eller fra
  const waitingFor = item => item.official && item.match.club_id
    ? data.players.filter(p => onTeam(item.match.club_id, p.id) && !item.yes.includes(p.id) && !item.no.includes(p.id)).map(p => p.id)
    : []

  function setF(key, val) { setForm(f => ({ ...f, [key]: val })) }

  async function addMatch() {
    if (!form.title || !form.match_date) { showToast('Udfyld titel og dato'); return }
    const official = form.match_type === 'official'
    // En kaptajn opretter kun holdkampe for sit eget hold
    const clubId = official && auth?.level === 'captain' ? auth.club.id : form.club_id
    if (official && !canRecord) { showToast('Kun kaptajner og admin kan oprette holdkampe'); return }
    if (official && !clubId) { showToast('Vælg et hold'); return }
    // Den, der opretter en ranglistekamp, vælger senere hvem der spiller
    const creator = official ? null : form.created_by || me || null
    if (!official && !creator && !canRecord) { showToast('Vælg, hvem der opretter kampen'); return }
    const { data: newMatch, error: saveError } = await supabase.from('matches').insert({
      title: form.title, match_date: form.match_date, location: form.location,
      match_type: form.match_type, opponent: form.opponent, voting_open: false,
      club_id: clubId || null,
      ...(creator && { created_by: creator }),
    }).select().single()
    if (saveError) { showToast('Fejl — prøv igen'); return }
    // Holdkampe: holdets spillere står som "mangler svar". Ranglistekampe: man melder sig selv til
    const squad = official ? data.players.filter(p => onTeam(clubId, p.id)) : []
    if (squad.length) {
      await supabase.from('match_lineup').insert(
        squad.map(p => ({ match_id: newMatch.id, player_id: p.id, status: 'pending' }))
      )
    }
    showToast('Kamp tilføjet!')
    if (creator) setMe(creator)
    setShowModal(false); setForm(EMPTY_FORM); setChosenTab(null); setFilters(NO_FILTERS); refresh()
  }

  const setChosen = async (item, playerId, selected) => {
    const { error: saveError } = await supabase.from('match_lineup')
      .update({ selected }).eq('match_id', item.match.id).eq('player_id', playerId)
    if (saveError) { showToast('Kunne ikke gemme — prøv igen'); return }
    loadLineups()
  }

  // Kaptajnen kan tage en med, der ikke selv har meldt til
  const addPlayer = async (item, playerId) => {
    const { error: saveError } = await supabase.from('match_lineup')
      .upsert({ match_id: item.match.id, player_id: playerId, status: 'confirmed' }, { onConflict: 'match_id,player_id' })
    if (saveError) { showToast('Kunne ikke gemme — prøv igen'); return }
    loadLineups()
  }

  function openResult(item) {
    const m = item.match
    const pair = won => {
      const ids = item.results.filter(r => r.won === won).map(r => r.player_id)
      return [ids[0] || null, ids[1] || null]
    }
    setSelectedMatch(m); setModalMode('result'); setWinPair(pair(true)); setLosePair(pair(false))
    setForm({
      ...EMPTY_FORM, match_type: m.match_type,
      set1_us: m.set1_us ?? '', set1_them: m.set1_them ?? '', set2_us: m.set2_us ?? '',
      set2_them: m.set2_them ?? '', set3_us: m.set3_us ?? '', set3_them: m.set3_them ?? '',
    })
    setShowModal(true)
  }

  async function saveResult() {
    if (!selectedMatch) return
    const preview = computePreview(form)
    if (!preview) { showToast('Udfyld mindst 2 sæt'); return }
    if (winPair.some(x => !x) || losePair.some(x => !x)) { showToast('Vælg alle 4 spillere'); return }
    const updated = await supabase.from('matches').update({
      set1_us: form.set1_us || null, set1_them: form.set1_them || null,
      set2_us: form.set2_us || null, set2_them: form.set2_them || null,
      set3_us: form.set3_us || null, set3_them: form.set3_them || null,
      score_us: String(preview.setsUs), score_them: String(preview.setsThem),
    }).eq('id', selectedMatch.id)
    if (updated.error) { showToast('Kunne ikke gemme — prøv igen'); return }
    const matchPlayers = [
      { match_id: selectedMatch.id, player_id: winPair[0], partner_id: winPair[1], won: true },
      { match_id: selectedMatch.id, player_id: winPair[1], partner_id: winPair[0], won: true },
      { match_id: selectedMatch.id, player_id: losePair[0], partner_id: losePair[1], won: false },
      { match_id: selectedMatch.id, player_id: losePair[1], partner_id: losePair[0], won: false },
    ]
    await supabase.from('match_players').delete().eq('match_id', selectedMatch.id)
    const inserted = await supabase.from('match_players').insert(matchPlayers)
    if (inserted.error) { showToast('Kunne ikke gemme spillerne — prøv igen'); return }
    await supabase.rpc('calculate_match_points', { p_match_id: selectedMatch.id })
    showToast('Resultat gemt og point beregnet!')
    setShowModal(false); setSelectedMatch(null)
    setForm(EMPTY_FORM); setWinPair([null, null]); setLosePair([null, null]); refresh()
  }

  const answer = async (item, status) => {
    if (!me) { showToast('Vælg dit navn under "Hvem er du?" først'); return }
    const matchId = item.match.id || await createFromFixture(item.fixture, item.match.club_id)
    if (!matchId) { showToast('Kunne ikke gemme — prøv igen'); return }
    const mine = (lineups[matchId] || []).find(l => l.player_id === me)
    const next = mine?.status === status ? 'pending' : status
    const { error: saveError } = await supabase.from('match_lineup')
      .upsert({ match_id: matchId, player_id: me, status: next }, { onConflict: 'match_id,player_id' })
    if (saveError) { showToast('Kunne ikke gemme — prøv igen'); return }
    showToast(next === 'confirmed' ? 'Du er meldt til' : next === 'declined' ? 'Du er meldt fra' : 'Dit svar er fjernet')
    refresh()
  }

  // Færdigt opslag til fx Facebook-gruppen
  const shareMatch = (item) => {
    const m = item.match
    const date = new Date(`${m.match_date}T12:00:00`).toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'long' })
    const yes = names(item.yes)
    const no = names(item.no)
    const missing = names(waitingFor(item))
    const lines = [
      item.official
        ? `🎾 Holdkamp: ${clubName(m.club_id) || 'Padelpagten'}${m.opponent ? ` mod ${m.opponent}` : ''}`
        : `🎾 Intern ranglistekamp: ${m.title}`,
      [date.charAt(0).toUpperCase() + date.slice(1), m.location].filter(Boolean).join(' · '),
      '',
      `✅ ${item.official ? 'Kan spille' : 'Tilmeldt'} (${yes.length}): ${yes.join(', ') || 'ingen endnu'}`,
    ]
    if (item.chosen.length) {
      const reserves = names(item.yes.filter(id => !item.chosen.includes(id)))
      lines.push(`🏅 Spiller (${item.chosen.length}): ${names(item.chosen).join(', ')}`)
      if (reserves.length) lines.push(`🔁 Reserver: ${reserves.join(', ')}`)
    }
    if (no.length) lines.push(`❌ Kan ikke: ${no.join(', ')}`)
    if (missing.length) lines.push(`❓ Mangler svar: ${missing.join(', ')}`)
    lines.push('', 'Meld til eller fra her:',
      item.official && m.club_id ? `${APP_URL}#/hold?hold=${m.club_id}` : `${APP_URL}#/kampe?kamp=${m.id}`)
    const text = lines.join('\n')
    // Kopiér altid: Facebook tager ikke altid teksten med fra del-menuen
    navigator.clipboard.writeText(text).catch(() => {})
    if (navigator.share) navigator.share({ text }).catch(() => {})
    showToast('Opslaget er kopieret — sæt det ind i gruppen')
  }

  // Vælg hvem der spiller, med forslag til makkerpar blandt de valgte
  const picker = item => {
    const ready = data.players.filter(p => item.yes.includes(p.id))
    const chosen = ready.filter(p => item.chosen.includes(p.id))
    const others = data.players.filter(p => !item.yes.includes(p.id))
    const ratingById = Object.fromEntries(chosen.map(p => [p.id, ratingProfile(data.statsByPlayer[p.id]).overall]))
    const pairs = chosen.length >= 2 && chosen.length <= 16 ? suggestPairs(chosen, data.partnerStats, ratingById) : []
    return (
      <div className="picker">
        <div className="muted small">{chosen.length} valgt af {ready.length} tilmeldte</div>
        {ready.length === 0 && <p className="muted small">Ingen har meldt til endnu.</p>}
        {ready.map(p => (
          <label key={p.id} className="pick-row">
            <input type="checkbox" checked={item.chosen.includes(p.id)} onChange={e => setChosen(item, p.id, e.target.checked)} />
            <span>{p.name}</span>
            <span className="muted small">{SIDE_NAMES[sideCode(p.position)]}</span>
          </label>
        ))}
        {canRecord && (
          <select aria-label="Tilføj en spiller, der ikke har meldt til" value="" onChange={e => e.target.value && addPlayer(item, e.target.value)}>
            <option value="">+ Tilføj en, der ikke har meldt til</option>
            {others.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        {pairs.length > 0 && (
          <div className="pair-list">
            <b>Forslag til makkerpar</b>
            {pairs.map((pair, i) => (
              <div key={pair.players.map(p => p.id).join()}>
                {i + 1}. {pair.players.map(p => p.name).join(' + ')}
                <span className="muted small"> · {pair.played ? `vundet ${pair.won} af ${pair.played} sammen` : 'ikke spillet sammen før'}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  // En almindelig funktion frem for en komponent, så kortene ikke bygges forfra ved hvert tryk
  const card = item => {
    const m = item.match
    const winners = names(item.results.filter(r => r.won).map(r => r.player_id))
    const losers = names(item.results.filter(r => !r.won).map(r => r.player_id))
    const hasResult = Boolean(m.score_us)
    const mine = item.yes.includes(me) ? 'confirmed' : item.no.includes(me) ? 'declined' : null
    const waiting = names(waitingFor(item))
    const meta = [
      new Date(`${m.match_date}T12:00:00`).toLocaleDateString('da-DK', { weekday: 'long' }),
      item.official && clubName(m.club_id),
      m.opponent && `mod ${m.opponent}`,
      m.location,
      !item.official && data.playerById[m.created_by] && `oprettet af ${data.playerById[m.created_by].name}`,
    ].filter(Boolean).join(' · ')
    // Kaptajner og admin kan altid vælge; på ranglistekampe også den, der oprettede kampen
    const canPick = item.open && m.id && (canRecord || (!item.official && me && m.created_by === me))
    const picking = pickingKey === item.key

    return (
      <div key={item.key} id={`kamp-${item.key}`} className={`card match-card${item.key === focusId ? ' focused' : ''}`}>
        <div className="signup-top">
          <DateBox iso={m.match_date} />
          <div className="fixture-body">
            <div className="opponent">
              {m.title}
              <span className={`match-type-pill ${item.official ? 'pill-official' : 'pill-training'}`}>{item.official ? 'Holdkamp' : 'Rangliste'}</span>
            </div>
            <div className="meta">{meta}</div>
          </div>
          {item.open && (
            <button type="button" className="match-cal-btn" aria-label="Tilføj til kalender"
              onClick={() => { downloadICS(m); showToast('Tilføjet til kalender!') }}>📅</button>
          )}
        </div>

        {hasResult && (
          <div className="match-result">
            {winners.length > 0 ? <>
              <div><b>Vindere:</b> {winners.join(' og ')}</div>
              <div className="muted">Tabere: {losers.join(' og ') || 'ukendt'}</div>
              <div><b>{setScores(m).join(' · ') || `${m.score_us}–${m.score_them}`}</b></div>
            </> : (
              <div><b>Resultat:</b> {m.score_us}–{m.score_them}</div>
            )}
          </div>
        )}

        {item.open && <>
          <div className="rsvp">
            <button type="button" className={mine === 'confirmed' ? 'yes' : ''} aria-pressed={mine === 'confirmed'}
              onClick={() => answer(item, 'confirmed')}>{item.official ? '✓ Jeg kan' : '✓ Jeg kommer'}</button>
            <button type="button" className={mine === 'declined' ? 'no' : ''} aria-pressed={mine === 'declined'}
              onClick={() => answer(item, 'declined')}>✕ Jeg kan ikke</button>
          </div>
          <div className="who-list">
            {item.chosen.length > 0 && <>
              <div className="chosen"><b>Spiller ({item.chosen.length}):</b> {names(item.chosen).join(', ')}</div>
              {item.yes.length > item.chosen.length && (
                <div><b>Reserver:</b> {names(item.yes.filter(id => !item.chosen.includes(id))).join(', ')}</div>
              )}
            </>}
            {item.chosen.length === 0 && (
              <div><b>{item.official ? 'Kan spille' : 'Tilmeldt'} ({item.yes.length}):</b> {names(item.yes).join(', ') || 'ingen endnu'}</div>
            )}
            {item.no.length > 0 && <div><b>Kan ikke ({item.no.length}):</b> {names(item.no).join(', ')}</div>}
            {waiting.length > 0 && <div><b>Mangler at svare ({waiting.length}):</b> {waiting.join(', ')}</div>}
          </div>
        </>}

        {!item.open && !hasResult && (
          <div className="match-result muted">
            Intet resultat registreret
            {item.chosen.length > 0 ? ` · valgt: ${names(item.chosen).join(', ')}`
              : item.yes.length > 0 ? ` · tilmeldt: ${names(item.yes).join(', ')}` : ''}
          </div>
        )}

        {canPick && picking && picker(item)}
        {item.open && item.official && !canRecord && item.yes.length > 0 && (
          <p className="muted small" style={{ marginTop: 8 }}>
            Kaptajnen vælger, hvem der spiller. <Link to="/admin">Log ind som kaptajn</Link>
          </p>
        )}

        <div className="match-actions">
          {canPick && (
            <button type="button" className="btn-line" aria-expanded={picking} onClick={() => setPickingKey(picking ? null : item.key)}>
              {picking ? 'Færdig' : 'Vælg hvem der spiller'}
            </button>
          )}
          {canRecord && m.id && (
            <button type="button" className="btn-line" onClick={() => openResult(item)}>{hasResult ? '✓ Ret resultat' : '+ Resultat'}</button>
          )}
          {item.open && m.id && <button type="button" className="btn-line" onClick={() => shareMatch(item)}>📣 Del til Facebook</button>}
        </div>
      </div>
    )
  }

  const nothing = filtering ? 'Ingen kampe matcher filtrene.' : null
  const locked = form.match_type === 'official' && !canRecord
  const preview = modalMode === 'result' ? computePreview(form) : null

  return (
    <>
      <div className="page-header">
        <h1 className="title h">Kampe</h1>
        <button type="button" className="btn-primary" style={{ width: 'auto', padding: '9px 16px', fontSize: 13 }}
          onClick={() => { setModalMode('add'); setForm({ ...EMPTY_FORM, created_by: me }); setShowModal(true) }}>
          + Tilføj kamp
        </button>
      </div>

      <div className="match-tools">
        <Pills label="Vælg visning" value={tab} onChange={setChosenTab}
          options={[{ value: 'kampe', label: 'Kampe' }, { value: 'arkiv', label: 'Arkiv' }]} />
        <Pills label="Vælg type" value={filters.type} onChange={v => setFilter('type', v)} options={TYPES} />
        <div className="match-selects">
          <select aria-label="Filtrér på hold" value={filters.team} onChange={e => setFilter('team', e.target.value)}>
            <option value="">Alle hold</option>
            {clubs.map(c => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
          </select>
          <select aria-label="Filtrér på spiller" value={filters.player} onChange={e => setFilter('player', e.target.value)}>
            <option value="">Alle spillere</option>
            {data.players.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        {filtering && <button type="button" className="btn-line" style={{ alignSelf: 'flex-start' }} onClick={() => setFilters(NO_FILTERS)}>Nulstil filtre</button>}
      </div>

      {tab === 'kampe' ? <>
        <MeSelect data={data} me={me} onChange={setMe} />
        <h2 className="section-title h gold" style={{ marginTop: 8 }}>Åbne kampe</h2>
        {openMatches.length === 0 && <p className="muted">{nothing || 'Ingen åbne kampe lige nu.'}</p>}
        {openMatches.map(card)}
        {thisWeek.length > 0 && <>
          <h2 className="section-title h gold">Spillet i denne uge</h2>
          {thisWeek.map(card)}
        </>}
      </> : <>
        {archive.length === 0 && (
          <p className="muted">{nothing || 'Arkivet er tomt. Spillede kampe flyttes hertil, når en ny uge starter.'}</p>
        )}
        {months.map(month => (
          <section key={month}>
            <h2 className="section-title h gold" style={{ marginTop: 14 }}>{month}</h2>
            {archive.filter(i => monthName(i.match.match_date) === month).map(card)}
          </section>
        ))}
      </>}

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
                <p className="muted small" style={{ marginBottom: 12 }}>Holdkampe oprettes af kaptajner og admin.</p>
                <LoginForm />
              </> : <>
                <div className="field"><label htmlFor="match-title">Titel</label><input id="match-title" value={form.title} onChange={e => setF('title', e.target.value)} placeholder="fx Tirsdagspadel" /></div>
                <div className="field"><label htmlFor="match-date">Dato</label><input id="match-date" type="date" value={form.match_date} onChange={e => setF('match_date', e.target.value)} /></div>
                <div className="field"><label htmlFor="match-location">Sted og tidspunkt</label><input id="match-location" value={form.location} onChange={e => setF('location', e.target.value)} placeholder="fx Padel Yard kl. 18.00" /></div>
                {form.match_type === 'training' && (
                  <div className="field"><label htmlFor="match-creator">Hvem opretter kampen? (vælger senere, hvem der spiller)</label>
                    <select id="match-creator" value={form.created_by} onChange={e => setF('created_by', e.target.value)}>
                      <option value="">Vælg dit navn</option>
                      {data.players.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                )}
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
                  <PlayerSelect players={data.players} label="Vinderpar spiller 1" value={winPair[0]} onChange={v => setWinPair([v, winPair[1]])} exclude={[winPair[1], losePair[0], losePair[1]]} />
                  <PlayerSelect players={data.players} label="Vinderpar spiller 2" value={winPair[1]} onChange={v => setWinPair([winPair[0], v])} exclude={[winPair[0], losePair[0], losePair[1]]} />
                </div>
              </div>
              <div style={{ background: 'rgba(226,75,74,.18)', borderRadius: 10, padding: '12px 14px', marginBottom: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#ff9a99', letterSpacing: '.5px', textTransform: 'uppercase', marginBottom: 10 }}>Taberpar</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <PlayerSelect players={data.players} label="Taberpar spiller 1" value={losePair[0]} onChange={v => setLosePair([v, losePair[1]])} exclude={[winPair[0], winPair[1], losePair[1]]} />
                  <PlayerSelect players={data.players} label="Taberpar spiller 2" value={losePair[1]} onChange={v => setLosePair([losePair[0], v])} exclude={[winPair[0], winPair[1], losePair[0]]} />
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
