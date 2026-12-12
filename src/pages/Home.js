// Forsiden: manifestet
import React from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../lib/data'
import { InternalClimber } from '../components/ui'

export default function Home() {
  const { data } = useData()
  const climber = data?.rankedin
    .filter(r => r.standing_diff > 0 && data.playerById[r.player_id])
    .sort((a, b) => b.standing_diff - a.standing_diff)[0]

  return (
    <div className="narrow">
      <section className="hero home-hero">
        <img src={`${process.env.PUBLIC_URL}/logo.png`} alt="Padelpagtens logo" />
        <h1 className="h">PADEL<em>PAGTEN</em></h1>
        <p className="home-lead">Spil for at vinde. Vær den makker, andre har lyst til at spille med.</p>
      </section>

      <article className="manifest">
        <p>
          Når vi går på banen, vil vi vinde. Vi jagter den svære bold, tør gå efter pointet og beder om en omkamp,
          når vi taber. Og når vores makker brænder på matchbold, er vi de første til at række hånden frem:
          Kom, vi tager den næste.
        </p>
        <p>
          Det samme gælder uden for banen. Vi hepper på de andre hold. Vi spørger den nye, om de vil spille med.
          Og vi bliver gerne lidt længere, selv om det ikke længere er vores kamp.
        </p>
        <p>
          Vi har tre hold i Lunar Ligaen. Der kan komme flere til. Det vigtige er, at vi stadig er dem, der lægger
          mærke til, hvem der mangler en makker.
        </p>
        <p>
          Du skal ikke bevise noget for at høre til. Du skal have lyst til at give noget til dem, du spiller med.
        </p>
        <p className="manifest-pledge h">
          Det lover vi dig. Det er det, vi beder om til gengæld. <em>Det er Padelpagten.</em>
        </p>
      </article>

      <div className="home-actions">
        <Link to="/truppen" className="btn-primary">Mød truppen</Link>
        <Link to="/hold" className="btn-line">Se holdene</Link>
      </div>

      {climber && (
        <Link to={`/spiller/${climber.player_id}`} className="gold-banner" style={{ marginTop: 28 }}>
          <span className="big h">▲{climber.standing_diff}</span>
          <span>
            <span className="label">Ugens højdespringer, DPF · uge {climber.week}</span>
            <span className="name h">{data.playerById[climber.player_id].name}</span>
            <span className="small">Nu nr. {climber.standing} på DPF's rangliste</span>
          </span>
        </Link>
      )}
      {data && <InternalClimber data={data} style={{ marginTop: climber ? 12 : 28 }} />}
    </div>
  )
}
