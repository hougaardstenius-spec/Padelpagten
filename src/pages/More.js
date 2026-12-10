// Mere-menuen
import React from 'react'
import { Link } from 'react-router-dom'

const LINKS = [
  { to: '/kampe', title: 'Kampe og resultater', text: 'Kampprogram, indtastning af resultater, kalender' },
  { to: '/afstemning', title: 'Afstemning', text: 'Dagens spiller, detalje, flop og bommert' },
  { to: '/statistik', title: 'Statistik', text: 'Tabel over de officielle holdkampe' },
  { to: '/boder', title: 'Bødekassen', text: 'Oversigt og registrering af bøder' },
  { to: '/admin', title: 'Admin', text: 'Spillere, ratings, arrangementer og trofæer' },
]

export default function More() {
  return (
    <div className="narrow">
      <h1 className="title h" style={{ marginBottom: 18 }}>Mere</h1>
      <div className="menu">
        {LINKS.map(l => (
          <Link key={l.to} to={l.to} className="card">
            <strong>{l.title}</strong>{l.text}
          </Link>
        ))}
      </div>
    </div>
  )
}
