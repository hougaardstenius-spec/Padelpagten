// Henter offentlige data fra Rankedin og gemmer dem i Supabase:
//   padel_rankedin      – DPF-placering og Lunar-resultater pr. spiller
//   padel_league_teams  – stilling og kampprogram pr. hold i Lunar Ligaen
// Køres dagligt af .github/workflows/rankedin.yml. Kræver Node 18+.
//
// Test uden database:  node scripts/sync-rankedin.mjs --dry-run spillere.json
//   hvor spillere.json er [{ "id": "1", "rankedin_id": "R000000000" }]

import { readFileSync } from 'node:fs'

const API = 'https://api.rankedin.com/v1/'
const DPF_RANKING_ID = 2032
const LISTS = [
  { name: 'herrer', rankingType: 3, ageGroup: 82 },
  { name: 'damer', rankingType: 4, ageGroup: 83 },
]
// Lunar Ligaen får et nyt nummer hver sæson. Det står i adressen på rankedin.com
// (…/teamleague/956/…). Flere numre adskilles med komma.
const LUNAR_LEAGUE_IDS = (process.env.LUNAR_LEAGUE_IDS || '956').split(',').map(s => s.trim()).filter(Boolean)
// Hold med dette i navnet kommer med på holdsiden.
const TEAM_NAME = /padel(v(æ|ae)rket|pagten)/i

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function rankedin(path, attempt = 1) {
  const res = await fetch(API + path, { headers: { 'User-Agent': 'padel-club-app' } })
  if (res.ok) return res.json()
  if (attempt < 3 && res.status >= 429) {
    await sleep(1500 * attempt)
    return rankedin(path, attempt + 1)
  }
  throw new Error(`Rankedin ${res.status} på ${path}`)
}

const idFromUrl = url => /\/player\/(R\d+)/i.exec(url || '')?.[1]?.toUpperCase()
const teamIdFromUrl = url => Number(/\/team\/homepage\/(\d+)/i.exec(url || '')?.[1]) || null
// Rankedin skriver datoer som dd/mm/åååå
const isoDate = d => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(d || '')
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null
}

// DPF-ranglisten. Står en spiller på begge lister, vælges den med bedst placering.
async function fetchRankings(wanted) {
  const found = new Map()
  for (const list of LISTS) {
    let skip = 0
    for (;;) {
      const { Payload = [] } = await rankedin(
        `Ranking/GetRankingsAsync?RankingId=${DPF_RANKING_ID}&RankingType=${list.rankingType}` +
        `&AgeGroup=${list.ageGroup}&Language=en&Skip=${skip}&Take=1000`
      )
      if (Payload.length === 0) break
      for (const row of Payload) {
        if (!wanted.has(row.RankedinId)) continue
        const prev = found.get(row.RankedinId)
        if (prev && prev.standing <= row.Standing) continue
        found.set(row.RankedinId, {
          ranking_list: list.name,
          standing: row.Standing,
          standing_diff: row.StandingDiff, // positiv = rykket op
          points: row.ParticipantPoints?.Points ?? null,
          week: row.ParticipantPoints?.Week ?? null,
          year: row.ParticipantPoints?.Year ?? null,
        })
      }
      skip += Payload.length
      await sleep(150)
    }
    if (skip === 0) throw new Error(`Tom rangliste (${list.name}) – gemmer ikke noget`)
  }
  return found
}

// Gennemgår alle puljer og finder vores hold (på navn eller på vores spillere).
async function findTeams(leagueId, wanted) {
  const { pools = [] } = await rankedin(`TeamLeague/GetPoolsInfoAsync?id=${leagueId}`)
  const found = []
  const queue = [...pools]
  const worker = async () => {
    for (let pool = queue.shift(); pool; pool = queue.shift()) {
      const teams = await rankedin(`TeamLeague/GetPoolTeamsAsync?poolId=${pool.id}&language=en`)
      for (const team of teams) {
        const ours = (team.Players || []).map(p => idFromUrl(p.Url)).filter(r => wanted.has(r))
        const isClubTeam = TEAM_NAME.test(team.Name)
        if (!isClubTeam && ours.length === 0) continue
        found.push({ leagueId: Number(leagueId), poolId: pool.id, poolName: pool.name, id: team.Id, name: team.Name, ours, isClubTeam })
      }
      await sleep(100)
    }
  }
  await Promise.all([worker(), worker(), worker()])
  return found
}

function toFixture(match, teamId) {
  const home = match.team1
  const away = match.team2
  return {
    id: match.matchId,
    round: match.details?.round ?? null,
    date: isoDate(match.details?.date),
    time: (match.details?.time || '').split(' ')[1] || '',
    location: match.details?.locationName || '',
    home: home?.name || '',
    away: away?.name || '',
    home_score: match.showResults ? home?.result ?? null : null,
    away_score: match.showResults ? away?.result ?? null : null,
    is_home: home?.id === teamId,
    played: Boolean(match.showResults),
    won: match.showResults ? Boolean(home?.id === teamId ? home?.isWinner : away?.isWinner) : null,
  }
}

// Stilling og kampprogram for klubbens hold + individuelle resultater for vores spillere.
async function fetchLunar(wanted) {
  const byPlayer = new Map()
  const entry = rid => {
    if (!byPlayer.has(rid)) byPlayer.set(rid, { teams: [], matches: [] })
    return byPlayer.get(rid)
  }
  const teamRows = []

  for (const leagueId of LUNAR_LEAGUE_IDS) {
    const teams = await findTeams(leagueId, wanted)
    teams.forEach(t => t.ours.forEach(r => {
      if (!entry(r).teams.includes(t.name)) entry(r).teams.push(t.name)
    }))

    const poolIds = [...new Set(teams.map(t => t.poolId))]
    for (const poolId of poolIds) {
      const inPool = teams.filter(t => t.poolId === poolId)
      const { matches = [] } = await rankedin(`TeamLeague/GetMatchesForPoolAsync?poolId=${poolId}&language=en`)
      const { scoresViewModels: scores = [] } = await rankedin(`TeamLeague/GetTeamStandingsAsync?poolId=${poolId}&language=en`)

      for (const team of inPool.filter(t => t.isClubTeam)) {
        teamRows.push({
          team_id: team.id,
          team_name: team.name,
          league_id: team.leagueId,
          pool_name: team.poolName,
          player_rankedin_ids: team.ours,
          standings: scores
            .map(s => ({
              position: s.standing,
              name: s.participantName,
              played: s.played,
              wins: s.wins,
              draws: s.draws,
              losses: s.losses,
              difference: s.gamesDifference,
              points: s.matchPoints,
              ours: teamIdFromUrl(s.participantUrl) === team.id,
            }))
            .sort((a, b) => a.position - b.position),
          fixtures: matches
            .filter(m => m.team1?.id === team.id || m.team2?.id === team.id)
            .map(m => toFixture(m, team.id))
            .sort((a, b) => String(a.date).localeCompare(String(b.date))),
          updated_at: new Date().toISOString(),
        })
      }

      const ourTeamIds = new Set(inPool.filter(t => t.ours.length > 0).map(t => t.id))
      for (const tm of matches) {
        const ourSide = [tm.team1, tm.team2].find(t => ourTeamIds.has(t?.id))
        if (!ourSide || !tm.showResults) continue
        const groups = await rankedin(`TeamLeague/GetTeamLeagueTeamsMatchesAsync?teamMatchId=${tm.matchId}&language=en`)
        for (const m of groups.flatMap(g => g.matches?.matches || [])) {
          const result = m.matchResult
          if (!result?.isPlayed || !result.score) continue
          ;[m.challenger, m.challenged].forEach((side, i) => {
            if (!side) return
            const first = i === 0
            const won = first ? result.score.isFirstParticipantWinner : !result.score.isFirstParticipantWinner
            const score = (result.score.detailedScoring || [])
              .map(s => first
                ? `${s.firstParticipantScore}-${s.secondParticipantScore}`
                : `${s.secondParticipantScore}-${s.firstParticipantScore}`)
              .join(' ')
            const pair = [
              { rid: idFromUrl(side.player1Url), partner: side.player2Name },
              { rid: idFromUrl(side.player2Url), partner: side.name },
            ]
            pair.forEach(({ rid, partner }) => {
              if (!wanted.has(rid)) return
              // Begge hold i holdkampen kan være vores – så nævnes modstanderen ud fra spillerens eget hold
              const myTeam = [tm.team1, tm.team2].find(t => entry(rid).teams.includes(t?.name)) || ourSide
              const opponent = myTeam === tm.team1 ? tm.team2?.name : tm.team1?.name
              entry(rid).matches.push({
                id: m.id,
                date: (m.date || '').slice(0, 10),
                round: tm.details?.round ?? null,
                opponent: opponent || '',
                partner: partner || '',
                won,
                score,
              })
            })
          })
        }
        await sleep(150)
      }
    }
  }

  for (const data of byPlayer.values()) {
    data.matches.sort((a, b) => b.date.localeCompare(a.date))
    data.played = data.matches.length
    data.won = data.matches.filter(m => m.won).length
  }
  return { byPlayer, teamRows }
}

// Kommende turneringer på DPF-ranglisten, som vores spillere er meldt til.
// playerIds er Rankedin-ID → Rankedins interne spillernummer.
async function fetchTournaments(playerIds) {
  const today = new Date().toISOString().slice(0, 10)
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10) // turneringer over flere dage
  const events = new Map()
  for (const [rid, playerId] of playerIds) {
    const { Payload = [] } = await rankedin(`Player/ParticipatedEventsAsync?PlayerId=${playerId}&Language=en&Skip=0&Take=20`)
    for (const e of Payload) {
      if (e.Type !== 4 || (e.StartDate || '').slice(0, 10) < weekAgo) continue // 4 = turnering
      if (!events.has(e.Id)) events.set(e.Id, new Set())
      events.get(e.Id).add(rid)
    }
    await sleep(150)
  }

  const byPlayer = new Map()
  for (const [id, signedUp] of events) {
    const { TournamentSidebarModel: info } = await rankedin(`Tournament/GetInfoAsync?id=${id}&language=en`)
    const end = (info.EndDate || info.StartDate || '').slice(0, 10)
    if (end < today || !info.Rankings?.some(r => r.Id === DPF_RANKING_ID)) continue
    const base = {
      id,
      name: info.TournamentName.trim(),
      start: info.StartDate.slice(0, 10),
      end,
      location: info.LocationName || info.ClubName || '',
      url: `https://www.rankedin.com${info.Url}`,
    }
    const add = (rid, extra) => {
      if (!byPlayer.has(rid)) byPlayer.set(rid, [])
      byPlayer.get(rid).push({ ...base, class_name: '', partner: '', partner_rankedin_id: '', ...extra })
    }

    // Række og makker står i deltagerlisten for hver række
    const seen = new Set()
    for (const cls of info.Classes || []) {
      if (/aflyst/i.test(cls.Name)) continue
      const { Participants = [] } = await rankedin(`Tournament/GetPlayersForClassAsync?tournamentId=${id}&tournamentClassId=${cls.Id}&language=en`)
      for (const { Participant: entry } of Participants) {
        const pair = [entry?.FirstPlayer, entry?.SecondPlayer]
        pair.forEach((me, i) => {
          if (!me || !signedUp.has(me.RankedinId)) return
          seen.add(me.RankedinId)
          if (entry.HasCancelation) return
          const partner = pair[1 - i]
          add(me.RankedinId, { class_name: cls.Name.trim(), partner: partner?.Name || '', partner_rankedin_id: partner?.RankedinId || '' })
        })
      }
      await sleep(100)
    }
    // Tilmeldt, men endnu ikke placeret i en række
    signedUp.forEach(rid => { if (!seen.has(rid)) add(rid) })
  }
  return byPlayer
}

async function buildData(players) {
  const wanted = new Set(players.map(p => p.rankedin_id))
  const rankings = await fetchRankings(wanted)

  let lunar = null
  try {
    lunar = await fetchLunar(wanted)
  } catch (err) {
    console.warn('Lunar-data kunne ikke hentes, beholder de gamle:', err.message)
  }

  const rows = []
  const playerIds = new Map()
  for (const player of players) {
    const rid = player.rankedin_id
    const row = {
      player_id: player.id,
      ranking_list: null, standing: null, standing_diff: null, points: null, week: null, year: null,
      ...rankings.get(rid),
      wins_year: null,
      losses_year: null,
      updated_at: new Date().toISOString(),
    }
    try {
      const profile = await rankedin(`Player/PlayerProfileInfoAsync?rankedinId=${rid}&language=en`)
      const [w, l] = String(profile.Statistics?.WinLossDoublesCurrentYear || '0-0').split('-').map(Number)
      row.wins_year = w || 0
      row.losses_year = l || 0
      if (profile.Header?.PlayerId) playerIds.set(rid, profile.Header.PlayerId)
    } catch (err) {
      console.warn(`Ingen profil for ${rid}: ${err.message}`)
    }
    if (lunar) row.lunar = lunar.byPlayer.get(rid) || { teams: [], matches: [], played: 0, won: 0 }
    rows.push(row)
    await sleep(150)
  }

  // Turneringerne gemmes sammen med Lunar-data i kolonnen "lunar", så databasen ikke skal ændres
  if (lunar) {
    let tournaments = null
    try {
      tournaments = await fetchTournaments(playerIds)
    } catch (err) {
      console.warn('Turneringer kunne ikke hentes:', err.message)
    }
    rows.forEach((row, i) => {
      row.lunar = { ...row.lunar, tournaments: tournaments ? tournaments.get(players[i].rankedin_id) || [] : null }
    })
  }
  return { rows, teamRows: lunar?.teamRows || [] }
}

// Scriptet logger ind med sin egen bruger, så kun det kan rette ranglister og holdprogram
let token
async function accessToken(url, key) {
  const email = process.env.PADEL_SYNC_EMAIL
  const password = process.env.PADEL_SYNC_PASSWORD
  if (!email || !password) return key // før databasen er låst
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (!res.ok) throw new Error(`Login til Supabase fejlede (${res.status})`)
  return (await res.json()).access_token
}

async function supabaseRequest(path, options = {}) {
  const url = process.env.REACT_APP_SUPABASE_URL
  const key = process.env.REACT_APP_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Mangler REACT_APP_SUPABASE_URL / REACT_APP_SUPABASE_ANON_KEY')
  token ??= await accessToken(url, key)
  const res = await fetch(`${url}/rest/v1/${path}`, {
    ...options,
    headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...options.headers },
  })
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`)
  return res
}

const upsert = (table, key, rows) => supabaseRequest(`${table}?on_conflict=${key}`, {
  method: 'POST',
  headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
  body: JSON.stringify(rows),
})

async function main() {
  const dryRun = process.argv.indexOf('--dry-run')
  const players = dryRun > -1
    ? JSON.parse(readFileSync(process.argv[dryRun + 1], 'utf8'))
    : await (await supabaseRequest('players?select=id,rankedin_id&rankedin_id=not.is.null')).json()

  const clean = players
    .map(p => ({ ...p, rankedin_id: (p.rankedin_id || '').trim().toUpperCase() }))
    .filter(p => /^R\d+$/.test(p.rankedin_id))

  if (clean.length === 0) {
    console.error('Ingen spillere har et Rankedin-ID endnu.')
    return
  }

  const { rows, teamRows } = await buildData(clean)

  if (dryRun > -1) {
    console.log(JSON.stringify({ rows, teamRows }))
    return
  }

  await upsert('padel_rankedin', 'player_id', rows)
  if (teamRows.length > 0) await upsert('padel_league_teams', 'team_id', teamRows)
  console.log(`Gemte Rankedin-data for ${rows.length} spillere og ${teamRows.length} hold.`)
}

main().catch(err => {
  console.error(err.message)
  process.exit(1)
})
