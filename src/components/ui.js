// Fælles komponenter
import React, { useContext } from 'react'
import { AppContext } from '../App'

export function Pills({ options, value, onChange, label }) {
  return (
    <div className="pills" role="group" aria-label={label}>
      {options.map(o => (
        <button type="button" key={String(o.value)} className={`pill${value === o.value ? ' on' : ''}`}
          aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function TeamPills() {
  const { clubs, selectedClub, setSelectedClub } = useContext(AppContext)
  return (
    <Pills label="Vælg hold" value={selectedClub} onChange={setSelectedClub}
      options={[{ value: null, label: 'Alle hold' }, ...clubs.map(c => ({ value: c.id, label: c.name.replace(/^Padelpagten /, 'Hold ') }))]} />
  )
}

export function Avatar({ player, size = 40 }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.34 }}>
      {player?.avatar_url
        ? <img src={player.avatar_url} alt="" />
        : player?.initials}
    </span>
  )
}

export function TrophyIcon({ size = 42 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M8 21h8M12 15v6M7 3h10v7a5 5 0 0 1-10 0zM17 5h3c0 3-1 5-3.5 5M7 5H4c0 3 1 5 3.5 5" />
    </svg>
  )
}

export function Loading({ error }) {
  return <div className="loading" role="status">{error || 'Henter...'}</div>
}
