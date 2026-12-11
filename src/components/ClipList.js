// Viser klip med afspiller, likes og deling. Bruges på klipsiden og spillersiden.
import React, { useState, useContext } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useToast } from '../hooks/useToast'
import { AppContext } from '../App'
import { shortDate } from '../lib/helpers'

export const KIND_LABELS = { highlight: 'Højdepunkt', blooper: 'Blooper' }

const youtubeId = url =>
  /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/.exec(url || '')?.[1] || null

// Kun almindelige weblinks må blive til noget, man kan trykke på
const isWebLink = url => /^https?:\/\//i.test(url || '')

const firstName = player => player.name.split(' ')[0]

// "Hvem er du?" huskes på telefonen (samme valg som ved tilmelding på holdsiden)
export function useMe(data) {
  const [me, setMe] = useState(() => localStorage.getItem('padel_me') || '')
  const choose = id => {
    localStorage.setItem('padel_me', id)
    setMe(id)
  }
  return [data?.playerById[me] ? me : '', choose]
}

export function MeSelect({ data, me, onChange }) {
  return (
    <label className="me-select">
      Hvem er du?
      <select value={me} onChange={e => onChange(e.target.value)}>
        <option value="">Vælg dit navn</option>
        {data.players.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </label>
  )
}

function Video({ url, title }) {
  const [playing, setPlaying] = useState(false)
  const id = youtubeId(url)
  if (!id) {
    if (!isWebLink(url)) return null
    return (
      <a className="clip-external" href={url} target="_blank" rel="noreferrer">
        <span aria-hidden="true">▶</span> Se klippet ↗
      </a>
    )
  }
  const shorts = url.includes('/shorts/')
  return (
    <div className={`clip-video${shorts ? ' tall' : ''}`}>
      {playing ? (
        <iframe src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1`} title={title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin" />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} aria-label={`Afspil ${title}`}>
          <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" />
          <span aria-hidden="true">▶</span>
        </button>
      )}
    </div>
  )
}

export default function ClipList({ clips, data, reload, me }) {
  const { auth } = useContext(AppContext)
  const [pending, setPending] = useState({}) // klip-id → liket, mens der gemmes
  const { showToast, ToastEl } = useToast()
  const isAdmin = auth?.level === 'master' || auth?.level === 'captain'

  const toggleLike = async (clipId, liked) => {
    if (!me) { showToast('Vælg dit navn under "Hvem er du?" først'); return }
    setPending(p => ({ ...p, [clipId]: !liked }))
    const { error } = liked
      ? await supabase.from('padel_clip_likes').delete().eq('clip_id', clipId).eq('player_id', me)
      : await supabase.from('padel_clip_likes').upsert({ clip_id: clipId, player_id: me }, { onConflict: 'clip_id,player_id' })
    if (error) showToast('Kunne ikke gemme — prøv igen')
    await reload()
    setPending(p => { const next = { ...p }; delete next[clipId]; return next })
  }

  const share = async clip => {
    if (navigator.share) {
      navigator.share({ title: clip.title, url: clip.url }).catch(() => {})
    } else {
      await navigator.clipboard.writeText(`${clip.title}\n${clip.url}`)
      showToast('Link kopieret!')
    }
  }

  const remove = async clip => {
    if (!window.confirm(`Slet klippet "${clip.title}"?`)) return
    const { error } = await supabase.from('padel_clips').delete().eq('id', clip.id)
    if (error) showToast('Kunne ikke slette — prøv igen')
    await reload()
  }

  return (
    <div className="clip-list">
      {clips.map(clip => {
        const likes = data.clipLikes.filter(l => l.clip_id === clip.id && data.playerById[l.player_id])
        const others = likes.filter(l => l.player_id !== me)
        const liked = pending[clip.id] ?? likes.some(l => l.player_id === me)
        const count = others.length + (liked ? 1 : 0)
        const likers = [...(liked ? ['dig'] : []), ...others.map(l => firstName(data.playerById[l.player_id]))]
        const inClip = (clip.player_ids || []).map(id => data.playerById[id]).filter(Boolean)
        return (
          <article key={clip.id} className="card clip">
            <Video url={clip.url} title={clip.title} />
            <div className="clip-body">
              <span className={`clip-kind ${clip.kind}`}>{KIND_LABELS[clip.kind]}</span>
              <h2>{clip.title}</h2>
              <p className="muted small">
                {inClip.map((p, i) => (
                  <React.Fragment key={p.id}>
                    {i > 0 && ', '}
                    <Link to={`/spiller/${p.id}`}>{p.name}</Link>
                  </React.Fragment>
                ))}
                {inClip.length > 0 && ' · '}
                {shortDate(String(clip.created_at).slice(0, 10))}
              </p>
              <div className="clip-actions">
                <button type="button" className={`like${liked ? ' on' : ''}`} aria-pressed={liked}
                  aria-label={`Like, ${count} i alt`} disabled={clip.id in pending}
                  onClick={() => toggleLike(clip.id, liked)}>
                  <span aria-hidden="true">{liked ? '♥' : '♡'}</span> {count}
                </button>
                {isWebLink(clip.url) && <button type="button" className="clip-btn" onClick={() => share(clip)}>Del</button>}
                {(isAdmin || (me && clip.added_by === me)) && (
                  <button type="button" className="clip-btn danger" onClick={() => remove(clip)}>Slet</button>
                )}
              </div>
              {likers.length > 0 && (
                <p className="muted small">
                  Liket af {likers.slice(0, 3).join(', ')}{likers.length > 3 ? ` og ${likers.length - 3} mere` : ''}
                </p>
              )}
            </div>
          </article>
        )
      })}
      {ToastEl}
    </div>
  )
}
