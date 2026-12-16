// Fælles dataindlæsning
import { useState, useEffect, useCallback } from 'react'
import { supabase } from './supabase'

const QUERIES = {
  players: () => supabase.from('players').select('*').order('name'),
  stats: () => supabase.from('player_stats').select('*'),
  clubPlayers: () => supabase.from('club_players').select('*'),
  matches: () => supabase.from('matches').select('*').order('match_date', { ascending: false }),
  matchPlayers: () => supabase.from('match_players').select('*'),
  partnerStats: () => supabase.from('partner_stats').select('*'),
  awards: () => supabase.from('awards').select('player_id, award_type'),
  // Nye tabeller (supabase-redesign.sql). Mangler de, vises siderne bare uden de data.
  rankedin: () => supabase.from('padel_rankedin').select('*'),
  leagueTeams: () => supabase.from('padel_league_teams').select('*'),
  events: () => supabase.from('padel_social_events').select('*').order('event_date', { ascending: false }),
  attendance: () => supabase.from('padel_social_attendance').select('*'),
  trophies: () => supabase.from('padel_trophies').select('*').order('awarded_on', { ascending: false }),
  // supabase-klip.sql
  clips: () => supabase.from('padel_clips').select('*').order('created_at', { ascending: false }),
  clipLikes: () => supabase.from('padel_clip_likes').select('*'),
}

// Spillerkort i public/avatars, navngivet efter Rankedin-ID.
// Nyt billede: læg <ID>.webp og <ID>-face.webp i mappen og tilføj ID'et her.
const CARD_IDS = [
  'R000142565', 'R000269356', 'R000080838', 'R000195706', 'R000080329', 'R000211702',
  'R000228529', 'R000217042', 'R000132800', 'R000184651', 'R000195107', 'R000171986',
  'R000180140', 'R000190046', 'R000204107', 'R000185032', 'R000228610', 'R000132758',
  'R000109985', 'R000127747', 'R000204810',
]

// Spillere uden registreret Rankedin-ID findes på navnet
const CARD_NAMES = [[/kynde/i, 'simon-kynde'], [/sine nørby/i, 'sine-noerby']]

export function withCard(player) {
  const file = CARD_IDS.includes(player.rankedin_id)
    ? player.rankedin_id
    : CARD_NAMES.find(([name]) => name.test(player.name || ''))?.[1]
  if (!file) return player
  const base = `${process.env.PUBLIC_URL}/avatars/${file}`
  return { ...player, card_url: `${base}.webp`, avatar_url: `${base}-face.webp` }
}

let cache = null

async function fetchData() {
  const keys = Object.keys(QUERIES)
  const results = await Promise.all(keys.map(k => QUERIES[k]()))
  const data = {}
  keys.forEach((k, i) => { data[k] = results[i].data || [] })
  if (results[keys.indexOf('players')].error) throw new Error('Kunne ikke hente spillerne')

  data.clipsReady = !results[keys.indexOf('clips')].error
  data.players = data.players.map(withCard)
  data.statsByPlayer = Object.fromEntries(data.stats.map(s => [s.player_id, s]))
  data.rankedinByPlayer = Object.fromEntries(data.rankedin.map(r => [r.player_id, r]))
  data.playerById = Object.fromEntries(data.players.map(p => [p.id, p]))
  return data
}

export function useData() {
  const [data, setData] = useState(cache)
  const [error, setError] = useState(null)

  const reload = useCallback(async () => {
    try {
      cache = await fetchData()
      setData(cache)
      setError(null)
    } catch (err) {
      setError(err.message)
    }
  }, [])

  useEffect(() => { reload() }, [reload])

  return { data, error, reload }
}
