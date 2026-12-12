// Kampprogrammet fra Rankedin (Lunar Ligaen), brugt på holdsiden og kampsiden
import { supabase } from './supabase'
import { todayISO } from './helpers'

export const shortName = name => name.replace(/\s*x\s*rulo\.dk/i, '').trim()

// Kobler vores hold til holdet på Rankedin: først på navnet, ellers på hvem der spiller der
export function linkLeagueTeams(clubs, data) {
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

// Kommende programkampe, som ingen har svaret på endnu (de er ikke oprettet i appen)
export const openFixtures = (league, clubMatches) => (league?.fixtures || [])
  .filter(f => !f.played && f.date >= todayISO() && !clubMatches.some(m => m.match_date === f.date))

// En kamp fra Rankedin oprettes i appen, første gang nogen svarer på den
export async function createFromFixture(f, clubId) {
  const { data: found } = await supabase.from('matches').select('*').eq('club_id', clubId).eq('match_date', f.date)
  if (found?.length) return found[0].id
  const { data: created } = await supabase.from('matches').insert({
    title: `Lunar Ligaen${f.round ? `, runde ${f.round}` : ''}`,
    match_date: f.date, location: [f.time && `kl. ${f.time}`, f.location].filter(Boolean).join(' · ') || null,
    match_type: 'official',
    opponent: f.is_home ? f.away : f.home, voting_open: false, club_id: clubId,
  }).select().single()
  return created?.id
}
