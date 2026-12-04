import { useState } from 'react'
import type { InstallPlatform } from '../../lib/pwaInstall'

type InstallGuideProps = {
  platform: InstallPlatform
  canInstall: boolean
  installed: boolean
  onInstall: () => Promise<boolean>
}

type InstallStepProps = { number: string; icon: 'browser' | 'share' | 'home' | 'download' | 'menu' | 'app'; title: string; detail?: string }

function InstallStep({ number, icon, title, detail }: InstallStepProps) {
  const paths = {
    browser: <><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M7 6.5h.01M10 6.5h.01"/></>,
    share: <><path d="M12 15V3m0 0L8 7m4-4 4 4"/><path d="M5 11v9h14v-9"/></>,
    home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>,
    download: <><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M5 17v3h14v-3"/></>,
    menu: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
    app: <><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 9h8M8 13h5"/></>,
  }

  return <li className="install-guide-step">
    <span className="install-guide-step-number">{number}</span>
    <span className="install-guide-step-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[icon]}</svg></span>
    <span className="install-guide-step-copy"><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
  </li>
}

export function InstallGuide({ platform, canInstall, installed, onInstall }: InstallGuideProps) {
  const [open, setOpen] = useState(false)
  const [installFailed, setInstallFailed] = useState(false)

  async function installApp() {
    setInstallFailed(false)
    if (!await onInstall()) setInstallFailed(true)
  }

  return <div className="install-guide-wrap">
    <button type="button" className="install-guide-trigger" aria-label="Öppna installationsguide" aria-expanded={open} aria-controls="install-guide-panel" onClick={() => setOpen(value => !value)}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M5 17v3h14v-3"/></svg>
      <span className="install-guide-label">Installera</span>
    </button>
    {open && <section className="install-guide-panel" id="install-guide-panel" aria-labelledby="install-guide-title">
      <div className="install-guide-heading"><div><span className="panel-overline">FAMILYHUB PÅ DINA ENHETER</span><h2 id="install-guide-title">{installed ? 'FamilyHub är installerad' : 'Installera FamilyHub'}</h2></div><button type="button" className="install-guide-close" aria-label="Stäng installationsguide" onClick={() => setOpen(false)}>×</button></div>
      {installed ? <div className="install-guide-installed" role="status"><span className="install-guide-installed-icon" aria-hidden="true">✓</span><p>Du kan öppna den direkt från dina appar eller hemskärmen.</p></div> : <>
        <p className="install-guide-benefit">FamilyHub blir en egen app på hemskärmen eller skrivbordet – med egen ikon och snabb åtkomst.</p>
        {canInstall && <button type="button" className="button button-dark install-guide-action" onClick={() => void installApp()}>Installera FamilyHub</button>}
        {installFailed && <p className="install-guide-error" role="status">Installationen kunde inte starta. Följ stegen nedan.</p>}
        {platform === 'ios' ? <div className="install-guide-instructions"><h3>iPhone och iPad · Safari</h3><ol className="install-guide-steps">
          <InstallStep number="1" icon="browser" title="Öppna FamilyHub i Safari"/>
          <InstallStep number="2" icon="share" title="Tryck på Dela" detail="Dela-symbolen finns längst ned på iPhone och högst upp på iPad."/>
          <InstallStep number="3" icon="home" title="Välj Lägg till på hemskärmen" detail="Tryck sedan på Lägg till."/>
        </ol></div>
          : platform === 'android' ? <div className="install-guide-instructions"><h3>Android · Chrome</h3><ol className="install-guide-steps">
            <InstallStep number="1" icon="download" title="Välj Installera app" detail="Eller Lägg till på startskärmen i Chromes meny."/>
            <InstallStep number="2" icon="home" title="Bekräfta installationen"/>
          </ol></div>
            : <div className="install-guide-instructions"><h3>Dator · Chrome, Edge och andra Chromium-webbläsare</h3><ol className="install-guide-steps">
              <InstallStep number="1" icon="download" title="Leta efter installationssymbolen" detail="Den finns vid adressfältet."/>
              <InstallStep number="2" icon="menu" title="Klicka och välj Installera" detail="Om symbolen saknas, öppna webbläsarens meny och välj Installera FamilyHub."/>
              <InstallStep number="3" icon="app" title="Öppna FamilyHub som en egen app"/>
            </ol></div>}
      </>}
    </section>}
  </div>
}
