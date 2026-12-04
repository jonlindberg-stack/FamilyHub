import { Link } from 'react-router-dom'
import { ThemeToggle } from '../theme/ThemeToggle'
import './landing.css'

const upcomingFeatures = [
  { number: '02', title: 'Familjens kalender', text: 'Planer och tider på ett ställe.' },
  { number: '03', title: 'Uppgifter och ansvar', text: 'Gör vardagens små saker tydliga för alla.' },
  { number: '04', title: 'Recept och måltider', text: 'En gemensam plats för idéer och planering.' },
  { number: '05', title: 'Hemmet och rutiner', text: 'Återkommande sysslor som blir lättare att dela.' },
  { number: '06', title: 'Smarta påminnelser', text: 'Hjälp att komma ihåg det som annars hamnar i huvudet.' },
]

export function LandingPage() {
  return <main className="landing-page">
    <header className="landing-header">
      <Link className="landing-brand" to="/" aria-label="FamilyHub, startsida">
        <img src="/familyhub-icon-512.png" alt="" />
        <span>family<span>hub</span></span>
      </Link>
      <nav className="landing-nav" aria-label="Huvudnavigation">
        <a href="#funktioner">Funktioner</a>
        <Link className="landing-login" to="/login">Logga in</Link>
        <ThemeToggle />
        <Link className="button button-dark landing-nav-cta" to="/signup">Kom igång <span aria-hidden="true">↗</span></Link>
      </nav>
    </header>

    <section className="landing-hero">
      <div className="landing-hero-copy">
        <span className="landing-eyebrow"><i/> FAMILJENS VARDAG, SAMLAD</span>
        <h1>Familjelivet.<br/><span>Lite mer samlat.</span></h1>
        <p>Planering, uppgifter, inköp och allt däremellan – tillsammans på ett ställe som hela familjen kan använda.</p>
        <div className="landing-hero-actions">
          <Link className="button button-dark" to="/signup">Kom igång <span aria-hidden="true">↗</span></Link>
          <Link className="landing-secondary-link" to="/login">Jag har redan ett konto <span aria-hidden="true">→</span></Link>
        </div>
        <div className="landing-proof"><span className="landing-proof-icon" aria-hidden="true">✓</span><span>En gemensam plats.<br/><b>För det liv ni faktiskt lever.</b></span></div>
      </div>

      <div className="landing-visual-wrap" aria-label="Illustrativ förhandsvisning av FamilyHub">
        <div className="landing-visual-glow"/>
        <div className="landing-visual-note"><span className="landing-note-dot"/> EN GLIMT AV FAMILYHUB</div>
        <div className="landing-product-preview">
          <div className="preview-topbar">
            <div className="preview-brand"><img src="/familyhub-icon-192.png" alt=""/><b>family<span>hub</span></b></div>
            <span className="preview-date">IDAG · TORSDAG</span>
            <span className="preview-avatar" aria-hidden="true">J</span>
          </div>
          <div className="preview-content">
            <div className="preview-welcome"><span>FAMILJENS ÖVERSIKT</span><b>Vardagen, lite mer samlad.</b></div>
            <div className="preview-summary">
              <div><i className="preview-summary-icon preview-blue">↗</i><small>PLANERING</small><b>På ett ställe</b></div>
              <div><i className="preview-summary-icon preview-teal">✓</i><small>TILLSAMMANS</small><b>Delat ansvar</b></div>
              <div><i className="preview-summary-icon preview-lilac">▤</i><small>INKÖP</small><b>En gemensam lista</b></div>
            </div>
            <div className="preview-panels">
              <div className="preview-panel preview-list-panel">
                <div className="preview-panel-title"><span>Inköpslista</span><small>DEMO</small></div>
                <div className="preview-item"><i/> Frukt och grönt <b>03</b></div>
                <div className="preview-item"><i/> Mjölk <b>01</b></div>
                <div className="preview-item preview-item-done"><i>✓</i> Bröd <b>klart</b></div>
              </div>
              <div className="preview-panel preview-plan-panel">
                <div className="preview-panel-title"><span>Dagens plan</span><small>EXEMPEL</small></div>
                <div className="preview-plan-entry"><i/> <span><b>Eftermiddag</b><small>Plats för familjens planer</small></span></div>
                <div className="preview-plan-line"/>
                <div className="preview-plan-entry preview-plan-muted"><i/> <span><b>En stund tillsammans</b><small>En lugnare vardag börjar här</small></span></div>
              </div>
            </div>
          </div>
          <div className="preview-caption"><span>Illustrativ produktvy</span><span>·</span><span>Inte live-data</span></div>
        </div>
        <div className="landing-float-tag"><span>01</span><b>Börja med det<br/>som behövs idag.</b></div>
      </div>
    </section>

    <section className="landing-friction" aria-labelledby="landing-friction-title">
      <div className="landing-section-label">KÄNNS DET IGEN?</div>
      <div className="landing-friction-copy">
        <h2 id="landing-friction-title">Vardagslogistiken<br/>bor lite överallt.</h2>
        <p>En kalender här. Inköpslistan i en chatt. Uppgifterna i huvudet. FamilyHub samlar familjens gemensamma vardag – så det blir enklare att se vad som händer och vad som behövs.</p>
      </div>
      <div className="landing-scatter" aria-hidden="true">
        <span className="scatter-chip scatter-calendar"><i>12</i> Kalender</span>
        <span className="scatter-chip scatter-message">“Kan du handla?”</span>
        <span className="scatter-chip scatter-list"><i>✓</i> Inköpslista</span>
        <span className="scatter-chip scatter-thought">Kom ihåg allt</span>
        <span className="scatter-center"><img src="/familyhub-icon-192.png" alt=""/></span>
      </div>
    </section>

    <section className="landing-features" id="funktioner" aria-labelledby="landing-features-title">
      <div className="landing-features-heading">
        <div><div className="landing-section-label">EN GEMENSAM PLATS</div><h2 id="landing-features-title">Mer överblick.<br/><span>Mindre att hålla i huvudet.</span></h2></div>
        <p>FamilyHub växer med familjens behov. Här är det som finns att använda idag – och det vi bygger vidare på.</p>
      </div>
      <article className="landing-feature-live">
        <div className="feature-live-icon" aria-hidden="true">⌑</div>
        <div className="feature-live-copy"><span className="feature-status feature-status-live"><i/> FINNS IDAG</span><h3>En inköpslista för hela familjen.</h3><p>Lägg till, bocka av och håll koll tillsammans. Ändringar synkas mellan familjemedlemmar.</p></div>
        <div className="feature-live-art" aria-hidden="true"><span>Mjölk <b>✓</b></span><span>Frukt <b>02</b></span><span>Bröd <b>+</b></span></div>
      </article>
      <div className="landing-feature-grid">
        {upcomingFeatures.map(feature => <article className="landing-feature-upcoming" key={feature.number}>
          <span className="feature-number">{feature.number}</span>
          <span className="feature-status feature-status-upcoming">PÅ VÄG</span>
          <h3>{feature.title}</h3>
          <p>{feature.text}</p>
        </article>)}
      </div>
      <p className="landing-feature-disclaimer">Funktioner märkta ”På väg” är ännu inte tillgängliga. Vi visar dem här som en del av FamilyHubs riktning.</p>
    </section>

    <section className="landing-closing">
      <div className="closing-orbit closing-orbit-one"/><div className="closing-orbit closing-orbit-two"/>
      <span className="landing-eyebrow"><i/> EN SAK MINDRE ATT HÅLLA REDA PÅ</span>
      <h2>Mindre vardagslogistik.<br/><span>Mer familjeliv.</span></h2>
      <p>Börja samla familjens vardag på ett ställe.</p>
      <Link className="button button-light landing-closing-cta" to="/signup">Skapa konto <span aria-hidden="true">↗</span></Link>
    </section>

    <footer className="landing-footer">
      <Link className="landing-brand" to="/" aria-label="FamilyHub, startsida"><img src="/familyhub-icon-512.png" alt=""/><span>family<span>hub</span></span></Link>
      <span>För familjens vardag.</span>
      <div><Link to="/signup">Skapa konto</Link><Link to="/login">Logga in</Link></div>
      <small>© {new Date().getFullYear()} FamilyHub</small>
    </footer>
  </main>
}
