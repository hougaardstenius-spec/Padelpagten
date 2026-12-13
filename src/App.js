import React, { useState, useEffect, useRef, createContext } from 'react'
import { HashRouter, Routes, Route, NavLink, Link, Navigate, useLocation } from 'react-router-dom'
import { supabase } from './lib/supabase'
import { fetchRoles, buildAuth } from './lib/auth'
import Home from './pages/Home'
import Cards from './pages/Cards'
import PlayerPage from './components/PlayerCard'
import Teams from './pages/Teams'
import Ranking from './pages/Ranking'
import Tournaments from './pages/Tournaments'
import Clips from './pages/Clips'
import Social from './pages/Social'
import More from './pages/More'
import Matches from './pages/Matches'
import Vote from './pages/Vote'
import Stats from './pages/Stats'
import Fines from './pages/Fines'
import Admin from './pages/Admin'
import { TeamPills } from './components/ui'
import './App.css'

export const AppContext = createContext({})

const NAV = [
  { to: '/truppen', label: 'Truppen', also: ['/spiller'] },
  { to: '/hold', label: 'Hold' },
  { to: '/kampe', label: 'Kampe' },
  { to: '/rangliste', label: 'Rangliste' },
  { to: '/turneringer', label: 'Turneringer' },
  { to: '/klip', label: 'Klip' },
  { to: '/socialt', label: 'Socialt' },
  { to: '/boder', label: 'Bødekassen' },
  { to: '/mere', label: 'Mere', also: ['/afstemning', '/statistik', '/admin'] },
]

function Nav() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => { setOpen(false) }, [pathname])

  // Luk menuen ved tryk udenfor eller Escape
  useEffect(() => {
    if (!open) return
    const onPointer = e => { if (!ref.current.contains(e.target)) setOpen(false) }
    const onKey = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="nav-drop" ref={ref}>
      <button type="button" className="nav-btn" aria-expanded={open} aria-controls="hovedmenu" onClick={() => setOpen(o => !o)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d={open ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'} />
        </svg>
        Menu
      </button>
      {open && (
        <nav id="hovedmenu" className="nav-list" aria-label="Hovedmenu">
          {NAV.map(item => {
            const alsoActive = item.also?.some(p => pathname.startsWith(p))
            return (
              <NavLink key={item.to} to={item.to} onClick={() => setOpen(false)}
                className={({ isActive }) => (isActive || alsoActive ? 'active' : '')}>
                {item.label}
              </NavLink>
            )
          })}
        </nav>
      )}
    </div>
  )
}

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

// De ældre sider vises i en smal spalte
const narrow = (page, withTeams) => (
  <div className="narrow">
    {withTeams && <div style={{ marginBottom: 18 }}><TeamPills /></div>}
    {page}
  </div>
)

export default function App() {
  const [selectedClub, setSelectedClub] = useState(null) // null = alle hold
  const [clubs, setClubs] = useState([])
  const [session, setSession] = useState(null)
  const [roles, setRoles] = useState([])
  const auth = buildAuth(roles, clubs)
  const userId = session?.user?.id

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: listener } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!userId) { setRoles([]); return }
    fetchRoles(userId).then(setRoles)
  }, [userId])

  useEffect(() => {
    supabase.from('clubs').select('*').order('sort_order').then(({ data }) => {
      setClubs((data || []).filter(c => c.active !== false)) // skjulte hold vises ikke
    })
  }, [])

  const logout = () => supabase.auth.signOut()

  return (
    <AppContext.Provider value={{ clubs, selectedClub, setSelectedClub, auth, session, logout }}>
      <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ScrollToTop />
        <div className="app">
          <header className="topbar">
            <Link to="/" className="brand">
              <img src={`${process.env.PUBLIC_URL}/logo.png`} alt="" />
              <span className="h">PADEL<em>PAGTEN</em></span>
            </Link>
            <Nav />
          </header>

          <main className="main">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/truppen" element={<Cards />} />
              <Route path="/spiller/:id" element={<PlayerPage />} />
              <Route path="/hold" element={<Teams />} />
              <Route path="/rangliste" element={<Ranking />} />
              <Route path="/turneringer" element={<Tournaments />} />
              <Route path="/klip" element={<Clips />} />
              <Route path="/socialt" element={<Social />} />
              {/* Holdudtagelsen foregår nu på kampene. Gamle links sendes derhen */}
              <Route path="/udtagelse" element={<Navigate to="/kampe" replace />} />
              <Route path="/mere" element={<More />} />
              <Route path="/kampe" element={narrow(<Matches />)} />
              <Route path="/afstemning" element={narrow(<Vote />)} />
              <Route path="/statistik" element={narrow(<Stats />, true)} />
              <Route path="/boder" element={narrow(<Fines />, true)} />
              <Route path="/admin" element={narrow(<Admin />)} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      </HashRouter>
    </AppContext.Provider>
  )
}
