// Adgang styres af rigtigt login (Supabase) og tabellen padel_roles.
// Databasen håndhæver selv reglerne — det her bestemmer kun, hvad appen viser.
import { supabase } from './supabase'

export async function fetchRoles(userId) {
  const { data } = await supabase.from('padel_roles').select('role, club_id').eq('user_id', userId)
  return data || []
}

// Samler brugerens roller. Niveauet er det højeste: admin, kaptajn, bødemester
export function buildAuth(roles, clubs) {
  const master = roles.some(r => r.role === 'master')
  const captainOf = roles.filter(r => r.role === 'captain').map(r => r.club_id)
  const fineOf = roles.filter(r => r.role === 'fine_master').map(r => r.club_id)
  const club = clubs.find(c => c.id === (captainOf[0] || fineOf[0])) || null
  const level = master ? 'master' : !club ? null : captainOf.length ? 'captain' : 'fine_master'
  return level ? { level, club: master ? null : club, captainOf, fineOf } : null
}
