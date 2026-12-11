// Højdepunkter og bloopers. Videoerne ligger på fx YouTube — her gemmes kun linket.
import React, { useState } from 'react'
import { useData } from '../lib/data'
import { supabase } from '../lib/supabase'
import { useToast } from '../hooks/useToast'
import { Pills, Loading } from '../components/ui'
import ClipList, { MeSelect, useMe } from '../components/ClipList'

const EMPTY = { url: '', title: '', kind: 'highlight', player_ids: [] }

export default function Clips() {
  const { data, error, reload } = useData()
  const [me, setMe] = useMe(data)
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState('new')
  const [form, setForm] = useState(null) // null = formularen er lukket
  const [saving, setSaving] = useState(false)
  const { showToast, ToastEl } = useToast()
  if (!data) return <Loading error={error} />

  const set = (key, value) => setForm(f => ({ ...f, [key]: value }))
  const togglePlayer = id => set('player_ids',
    form.player_ids.includes(id) ? form.player_ids.filter(p => p !== id) : [...form.player_ids, id])

  const save = async e => {
    e.preventDefault()
    const raw = form.url.trim()
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
    if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url)) { showToast('Indsæt et gyldigt link'); return }
    if (!form.title.trim()) { showToast('Giv klippet en titel'); return }
    setSaving(true)
    const { error: saveError } = await supabase.from('padel_clips')
      .insert({ url, title: form.title.trim(), kind: form.kind, player_ids: form.player_ids, added_by: me || null })
    setSaving(false)
    if (saveError) { showToast('Kunne ikke gemme — prøv igen'); return }
    setForm(null)
    setFilter('all')
    setSort('new')
    await reload()
    showToast('Klippet er delt!')
  }

  const likeCount = id => data.clipLikes.filter(l => l.clip_id === id).length
  const clips = data.clips
    .filter(c => filter === 'all' || c.kind === filter)
    .sort((a, b) => (sort === 'top' ? likeCount(b.id) - likeCount(a.id) : 0) ||
      String(b.created_at).localeCompare(String(a.created_at)))

  return (
    <div className="narrow clips-page">
      <h1 className="title h">Vores <em>klip</em></h1>
      <p className="muted" style={{ margin: '10px 0 16px' }}>Højdepunkter og bloopers fra banen.</p>

      {!data.clipsReady ? (
        <p className="muted">Klip er ikke sat op endnu. Kør filen <b>supabase-klip.sql</b> i Supabase.</p>
      ) : (
        <>
          <MeSelect data={data} me={me} onChange={setMe} />

          {!form && (
            <button type="button" className="clip-add" onClick={() => setForm(EMPTY)}>+ Tilføj klip</button>
          )}

          {form && (
            <form className="card clip-form" onSubmit={save}>
              <label>
                Link til videoen
                <input type="url" inputMode="url" value={form.url} onChange={e => set('url', e.target.value)}
                  placeholder="https://youtu.be/..." required />
              </label>
              <label>
                Titel
                <input type="text" value={form.title} onChange={e => set('title', e.target.value)}
                  placeholder="fx Michaels vinder bag ryggen" maxLength={80} required />
              </label>
              <Pills label="Vælg type" value={form.kind} onChange={v => set('kind', v)}
                options={[{ value: 'highlight', label: 'Højdepunkt' }, { value: 'blooper', label: 'Blooper' }]} />
              <fieldset>
                <legend>Hvem er med?</legend>
                <div className="pills">
                  {data.players.map(p => (
                    <button type="button" key={p.id} className={`pill${form.player_ids.includes(p.id) ? ' on' : ''}`}
                      aria-pressed={form.player_ids.includes(p.id)} onClick={() => togglePlayer(p.id)}>
                      {p.name}
                    </button>
                  ))}
                </div>
              </fieldset>
              <p className="muted small">
                Tip: Læg videoen på YouTube som "ikke-offentlig", så kan den afspilles her. Andre links, fx fra Matchi, åbner i en ny fane.
              </p>
              <div className="clip-actions">
                <button type="submit" className="clip-add" disabled={saving}>{saving ? 'Gemmer...' : 'Del klippet'}</button>
                <button type="button" className="clip-btn" onClick={() => setForm(null)}>Annuller</button>
              </div>
            </form>
          )}

          <div className="clip-filters">
            <Pills label="Vælg type" value={filter} onChange={setFilter}
              options={[{ value: 'all', label: 'Alle' }, { value: 'highlight', label: 'Højdepunkter' }, { value: 'blooper', label: 'Bloopers' }]} />
            <Pills label="Sortering" value={sort} onChange={setSort}
              options={[{ value: 'new', label: 'Nyeste' }, { value: 'top', label: 'Flest likes' }]} />
          </div>

          {clips.length === 0
            ? <p className="muted">Ingen klip endnu. Del det første!</p>
            : <ClipList clips={clips} data={data} reload={reload} me={me} />}
        </>
      )}
      {ToastEl}
    </div>
  )
}
