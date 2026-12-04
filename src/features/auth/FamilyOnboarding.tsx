import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ThemeToggle } from '../theme/ThemeToggle'

type FamilyOnboardingProps = {
  displayName: string
  busy: boolean
  error: string
  signOutError: string
  onCreateFamily: (name: string) => Promise<void>
  onUseInvitation: (linkOrToken: string) => void
  onSignOut: () => void
}

export function FamilyOnboarding({ displayName, busy, error, signOutError, onCreateFamily, onUseInvitation, onSignOut }: FamilyOnboardingProps) {
  const [familyName, setFamilyName] = useState('')
  const [invitationInput, setInvitationInput] = useState('')
  const [mode, setMode] = useState<'create' | 'join'>('create')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await onCreateFamily(familyName.trim())
  }

  return <main className="onboarding-shell">
    <header className="onboarding-header"><Link className="brand" to="/app"><img className="brand-mark" src="/familyhub-icon-512.png" alt="" /><span>family<span className="brand-light">hub</span></span></Link><div className="onboarding-header-actions"><ThemeToggle/><button type="button" className="logout-button" onClick={onSignOut}>Logga ut</button></div></header>
    <section className="onboarding-content">
      <div className="onboarding-step"><span>01</span><i/><span>02</span><small>KONTO</small><small>DIN FAMILJ</small></div>
      <div className="onboarding-card"><span className="panel-overline">VÄLKOMMEN, {displayName.toLocaleUpperCase('sv-SE')}</span><div className="onboarding-tabs"><button type="button" className={mode === 'create' ? 'active' : ''} onClick={() => setMode('create')}>Skapa familj</button><button type="button" className={mode === 'join' ? 'active' : ''} onClick={() => setMode('join')}>Gå med i familj</button></div>{mode === 'create' ? <><h1>Skapa er familj</h1><p>Ge familjens gemensamma plats ett namn. Du blir administratör och kan bjuda in resten av familjen senare.</p>
        {signOutError && <div className="form-alert form-error" role="alert">{signOutError}</div>}
        {error && <div className="form-alert form-error" role="alert">{error}</div>}
        <form className="access-form" onSubmit={submit}><label>Familjens namn<input autoFocus value={familyName} onChange={event => setFamilyName(event.target.value)} placeholder="Vad ska er familj heta?" required maxLength={120}/></label><button className="button button-dark access-submit" type="submit" disabled={busy || !familyName.trim()}>{busy ? 'Skapar familj…' : 'Skapa familj'}<span aria-hidden="true">→</span></button></form>
        <div className="onboarding-note"><span>✓</span> Du blir den första administratören. Inga medlemmar läggs till automatiskt.</div></> : <><h1>Gå med i en familj</h1><p>Klistra in en inbjudningslänk från familjens administratör. Du går bara med när du bekräftar inbjudan.</p>{signOutError && <div className="form-alert form-error" role="alert">{signOutError}</div>}<form className="access-form" onSubmit={event => { event.preventDefault(); onUseInvitation(invitationInput) }}><label>Inbjudningslänk<input autoFocus value={invitationInput} onChange={event => setInvitationInput(event.target.value)} placeholder="Klistra in länken eller token" required/></label><button className="button button-dark access-submit" type="submit" disabled={!invitationInput.trim()}>Fortsätt till inbjudan<span aria-hidden="true">→</span></button></form></>}</div>
    </section>
  </main>
}
