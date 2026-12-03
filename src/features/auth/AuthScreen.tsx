import { useState, type FormEvent } from 'react'

type AuthMode = 'login' | 'signup'

type AuthScreenProps = {
  busy: boolean
  error: string
  notice: string
  onLogin: (email: string, password: string) => Promise<void>
  onSignup: (email: string, password: string, displayName: string) => Promise<void>
}

export function AuthScreen({ busy, error, notice, onLogin, onSignup }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (mode === 'signup') await onSignup(email.trim(), password, displayName.trim())
    else await onLogin(email.trim(), password)
  }

  return <main className="access-shell">
    <section className="access-aside">
      <a className="brand access-brand" href="#home" aria-label="FamilyHub startsida"><span className="brand-mark"><span/><span/><span/><span/></span><span>family<span className="brand-light">hub</span></span></a>
      <div className="access-message"><span className="access-kicker">VARDAGEN, I SYNC</span><h1>Ett hem.<br/>Ett gemensamt flöde.</h1><p>Samla familjens planer, uppgifter och inköp på ett ställe.</p><div className="access-orbit"><span/><span/><span/><i/></div></div>
      <span className="access-footnote">En lugnare vardag börjar här.</span>
    </section>
    <section className="access-main">
      <div className="access-card">
        <div className="access-tabs" role="tablist" aria-label="Välj inloggning eller registrering">
          <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>Logga in</button>
          <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'active' : ''} onClick={() => setMode('signup')}>Skapa konto</button>
        </div>
        <span className="panel-overline">FAMILYHUB · FAMILJENS NAV</span>
        <h2>{mode === 'login' ? 'Välkommen tillbaka' : 'Börja med ditt konto'}</h2>
        <p className="access-subtitle">{mode === 'login' ? 'Logga in för att komma till familjens översikt.' : 'Skapa ett konto. Sedan sätter ni upp er familj tillsammans.'}</p>
        {error && <div className="form-alert form-error" role="alert">{error}</div>}
        {notice && <div className="form-alert form-notice" role="status">{notice}</div>}
        <form className="access-form" onSubmit={submit}>
          {mode === 'signup' && <label>Namn<input autoComplete="name" value={displayName} onChange={event => setDisplayName(event.target.value)} placeholder="Ditt namn" required maxLength={120}/></label>}
          <label>E-postadress<input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="namn@exempel.se" required/></label>
          <label>Lösenord<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={event => setPassword(event.target.value)} placeholder="Minst 6 tecken" required minLength={6}/></label>
          <button className="button button-dark access-submit" type="submit" disabled={busy}>{busy ? 'Arbetar…' : mode === 'login' ? 'Logga in' : 'Skapa konto'}<span aria-hidden="true">→</span></button>
        </form>
        <div className="access-security"><span/>Din information skyddas av Supabase Auth.</div>
      </div>
      <footer>FamilyHub <b>·</b> För familjens vardag</footer>
    </section>
  </main>
}
