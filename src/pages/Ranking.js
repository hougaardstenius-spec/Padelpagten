// Intern rangliste (pr. kvartal), DPF's nationale rangliste og afstemningsresultater
import React, { useState, useContext } from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../lib/data'
import { useToast } from '../hooks/useToast'
import { AppContext } from '../App'
import { APP_URL, computeRanking, quarterOf, quartersWithMatches, todayISO } from '../lib/helpers'
import { Pills, TeamPills, Loading, InternalClimber } from '../components/ui'

const AWARD_CATS = [
  { value: 'spiller', label: '⭐ Dagens spiller' },
  { value: 'detalje', label: '✨ Dagens detalje' },
  { value: 'flop', label: '😞 Dagens flop' },
  { value: 'bommert', label: '🤦 Dagens bommert' },
]

export default function Ranking() {
  const { data, error } = useData()
  const { selectedClub } = useContext(AppContext)
  const thisQuarter = quarterOf(todayISO())
  const [tab, setTab] = useState('points')
  const [quarterKey, setQuarterKey] = useState(thisQuarter.key)
  const [award, setAward] = useState('spiller')
  const { showToast, ToastEl } = useToast()
  if (!data) return <Loading error={error} />

  const visible = id => data.playerById[id] &&
    (!selectedClub || data.clubPlayers.some(cp => cp.club_id === selectedClub && cp.player_id === id))
  const quarters = quartersWithMatches(data)
  const quarter = quarters.find(q => q.key === quarterKey) || thisQuarter
  const isCurrent = quarter.key === thisQuarter.key
  const rows = computeRanking(data, quarter.key).filter(r => visible(r.player_id))

  const counts = {}
  data.awards.filter(a => a.award_type === award && visible(a.player_id)).forEach(a => {
    counts[a.player_id] = (counts[a.player_id] || 0) + 1
  })
  const awardRows = Object.entries(counts).sort((a, b) => b[1] - a[1])

  // Herre- og dameranglisten er hver for sig, så placeringerne kan ikke blandes
  const national = data.rankedin.filter(r => r.standing && visible(r.player_id))
  const nationalLists = [['herrer', 'Herrer'], ['damer', 'Damer']]
    .map(([key, title]) => ({ title, rows: national.filter(r => r.ranking_list === key).sort((a, b) => a.standing - b.standing) }))
    .filter(l => l.rows.length > 0)
  const week = Math.max(0, ...national.map(r => r.week || 0))
  const unranked = data.players.filter(p => visible(p.id) && !data.rankedinByPlayer[p.id]?.standing)

  const share = () => {
    const top = rows.slice(0, 3).map((r, i) => `${i + 1}. ${data.playerById[r.player_id].name} - ${r.points} point (${r.wins}V ${r.losses}T)`)
    navigator.clipboard.writeText([`Ranglisten, ${quarter.label}`, '', ...top, '', 'Se hele ranglisten:', `${APP_URL}#/rangliste`].join('\n'))
    showToast('Besked kopieret!')
  }

  return (
    <div className="narrow">
      <h1 className="title h">{tab === 'dpf' ? 'National' : 'Intern'} <em>rangliste</em></h1>
      <p className="muted" style={{ margin: '10px 0 16px' }}>
        {tab === 'awards' ? 'Alle afstemninger'
          : tab === 'dpf' ? `Vores placeringer hos Dansk Padel Forbund${week ? ` · uge ${week}` : ''}`
          : isCurrent ? `${quarter.label} · slutter ${quarter.end} · nr. 1 får kvartalstrofæet`
          : `${quarter.label} · afsluttet`}
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
        <Pills label="Vælg visning" value={tab} onChange={setTab}
          options={[{ value: 'points', label: 'Interne point' }, { value: 'dpf', label: 'DPF-ranglisten' }, { value: 'awards', label: 'Afstemninger' }]} />
        <TeamPills />
        {tab === 'points' && quarters.length > 1 && (
          <Pills label="Vælg kvartal" value={quarter.key} onChange={setQuarterKey}
            options={quarters.map(q => ({ value: q.key, label: q.label }))} />
        )}
        {tab === 'awards' && <Pills label="Vælg kategori" value={award} onChange={setAward} options={AWARD_CATS} />}
      </div>

      {tab === 'points' && isCurrent && <InternalClimber data={data} visible={visible} style={{ marginBottom: 14 }} />}

      {tab === 'points' && (rows.length === 0 ? (
        <p className="muted">Ingen kampe spillet i dette kvartal endnu. Indtast resultater under <Link to="/kampe">Kampe</Link>.</p>
      ) : (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th scope="col">#</th><th scope="col" className="left">Spiller</th><th scope="col">Kampe</th><th scope="col">V–T</th><th scope="col">Point</th></tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.player_id} className={i === 0 ? 'lead' : ''}>
                    <td><b>{i + 1}</b></td>
                    <td className="left"><Link to={`/spiller/${r.player_id}`}>{data.playerById[r.player_id].name}</Link></td>
                    <td>{r.wins + r.losses}</td>
                    <td>{r.wins}–{r.losses}</td>
                    <td><b>{r.points}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="btn-line" onClick={share} style={{ marginTop: 12 }}>Kopiér top 3</button>
        </>
      ))}

      {tab === 'points' && (
        <p className="muted small" style={{ marginTop: 14 }}>
          Sejr giver 3 point plus bonus for klare sæt, og holdkampe tæller dobbelt. Ranglisten starter forfra hvert kvartal.
        </p>
      )}

      {tab === 'dpf' && (nationalLists.length === 0 ? (
        <p className="muted">Placeringerne hentes fra Rankedin en gang i døgnet. Der er ikke hentet noget endnu.</p>
      ) : (
        <>
          {nationalLists.map(list => (
            <section key={list.title} style={{ marginBottom: 22 }}>
              {nationalLists.length > 1 && <h2 className="section-title h gold" style={{ marginTop: 0 }}>{list.title}</h2>}
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr><th scope="col">#</th><th scope="col" className="left">Spiller</th><th scope="col">I Danmark</th><th scope="col">Ugen</th><th scope="col">Point</th></tr>
                  </thead>
                  <tbody>
                    {list.rows.map((r, i) => (
                      <tr key={r.player_id} className={i === 0 ? 'lead' : ''}>
                        <td><b>{i + 1}</b></td>
                        <td className="left"><Link to={`/spiller/${r.player_id}`}>{data.playerById[r.player_id].name}</Link></td>
                        <td><b>nr. {r.standing.toLocaleString('da-DK')}</b></td>
                        <td className={r.standing_diff > 0 ? 'gold' : 'muted'} style={{ whiteSpace: 'nowrap' }}>
                          {r.standing_diff > 0 ? `▲ ${r.standing_diff}` : r.standing_diff < 0 ? `▼ ${-r.standing_diff}` : '–'}
                        </td>
                        <td>{r.points != null ? Math.round(r.points).toLocaleString('da-DK') : '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
          {unranked.length > 0 && <p className="muted small">Ikke på ranglisten: {unranked.map(p => p.name).join(', ')}</p>}
          <p className="muted small" style={{ marginTop: 8 }}>▲ betyder, at spilleren er rykket op siden sidste uge. Hentes fra Rankedin.</p>
        </>
      ))}

      {tab === 'awards' && (awardRows.length === 0 ? (
        <p className="muted">Ingen stemmer endnu.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th scope="col">#</th><th scope="col" className="left">Spiller</th><th scope="col">Antal</th></tr></thead>
            <tbody>
              {awardRows.map(([id, count], i) => (
                <tr key={id} className={i === 0 ? 'lead' : ''}>
                  <td><b>{i + 1}</b></td>
                  <td className="left"><Link to={`/spiller/${id}`}>{data.playerById[id].name}</Link></td>
                  <td><b>{count}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {ToastEl}
    </div>
  )
}
