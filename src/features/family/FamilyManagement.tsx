import { useEffect, useState, type FormEvent } from 'react'
import { calculateChildAge, parseOptionalBirthSelection } from '../../lib/childAge'
import {
  createFamilyInvitation,
  createHouseholdMember,
  loadFamilyManagement,
  removeHouseholdMember,
  revokeFamilyInvitation,
  updateHouseholdMember,
  type HouseholdMember,
  type HouseholdRole,
  type InvitationSummary,
} from '../../lib/familyAdmin'

type FamilyManagementProps = {
  familyId: string
  familyName: string
  currentUserId: string
  isAdmin: boolean
  onUseInvitation: (linkOrToken: string) => void
}

const birthMonths = ['Januari', 'Februari', 'Mars', 'April', 'Maj', 'Juni', 'Juli', 'Augusti', 'September', 'Oktober', 'November', 'December']

const roleLabel: Record<HouseholdRole, string> = { admin: 'Administratör', member: 'Vuxen', child: 'Barn' }

export function FamilyManagement({ familyId, familyName, currentUserId, isAdmin, onUseInvitation }: FamilyManagementProps) {
  const [members, setMembers] = useState<HouseholdMember[]>([])
  const [invitations, setInvitations] = useState<InvitationSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [memberName, setMemberName] = useState('')
  const [memberRole, setMemberRole] = useState<'member' | 'child'>('child')
  const [memberBirthMonth, setMemberBirthMonth] = useState('')
  const [memberBirthYear, setMemberBirthYear] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [invitationLink, setInvitationLink] = useState('')
  const [joinLink, setJoinLink] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editRole, setEditRole] = useState<HouseholdRole>('member')
  const [editBirthMonth, setEditBirthMonth] = useState('')
  const [editBirthYear, setEditBirthYear] = useState('')
  const [calendarDate, setCalendarDate] = useState(() => new Date())

  async function refresh() {
    setLoading(true); setError('')
    try {
      const data = await loadFamilyManagement(familyId, isAdmin)
      setMembers(data.members); setInvitations(data.invitations)
    } catch {
      setError('Familjens medlemsuppgifter kunde inte hämtas. Kontrollera databasinställningarna och försök igen.')
    } finally { setLoading(false) }
  }

  useEffect(() => { void refresh() }, [familyId, isAdmin])

  useEffect(() => {
    const now = new Date()
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    const timer = window.setTimeout(() => setCalendarDate(new Date()), nextMonth.getTime() - now.getTime() + 50)
    const updateWhenVisible = () => { if (document.visibilityState === 'visible') setCalendarDate(new Date()) }
    document.addEventListener('visibilitychange', updateWhenVisible)
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', updateWhenVisible) }
  }, [calendarDate.getFullYear(), calendarDate.getMonth()])

  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      await createHouseholdMember(familyId, memberName.trim(), memberRole, memberRole === 'child' ? parseOptionalBirthSelection(memberBirthMonth, memberBirthYear) : undefined)
      setMemberName(''); setMemberBirthMonth(''); setMemberBirthYear(''); setNotice('Familjemedlemmen har lagts till.'); await refresh()
    } catch {
      setError('Familjemedlemmen kunde inte läggas till.')
    } finally { setBusy(false) }
  }

  async function sendInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice(''); setInvitationLink('')
    try {
      const result = await createFamilyInvitation(familyId, inviteEmail.trim() || null)
      setInvitationLink(result.link); setInviteEmail('')
      setNotice('Inbjudan skapad. Kopiera länken nu – den visas inte igen.')
      await refresh()
    } catch {
      setError('Inbjudan kunde inte skapas. Kontrollera att e-postadressen är giltig och försök igen.')
    } finally { setBusy(false) }
  }

  async function copyInvitation() {
    try { await navigator.clipboard.writeText(invitationLink); setNotice('Inbjudningslänken är kopierad.') }
    catch { setNotice('Markera och kopiera inbjudningslänken manuellt.') }
  }

  async function revokeInvitation(invitationId: string) {
    setBusy(true); setError(''); setNotice('')
    try { await revokeFamilyInvitation(invitationId); setNotice('Inbjudan har återkallats.'); await refresh() }
    catch { setError('Inbjudan kunde inte återkallas.') }
    finally { setBusy(false) }
  }

  function beginEdit(member: HouseholdMember) {
    setEditing(member.id); setEditName(member.display_name); setEditRole(member.role)
    setEditBirthMonth(member.birth_month?.toString() ?? ''); setEditBirthYear(member.birth_year?.toString() ?? '')
  }

  async function saveEdit(memberId: string) {
    setBusy(true); setError(''); setNotice('')
    try {
      await updateHouseholdMember(memberId, editName.trim(), editRole, editRole === 'child' ? parseOptionalBirthSelection(editBirthMonth, editBirthYear) : { birthMonth: null, birthYear: null })
      setEditing(null); setNotice('Medlemsuppgifterna har uppdaterats.'); await refresh()
    } catch {
      setError('Medlemsuppgifterna kunde inte sparas. Kontrollera att minst en administratör finns kvar.')
    } finally { setBusy(false) }
  }

  async function deleteMember(member: HouseholdMember) {
    if (!window.confirm(`Ta bort ${member.display_name} från ${familyName}?`)) return
    setBusy(true); setError(''); setNotice('')
    try { await removeHouseholdMember(member.id); setNotice('Medlemmen har tagits bort från familjen.'); await refresh() }
    catch { setError('Medlemmen kunde inte tas bort. En familj måste alltid ha minst en administratör.') }
    finally { setBusy(false) }
  }

  return <section className="family-manage-page">
    <header className="family-manage-heading"><div><div className="panel-overline">{familyName}</div><h1>Familjemedlemmar</h1></div><button className="text-action" onClick={() => void refresh()}>Uppdatera</button></header>
    {(error || notice) && <div className={`form-alert ${error ? 'form-error' : 'form-notice'}`} role={error ? 'alert' : 'status'}>{error || notice}</div>}
    <div className={`family-manage-grid ${isAdmin ? '' : 'members-readonly'}`}>
      <div className="panel manage-panel">
        {loading ? <p className="manage-muted">Hämtar medlemmar…</p> : <div className="member-list">{members.map(member => <div className="member-entry" key={member.id}>
          {isAdmin && editing === member.id ? <div className="member-edit"><input value={editName} onChange={event => setEditName(event.target.value)} aria-label="Namn" maxLength={120}/><select value={editRole} onChange={event => setEditRole(event.target.value as HouseholdRole)} aria-label="Roll"><option value="admin">Administratör</option><option value="member">Vuxen</option><option value="child">Barn</option></select>{editRole === 'child' && <div className="child-birth-fields"><label>{'F\u00f6delsem\u00e5nad'}<select value={editBirthMonth} onChange={event => setEditBirthMonth(event.target.value)} aria-label={'F\u00f6delsem\u00e5nad'}><option value="">{'V\u00e4lj m\u00e5nad'}</option>{birthMonths.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label><label>{'F\u00f6delse\u00e5r'}<input type="number" min="1900" max={new Date().getFullYear()} value={editBirthYear} onChange={event => setEditBirthYear(event.target.value)} aria-label={'F\u00f6delse\u00e5r'} placeholder={'\u00c5r'}/></label></div>}<button className="mini-action primary" disabled={busy || !editName.trim()} onClick={() => void saveEdit(member.id)}>Spara</button><button className="mini-action" disabled={busy} onClick={() => setEditing(null)}>Avbryt</button></div>
          : <><div className={`avatar member-avatar ${member.role === 'child' ? 'av-cyan' : member.role === 'admin' ? 'av-blue' : 'av-indigo'}`}>{member.display_name.trim().charAt(0).toLocaleUpperCase('sv-SE')}</div><div className="member-details"><strong>{member.display_name}{member.user_id === currentUserId && <span className="member-you">DU</span>}</strong>{member.role === 'child' && <small className="child-age">{calculateChildAge(member.birth_month, member.birth_year, calendarDate)?.label ?? 'F\u00f6delsem\u00e5nad och -\u00e5r saknas'}</small>}<small>{roleLabel[member.role]} · {member.user_id ? 'Kopplat till konto' : 'Utan konto'}</small></div>{isAdmin && <>{member.user_id ? <button className="mini-action" onClick={() => beginEdit(member)}>Roll</button> : <button className="mini-action" onClick={() => beginEdit(member)}>Ändra</button>}<button className="mini-action danger" disabled={busy} onClick={() => void deleteMember(member)}>Ta bort</button></>}</>}
        </div>)}</div>}
        {isAdmin && <form className="manage-form" onSubmit={addMember}><div className="manage-form-title">Lägg till någon utan konto</div><label>Namn<input value={memberName} onChange={event => setMemberName(event.target.value)} placeholder="Namn på familjemedlem" required maxLength={120}/></label><label>Roll<select value={memberRole} onChange={event => setMemberRole(event.target.value as 'member' | 'child')}><option value="child">Barn</option><option value="member">Vuxen</option></select></label>{memberRole === 'child' && <div className="child-birth-fields"><label>{'F\u00f6delsem\u00e5nad'}<select value={memberBirthMonth} onChange={event => setMemberBirthMonth(event.target.value)} aria-label={'F\u00f6delsem\u00e5nad'}><option value="">{'V\u00e4lj m\u00e5nad'}</option>{birthMonths.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label><label>{'F\u00f6delse\u00e5r'}<input type="number" min="1900" max={new Date().getFullYear()} value={memberBirthYear} onChange={event => setMemberBirthYear(event.target.value)} aria-label={'F\u00f6delse\u00e5r'} placeholder={'\u00c5r'}/></label></div>}<button className="button button-dark" type="submit" disabled={busy || !memberName.trim()}>Lägg till medlem</button></form>}
      </div>

      {isAdmin && <div className="manage-side-column"><div className="panel manage-panel"><div className="panel-heading"><div><div className="panel-overline">DELA FAMILJEN</div><h2>Bjud in till kontot</h2></div></div><p className="manage-muted">Länken är personlig och gäller i sju dagar. Du kan låsa den när som helst.</p><form className="manage-form invite-form" onSubmit={sendInvitation}><label>E-postadress <small>Valfritt</small><input type="email" value={inviteEmail} onChange={event => setInviteEmail(event.target.value)} placeholder="namn@exempel.se"/></label><button className="button button-dark" type="submit" disabled={busy}>Skapa inbjudningslänk</button></form>{invitationLink && <div className="invite-link-box"><label>Din nya inbjudningslänk</label><input readOnly value={invitationLink} onFocus={event => event.currentTarget.select()}/><button className="button button-dark" onClick={() => void copyInvitation()}>Kopiera länk</button></div>}</div>
        <div className="panel manage-panel"><div className="panel-heading"><div><div className="panel-overline">AKTUELLA INBJUDNINGAR</div><h2>Inbjudningslänkar</h2></div></div>{loading ? <p className="manage-muted">Hämtar inbjudningar…</p> : invitations.length ? <div className="invitation-list">{invitations.map(invitation => <div className="invitation-entry" key={invitation.invitation_id}><div><strong>{invitation.invited_email || 'Öppen inbjudan'}</strong><small>{invitation.status === 'accepted' ? 'Accepterad' : invitation.status === 'revoked' ? 'Återkallad' : new Date(invitation.expires_at) < new Date() ? 'Utgången' : `Går ut ${new Intl.DateTimeFormat('sv-SE', { dateStyle: 'medium' }).format(new Date(invitation.expires_at))}`}</small></div>{invitation.status === 'pending' && new Date(invitation.expires_at) > new Date() && <button className="mini-action danger" disabled={busy} onClick={() => void revokeInvitation(invitation.invitation_id)}>Återkalla</button>}</div>)}</div> : <p className="manage-muted">Inga inbjudningar ännu.</p>}</div>
        <div className="panel manage-panel join-another"><div><div className="panel-overline">FLER HUSHÅLL</div><h2>Gå med i en annan familj</h2><p className="manage-muted">Du kan tillhöra flera familjer med samma konto.</p></div><form onSubmit={event => { event.preventDefault(); if (joinLink.trim()) onUseInvitation(joinLink.trim()) }}><input value={joinLink} onChange={event => setJoinLink(event.target.value)} placeholder="Klistra in inbjudningslänk" aria-label="Inbjudningslänk"/><button className="text-action" type="submit" disabled={!joinLink.trim()}>Fortsätt <span>→</span></button></form></div></div>}
    </div>
  </section>
}
