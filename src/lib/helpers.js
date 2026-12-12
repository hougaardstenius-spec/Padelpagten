export const avg = (...vals) =>
  Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)

export const barColor = (v) =>
  v >= 80 ? '#2d9e62' : v >= 65 ? '#c9a227' : '#e24b4a'

export const AWARD_META = {
  spiller: { cls: 'award-spiller', emoji: '⭐', label: 'Dagens spiller' },
  detalje: { cls: 'award-detalje', emoji: '✨', label: 'Dagens detalje' },
  bommert: { cls: 'award-bommert', emoji: '🤦', label: 'Dagens bommert' },
  flop:    { cls: 'award-flop',    emoji: '😞', label: 'Dagens flop' },
}

// Computed scores from raw stats
export const computeScores = (s) => {
  if (!s) return { overall: 0, off: 0, def: 0 }
  const off = avg(s.bandeja, s.vibora, s.rulo, s.gancho, s.smash,
                  s.volley_forhånd, s.volley_baghånd, s.plano)
  const def = avg(s.forhånd, s.baghånd, s.chiquita, s.lob, s.glasspil)
  const gen = avg(s.spilforstaelse, s.bevaegelse, s.kommunikation)
  const overall = Math.round((off + def + gen) / 3)
  return { overall, off, def }
}

// Generate .ics calendar file and trigger download
export const downloadICS = (match) => {
  const dateStr = match.match_date.replace(/-/g, '')
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PadelHold//DA',
    'BEGIN:VEVENT',
    `DTSTART:${dateStr}T170000`,
    `DTEND:${dateStr}T190000`,
    `SUMMARY:${match.title}`,
    `LOCATION:${match.location || ''}`,
    `DESCRIPTION:${match.match_type === 'official' ? 'Holdkamp' : 'Ranglistekamp'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')

  const blob = new Blob([ics], { type: 'text/calendar' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `padel-${dateStr}.ics`
  a.click()
}

export const formatDate = (dateStr) => {
  const d = new Date(dateStr)
  const day = d.getDate()
  const mon = d.toLocaleString('da-DK', { month: 'short' }).toUpperCase().replace('.', '')
  return { day, mon }
}

// ── Fælles ──
export const APP_URL = 'https://hougaardstenius-spec.github.io/Rulo-T3-Team-App/'

export const todayISO = () => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

export const shortDate = (iso) =>
  iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('da-DK', { day: 'numeric', month: 'short' }) : ''

export const longDate = (iso) =>
  iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' }) : ''

export const percent = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : '–')

// ── Side på banen: VN = venstre, HØ = højre, HY = begge ──
export const sideCode = (position) => {
  const p = (position || '').toUpperCase()
  if (p === 'HY') return 'HY'
  return p.startsWith('V') ? 'VN' : 'HØ'
}
export const SIDE_NAMES = { VN: 'Venstre', 'HØ': 'Højre', HY: 'Hybrid' }

// ── Slag på FIFA-kortet ──
export const STROKE_LAYOUT = [
  { title: 'Offensiv', sections: [
    { title: 'Overheads', short: 'OVH', strokes: [['bandeja', 'Bandeja'], ['vibora', 'Víbora'], ['rulo', 'Rulo'], ['gancho', 'Gancho'], ['smash', 'Smash']] },
    { title: 'Volleys', short: 'VOL', strokes: [['volley_forhånd', 'Forhånd volley'], ['volley_baghånd', 'Baghånd volley'], ['plano', 'Plano']] },
  ] },
  { title: 'Defensiv', sections: [
    { title: 'Grundslag', short: 'GRL', strokes: [['forhånd', 'Forhånd'], ['baghånd', 'Baghånd']] },
    { title: 'Omstillingsslag', short: 'OMS', strokes: [['chiquita', 'Chiquita'], ['lob', 'Lob']] },
    { title: 'Spil efter glas', short: 'GLA', strokes: [['glasspil', 'Glasspil']] },
  ] },
  { title: 'Generelt', sections: [
    { title: 'Spillet', short: 'GEN', strokes: [['spilforstaelse', 'Spilforståelse'], ['bevaegelse', 'Bevægelse'], ['kommunikation', 'Kommunikation']] },
  ] },
]

export const ratingProfile = (stats) => {
  const s = stats || {}
  const all = []
  const summary = []
  const blocks = STROKE_LAYOUT.map(block => {
    const sections = block.sections.map(section => {
      const strokes = section.strokes.map(([key, label]) => {
        const stroke = { key, label, value: s[key] ?? 50 }
        all.push(stroke)
        return stroke
      })
      summary.push({ label: section.short, value: avg(...strokes.map(x => x.value)) })
      return { title: section.title, strokes }
    })
    const score = avg(...sections.flatMap(x => x.strokes.map(y => y.value)))
    return { title: block.title, score, sections }
  })
  const sorted = [...all].sort((a, b) => b.value - a.value)
  const rated = sorted[0].value !== sorted[sorted.length - 1].value
  const [off, def, gen] = blocks.map(b => b.score)
  return {
    blocks,
    summary,
    off, def, gen,
    overall: Math.round((off + def + gen) / 3),
    values: Object.fromEntries(all.map(x => [x.key, x.value])),
    strong: rated ? sorted.slice(0, 3) : [],
    weak: rated ? sorted.slice(-3).reverse() : [],
  }
}

// ── Intern rangliste pr. kvartal ──
export const quarterOf = (iso) => {
  const year = Number(iso.slice(0, 4))
  const q = Math.ceil(Number(iso.slice(5, 7)) / 3)
  return { key: `${year}-Q${q}`, label: `${q}. kvartal ${year}`, end: `${shortDate(`${year}-${String(q * 3).padStart(2, '0')}-${q === 1 || q === 4 ? 31 : 30}`)}` }
}

// Samme pointregler som i resultatformularen
export const matchPoints = (match) => {
  const sets = [1, 2, 3]
    .map(n => [match[`set${n}_us`], match[`set${n}_them`]])
    .filter(([u, t]) => u != null && u !== '' && t != null && t !== '')
    .map(([u, t]) => [Number(u), Number(t)])
    .filter(([u, t]) => u > 0 || t > 0)
  const multiplier = match.match_type === 'official' ? 2 : 1
  if (sets.length === 0) return { winner: 3 * multiplier, loser: 0 }

  // Sæt regnet set fra vinderparrets side
  const flip = sets.filter(([u, t]) => t > u).length > sets.filter(([u, t]) => u > t).length
  const fromWinner = flip ? sets.map(([u, t]) => [t, u]) : sets
  const lost = fromWinner.filter(([w, l]) => l > w).length
  const toZero = fromWinner.filter(([w, l]) => w > l && l === 0).length
  let bonus = lost === 0 ? 1 : 0
  if (toZero === 1) bonus += 1
  else if (toZero >= 2) bonus += 3
  return { winner: (3 + bonus) * multiplier, loser: (lost === 1 ? 1 : 0) * multiplier }
}

export const computeRanking = (data, quarterKey) => {
  const matchById = Object.fromEntries(data.matches.map(m => [m.id, m]))
  const rows = {}
  data.matchPlayers.forEach(mp => {
    const match = matchById[mp.match_id]
    if (!match?.match_date || quarterOf(match.match_date).key !== quarterKey) return
    const row = rows[mp.player_id] || (rows[mp.player_id] = { player_id: mp.player_id, points: 0, wins: 0, losses: 0 })
    const points = matchPoints(match)
    row.points += mp.won ? points.winner : points.loser
    if (mp.won) row.wins++
    else row.losses++
  })
  return Object.values(rows).sort((a, b) => b.points - a.points || b.wins - a.wins || a.losses - b.losses)
}

export const quartersWithMatches = (data) => {
  const played = new Set(data.matchPlayers.map(mp => mp.match_id))
  const quarters = {}
  quarters[quarterOf(todayISO()).key] = quarterOf(todayISO())
  data.matches.forEach(m => {
    if (m.match_date && played.has(m.id)) quarters[quarterOf(m.match_date).key] = quarterOf(m.match_date)
  })
  return Object.values(quarters).sort((a, b) => b.key.localeCompare(a.key))
}

// ── Uger (mandag–søndag) ──
export const weekStart = (iso) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

// Ugenummeret efter dansk (ISO) regel: ugen hører til det år, torsdagen ligger i
export const isoWeek = (iso) => {
  const thursday = new Date(`${weekStart(iso)}T12:00:00Z`)
  thursday.setUTCDate(thursday.getUTCDate() + 3)
  const january1 = Date.UTC(thursday.getUTCFullYear(), 0, 1, 12)
  return 1 + Math.floor((thursday.getTime() - january1) / (7 * 86400000))
}

// Placering i ranglisten, hvor spillere med samme tal deler pladsen
const placeIn = (rows, row) => 1 + rows.filter(x =>
  x.points > row.points ||
  (x.points === row.points && (x.wins > row.wins || (x.wins === row.wins && x.losses < row.losses)))
).length

// Ugens højdespringer på den interne rangliste i den seneste uge med resultater i kvartalet.
// Har ingen rykket op (fx kvartalets første uge), vises ugens topscorer med climb = 0
export const weeklyClimber = (data, visible = () => true) => {
  const quarter = quarterOf(todayISO()).key
  const withResult = new Set(data.matchPlayers.map(mp => mp.match_id))
  const latest = data.matches
    .filter(m => withResult.has(m.id) && m.match_date && quarterOf(m.match_date).key === quarter)
    .map(m => m.match_date)
    .sort()
    .pop()
  if (!latest) return null

  const monday = weekStart(latest)
  const rankingWhere = keep => computeRanking({ ...data, matches: data.matches.filter(keep) }, quarter)
    .filter(r => visible(r.player_id) && data.playerById[r.player_id])
  const now = rankingWhere(() => true) // samme tal som ranglisten viser
  const before = rankingWhere(m => m.match_date < monday)

  const best = now
    .map(row => {
      const previous = before.find(r => r.player_id === row.player_id)
      const position = placeIn(now, row)
      // Ny på listen tæller som at komme fra pladsen lige efter den sidste
      const from = previous ? placeIn(before, previous) : before.length + 1
      return {
        player_id: row.player_id,
        position,
        gained: row.points - (previous?.points || 0),
        climb: before.length ? Math.max(0, from - position) : 0,
      }
    })
    .filter(r => r.gained > 0)
    .sort((a, b) => b.climb - a.climb || b.gained - a.gained || a.position - b.position)[0]
  return best ? { ...best, week: isoWeek(latest) } : null
}

// ── Kampresultater ──
// Sættene gemmes som os–dem. Her vendes de, så de ses fra vinderne (won) eller taberne
export const setScores = (match, won = true) => {
  const sets = [1, 2, 3]
    .map(n => [match[`set${n}_us`], match[`set${n}_them`]])
    .filter(([u, t]) => u != null && u !== '' && t != null && t !== '')
    .map(([u, t]) => [Number(u), Number(t)])
    .filter(([u, t]) => u > 0 || t > 0)
  const usWon = sets.filter(([u, t]) => u > t).length >= sets.filter(([u, t]) => t > u).length
  return sets.map(([u, t]) => (usWon === won ? `${u}-${t}` : `${t}-${u}`))
}

// En spillers kampe i appen, nyeste først, med makker og modstandere
export const playerMatches = (data, playerId) => {
  const matchById = Object.fromEntries(data.matches.map(m => [m.id, m]))
  const name = id => data.playerById[id]?.name
  return data.matchPlayers
    .filter(mp => mp.player_id === playerId && matchById[mp.match_id])
    .map(mp => ({
      match: matchById[mp.match_id],
      won: mp.won,
      partner: name(mp.partner_id),
      opponents: data.matchPlayers
        .filter(x => x.match_id === mp.match_id && x.won !== mp.won)
        .map(x => name(x.player_id))
        .filter(Boolean),
      sets: setScores(matchById[mp.match_id], mp.won),
    }))
    .sort((a, b) => b.match.match_date.localeCompare(a.match.match_date))
}

// ── Sæson (august–juli) og sociale arrangementer ──
// Uden status (ældre rækker) betyder rækken, at spilleren var med
export const isAttending = row => row.status !== 'declined'

// Kommende: datoen er ikke passeret, og der er ikke delt placeringer ud endnu
export const isUpcomingEvent = (data, event) =>
  event.event_date >= todayISO() && !data.attendance.some(a => a.event_id === event.id && a.placing)

export const seasonOf = (iso) => {
  const year = Number(iso.slice(0, 4))
  const start = Number(iso.slice(5, 7)) >= 8 ? year : year - 1
  return { key: String(start), label: `${start}/${String((start + 1) % 100).padStart(2, '0')}` }
}

export const socialStats = (data, seasonKey) => {
  // Kun afholdte arrangementer tæller. En tilmelding til et kommende er ikke fremmøde endnu
  const events = data.events.filter(e => seasonOf(e.event_date).key === seasonKey && !isUpcomingEvent(data, e))
  const ids = new Set(events.map(e => e.id))
  const rows = {}
  data.attendance.forEach(a => {
    if (!ids.has(a.event_id) || !data.playerById[a.player_id] || !isAttending(a)) return
    const row = rows[a.player_id] || (rows[a.player_id] = { player_id: a.player_id, attended: 0, wins: 0, podiums: 0 })
    row.attended++
    if (a.placing === 1) row.wins++
    if (a.placing) row.podiums++
  })
  return { events, rows: Object.values(rows).sort((a, b) => b.attended - a.attended || b.wins - a.wins) }
}

// ── Trofæer: de fleste regnes ud automatisk ──
export const trophiesFor = (data, playerId) => {
  const list = []
  const thisQuarter = quarterOf(todayISO()).key
  quartersWithMatches(data).filter(q => q.key < thisQuarter).forEach(q => {
    const rows = computeRanking(data, q.key)
    const best = rows[0]
    if (best && rows.some(r => r.player_id === playerId && r.points === best.points && r.wins === best.wins)) {
      list.push({ id: `q-${q.key}`, title: 'Kvartalsmester', subtitle: `Intern rangliste, ${q.label}` })
    }
  })

  const thisSeason = seasonOf(todayISO())
  const seasons = [...new Set(data.events.map(e => seasonOf(e.event_date).key))].filter(k => k < thisSeason.key)
  seasons.forEach(key => {
    const { rows } = socialStats(data, key)
    if (rows.some(r => r.player_id === playerId && r.attended === rows[0].attended)) {
      list.push({ id: `s-${key}`, title: 'Mest sociale spiller', subtitle: `Sæson ${seasonOf(`${key}-09-01`).label}` })
    }
  })

  data.trophies.filter(t => t.player_id === playerId).forEach(t => {
    list.push({ id: t.id, title: t.title, subtitle: t.subtitle || longDate(t.awarded_on) })
  })

  data.attendance.filter(a => a.player_id === playerId && a.placing === 1).forEach(a => {
    const event = data.events.find(e => e.id === a.event_id)
    if (event) list.push({ id: `e-${a.id}`, title: `${event.title}, nr. 1`, subtitle: longDate(event.event_date) })
  })

  const best = data.awards.filter(a => a.player_id === playerId && a.award_type === 'spiller').length
  if (best) list.push({ id: 'dagens', title: `Dagens spiller × ${best}`, subtitle: 'Holdets afstemninger' })
  return list
}

// ── Makkerforslag: flest mulige par med en til hver side, bedste historik først ──
export const suggestPairs = (players, partnerStats, ratingById) => {
  const list = players.slice(0, 16)
  const left = p => sideCode(p.position) !== 'HØ'
  const right = p => sideCode(p.position) !== 'VN'
  const history = (a, b) =>
    partnerStats.find(s => s.player_id === a.id && s.partner_id === b.id) ||
    partnerStats.find(s => s.player_id === b.id && s.partner_id === a.id)
  const pairScore = (a, b) => {
    const h = history(a, b)
    const winRate = ((h?.matches_won || 0) + 1) / ((h?.matches_played || 0) + 2)
    return winRate * 100 + ((ratingById[a.id] || 50) + (ratingById[b.id] || 50)) / 20
  }

  const memo = new Map()
  const solve = (mask) => {
    if (!mask) return { count: 0, score: 0, pairs: [] }
    if (memo.has(mask)) return memo.get(mask)
    const i = list.findIndex((_, n) => mask & (1 << n))
    const rest = mask & ~(1 << i)
    let best = solve(rest)
    for (let j = i + 1; j < list.length; j++) {
      if (!(rest & (1 << j))) continue
      const a = list[i], b = list[j]
      if (!((left(a) && right(b)) || (right(a) && left(b)))) continue
      const sub = solve(rest & ~(1 << j))
      const score = sub.score + pairScore(a, b)
      const count = sub.count + 1
      if (count > best.count || (count === best.count && score > best.score)) {
        best = { count, score, pairs: [[a, b], ...sub.pairs] }
      }
    }
    memo.set(mask, best)
    return best
  }

  return solve((1 << list.length) - 1).pairs
    .map(([a, b]) => {
      // Venstrespilleren nævnes først
      const pair = left(a) && right(b) && sideCode(a.position) !== 'HØ' && sideCode(b.position) !== 'VN' ? [a, b] : [b, a]
      const h = history(a, b)
      return { players: pair, score: pairScore(a, b), played: h?.matches_played || 0, won: h?.matches_won || 0 }
    })
    .sort((x, y) => y.score - x.score)
}
