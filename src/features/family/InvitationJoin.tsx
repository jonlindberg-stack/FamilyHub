import type { InvitationPreview } from '../../lib/invitations'
import { ThemeToggle } from '../theme/ThemeToggle'

type InvitationJoinProps = {
  preview: InvitationPreview | null
  loading: boolean
  busy: boolean
  error: string
  onAccept: () => void
  onCancel: () => void
}

export function InvitationJoin({ preview, loading, busy, error, onAccept, onCancel }: InvitationJoinProps) {
  return <main className="screen-state"><div className="screen-state-theme"><ThemeToggle/></div><section className="state-card invitation-card">
    <span className="panel-overline">FAMILYHUB · INBJUDAN</span>
    {loading ? <><h1>Kontrollerar inbjudan</h1><p>Vi verifierar länken och att ditt konto har en bekräftad e-postadress.</p></> : preview ? <><h1>Gå med i {preview.family_name}</h1><p>En familjeadmin har bjudit in dig. Du ansluter först när du väljer att acceptera.</p><p className="invitation-expiry">Inbjudan går ut {new Intl.DateTimeFormat('sv-SE', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(preview.expires_at))}.</p></> : <><h1>Inbjudan kan inte öppnas</h1><p>{error || 'Kontrollera att länken är giltig och inte har gått ut.'}</p></>}
    {error && preview && <div className="form-alert form-error" role="alert">{error}</div>}
    <div className="state-actions">{preview && <button className="button button-dark" disabled={busy || loading} onClick={onAccept}>{busy ? 'Går med…' : 'Acceptera inbjudan'}</button>}<button className="text-action" disabled={busy} onClick={onCancel}>{preview ? 'Stäng' : 'Tillbaka'}</button></div>
  </section></main>
}
