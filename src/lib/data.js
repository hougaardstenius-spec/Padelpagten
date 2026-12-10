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
}

let cache = null

async function fetchData() {
  const keys = Object.keys(QUERIES)
  const results = await Promise.all(keys.map(k => QUERIES[k]()))
  const data = {}
  keys.forEach((k, i) => { data[k] = results[i].data || [] })
  if (results[keys.indexOf('players')].error) throw new Error('Kunne ikke hente spillerne')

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
