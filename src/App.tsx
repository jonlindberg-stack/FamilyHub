import { useCallback, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AuthScreen } from './features/auth/AuthScreen'
import { FamilyOnboarding } from './features/auth/FamilyOnboarding'
import { LandingPage } from './features/landing/LandingPage'
import { ThemeToggle } from './features/theme/ThemeToggle'
import { InstallGuide } from './features/install/InstallGuide'
import { FamilyManagement } from './features/family/FamilyManagement'
import { ShoppingList } from './features/groceries/ShoppingList'
import { InvitationJoin } from './features/family/InvitationJoin'
import { friendlyError, loadAccount, type AccountSnapshot, type FamilySummary } from './lib/account'
import { classifyInvitationAcceptError } from './lib/invitationAcceptError'
import { acceptInvitation, acceptInvitationById, previewInvitation, type InvitationPreview } from './lib/invitations'
import { captureInvitationFromUrl, clearInvitationFromUrl, extractInvitationId, extractInvitedEmail, extractInvitationToken, invitationAuthReturnUrl } from './lib/invitationUrl'
import { supabase } from './lib/supabase'
import { shoppingList } from './lib/shoppingListApi'
import { GROCERY_LIST_SYNC_EVENT, subscribeToFamilyGroceryList, subscribeToGroceryList } from './lib/groceryListRealtime'
import { getDashboardGreetingForHour } from './lib/dashboardGreeting'
import { getInstallPlatform, usePwaInstall } from './lib/pwaInstall'
import { loadUserWeatherPreference, saveUserWeatherPreference } from './lib/weatherPreferencesApi'
import { restoreSavedWeather, type SavedWeatherLocation } from './lib/weatherPreferences'
import { reverseGeocodeWeatherPlace } from './lib/weatherLocation'
import { appPathWithInvitation, authPathForMode, authPathForProtectedApp } from './lib/appRouting'
import type { AuthRouteMode } from './lib/appRouting'

type IconName = 'home' | 'calendar' | 'check' | 'basket' | 'book' | 'settings' | 'plus' | 'arrow' | 'sun' | 'cloud' | 'clock' | 'more' | 'sparkle' | 'pin' | 'logout'

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, React.ReactNode> = {
    home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    check: <><path d="m5 12 4 4L19 6"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h10"/></>,
    basket: <><path d="m5 10 2 10h10l2-10M3 10h18M9 10l3-6 3 6"/></>,
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M4 5v17M8 7h8M8 11h7"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z" transform="translate(-1 -1)"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>, arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></>,
    cloud: <path d="M20 16.2A4.5 4.5 0 0 0 18 7.5h-1.2A6 6 0 1 0 6 17h12a3.5 3.5 0 0 0 2- .8Z"/>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>, more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
    sparkle: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z"/><path d="m19 14 1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2Z"/></>,
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

const navItems: { icon: IconName; label: string }[] = [
  { icon: 'home', label: 'Översikt' }, { icon: 'calendar', label: 'Kalender' },
  { icon: 'check', label: 'Uppgifter' }, { icon: 'basket', label: 'Inköpslista' }, { icon: 'book', label: 'Recept' },
]
const events: { time: string; title: string; color: string; icon: string }[] = []
type DashboardTask = { id: number; title: string; meta: string; done: boolean }
const initialTasks: DashboardTask[] = []

type Weather = { temperature: number; code: number; location: string; userId: string }
type Coordinates = { latitude: number; longitude: number }
type GeocodeResult = { results?: { name: string; admin1?: string; country?: string; latitude: number; longitude: number }[] }
type ForecastResult = { current: { temperature_2m: number; weather_code: number } }

const weatherDescription = (code: number) => code === 0 ? 'Klart' : code <= 3 ? 'Växlande molnighet' : code <= 48 ? 'Dimma' : code <= 67 ? 'Regn' : code <= 77 ? 'Snöfall' : code <= 82 ? 'Skurar' : 'Åska'
const dayName = new Intl.DateTimeFormat('sv-SE', { weekday: 'long' }).format(new Date())
const dateLong = new Intl.DateTimeFormat('sv-SE', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())
const dateShort = new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short' }).format(new Date())

async function loadWeather(coords: Coordinates, location: string, userId: string): Promise<Weather> {
  const params = new URLSearchParams({ latitude: String(coords.latitude), longitude: String(coords.longitude), current: 'temperature_2m,weather_code', timezone: 'auto' })
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`)
  if (!response.ok) throw new Error('Vädret kunde inte hämtas just nu.')
  const data = await response.json() as ForecastResult
  return { temperature: Math.round(data.current.temperature_2m), code: data.current.weather_code, location, userId }
}

export default function App() {
  const location = useLocation()
  const navigate = useNavigate()
  const pwaInstall = usePwaInstall()
  const [active, setActive] = useState('Översikt')
  const [tasks, setTasks] = useState(initialTasks)
  const [newItem, setNewItem] = useState(false)
  const [draft, setDraft] = useState('')
  const [weather, setWeather] = useState<Weather | null>(null)
  const [weatherPreferenceLoadedUserId, setWeatherPreferenceLoadedUserId] = useState('')
  const [dashboardGreeting, setDashboardGreeting] = useState(() => getDashboardGreetingForHour(new Date().getHours()))
  const [weatherBusy, setWeatherBusy] = useState(false)
  const [weatherError, setWeatherError] = useState('')
  const [locationOpen, setLocationOpen] = useState(false)
  const [locationDraft, setLocationDraft] = useState('')
  const [locationBusy, setLocationBusy] = useState(false)
  const [locationHint, setLocationHint] = useState('')
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [authNotice, setAuthNotice] = useState('')
  const [account, setAccount] = useState<AccountSnapshot | null>(null)
  const [accountBusy, setAccountBusy] = useState(false)
  const [accountError, setAccountError] = useState('')
  const [familyBusy, setFamilyBusy] = useState(false)
  const [familyError, setFamilyError] = useState('')
  const [activeFamilyId, setActiveFamilyId] = useState('')
  const [pendingItemCount, setPendingItemCount] = useState<{ familyId: string; count: number } | null>(null)
  const [realtimeList, setRealtimeList] = useState<{ familyId: string; listId: string | null } | null>(null)
  const [invitationId, setInvitationId] = useState<string | null>(null)
  const [invitedEmail, setInvitedEmail] = useState<string | null>(null)
  const [invitationToken, setInvitationToken] = useState<string | null>(null)
  const [invitationPreview, setInvitationPreview] = useState<InvitationPreview | null>(null)
  const [invitationLoading, setInvitationLoading] = useState(false)
  const [invitationBusy, setInvitationBusy] = useState(false)
  const [invitationError, setInvitationError] = useState('')
  const [invitationRetryable, setInvitationRetryable] = useState(false)
  const [invitationRetryCount, setInvitationRetryCount] = useState(0)
  const [invitationLinkOpened, setInvitationLinkOpened] = useState(false)
  const autoAcceptingInvitationId = useRef<string | null>(null)
  const pendingCountRevision = useRef(0)
  const resolvedFamilyId = account?.families.some(family => family.id === activeFamilyId)
    ? activeFamilyId
    : account?.families[0]?.id ?? ''
  const resolvedFamilyIdRef = useRef(resolvedFamilyId)
  resolvedFamilyIdRef.current = resolvedFamilyId

  const reportPendingCount = useCallback((familyId: string, count: number | null) => {
    if (familyId !== resolvedFamilyIdRef.current) return
    pendingCountRevision.current += 1
    setPendingItemCount(count === null ? null : { familyId, count })
  }, [])

  const reportListReady = useCallback((familyId: string, listId: string) => {
    if (familyId !== resolvedFamilyIdRef.current) return
    setRealtimeList(current => current?.familyId === familyId && current.listId === listId ? current : { familyId, listId })
  }, [])

  const dashboardIsOpen = Boolean(session && account?.families.length && active !== 'Familj' && active !== navItems[3].label)

  useEffect(() => {
    if (!dashboardIsOpen) return
    const updateGreeting = () => setDashboardGreeting(getDashboardGreetingForHour(new Date().getHours()))
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') updateGreeting()
    }
    updateGreeting()
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [dashboardIsOpen])

  useEffect(() => {
    const captured = captureInvitationFromUrl(window.location.href)
    if (captured.present) {
      setInvitationLinkOpened(true)
      setInvitationId(captured.invitationId)
      setInvitedEmail(captured.invitedEmail)
      setInvitationToken(captured.token)
      if (captured.invalid) setInvitationError('Inbjudningslänken känns inte igen.')
      if (captured.cleanedUrl !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
        window.history.replaceState(window.history.state, '', captured.cleanedUrl)
      }
    }
  }, [])

  useEffect(() => {
    let activeEffect = true
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!activeEffect) return
      if (error) setAuthError(friendlyError(error, 'Kunde inte kontrollera din inloggning. Försök igen.'))
      setSession(data.session)
      setAuthLoading(false)
    }).catch(error => {
      if (!activeEffect) return
      setAuthError(friendlyError(error, 'Kunde inte ansluta till FamilyHub. Kontrollera inställningarna och försök igen.'))
      setAuthLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!activeEffect) return
      setSession(nextSession)
      setAuthError('')
      setAuthNotice('')
    })
    return () => { activeEffect = false; subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    if (!session) {
      setAccount(null); setAccountBusy(false); setAccountError('')
      return
    }
    let activeEffect = true
    setAccountBusy(true); setAccountError('')
    void loadAccount(session.user).then(snapshot => {
      if (activeEffect) setAccount(snapshot)
    }).catch(error => {
      if (activeEffect) setAccountError(friendlyError(error, 'Det gick inte att läsa din profil. Försök igen.'))
    }).finally(() => {
      if (activeEffect) setAccountBusy(false)
    })
    return () => { activeEffect = false }
  }, [session?.user.id])

  useEffect(() => {
    if (!session || !invitationToken || invitationId) { setInvitationPreview(null); return }
    let activeEffect = true
    setInvitationLoading(true); setInvitationError('')
    void previewInvitation(invitationToken).then(preview => {
      if (activeEffect) setInvitationPreview(preview)
    }).catch(error => {
      if (activeEffect) setInvitationError(friendlyError(error, 'Inbjudan är ogiltig, utgången eller kräver en bekräftad e-postadress.'))
    }).finally(() => { if (activeEffect) setInvitationLoading(false) })
    return () => { activeEffect = false }
  }, [session?.user.id, invitationToken, invitationId])

  useEffect(() => {
    if (!session || !invitationId || accountBusy || !account || account.profile.id !== session.user.id) return
    if (autoAcceptingInvitationId.current === invitationId) return
    autoAcceptingInvitationId.current = invitationId
    let activeEffect = true
    setInvitationBusy(true); setInvitationError('')
    void acceptInvitationById(invitationId).then(async accepted => {
      if (!activeEffect) return
      setInvitationId(null); setInvitedEmail(null)
      setInvitationLinkOpened(false)
      window.history.replaceState(window.history.state, '', clearInvitationFromUrl(window.location.href))
      setActive('Översikt')
      setInvitationBusy(false)
      setInvitationRetryable(false)
      setAccountBusy(true); setAccountError('')
      try {
        const snapshot = await loadAccount(session.user)
        setAccount(snapshot); setActiveFamilyId(accepted.family_id)
      } catch (error) {
        setAccountError(friendlyError(error, 'Du har anslutits till familjen, men profilen kunde inte läsas in. Försök igen.'))
      } finally {
        setAccountBusy(false)
      }
    }).catch(error => {
      if (activeEffect) {
        autoAcceptingInvitationId.current = null
        const failure = classifyInvitationAcceptError(error)
        setInvitationRetryable(failure.retryable)
        setInvitationError(failure.message)
      }
    }).finally(() => { if (activeEffect) setInvitationBusy(false) })
    return () => { activeEffect = false }
  }, [session?.user.id, accountBusy, account?.profile.id, invitationId, invitationRetryCount])

  useEffect(() => {
    if (!account?.families.length) { setActiveFamilyId(''); return }
    if (!account.families.some(family => family.id === activeFamilyId)) setActiveFamilyId(account.families[0].id)
  }, [account?.families, activeFamilyId])

  useEffect(() => {
    let activeEffect = true
    const requestRevision = ++pendingCountRevision.current
    setPendingItemCount(null)
    setRealtimeList(null)
    if (!session?.user.id || !resolvedFamilyId) return () => { activeEffect = false }

    void shoppingList.getRealtimeListInfo(resolvedFamilyId).then(info => {
      if (!activeEffect || pendingCountRevision.current !== requestRevision) return
      setRealtimeList({ familyId: resolvedFamilyId, listId: info.listId })
      if (info.listId) reportListReady(resolvedFamilyId, info.listId)
      reportPendingCount(resolvedFamilyId, info.pendingCount)
    }).catch(() => {
      if (activeEffect && pendingCountRevision.current === requestRevision) reportPendingCount(resolvedFamilyId, null)
    })

    return () => { activeEffect = false }
  }, [resolvedFamilyId, session?.user.id, reportListReady, reportPendingCount])

  useEffect(() => {
    if (!session?.user.id || !resolvedFamilyId || realtimeList?.familyId !== resolvedFamilyId) return
    const familyId = resolvedFamilyId
    const { listId } = realtimeList
    let activeEffect = true
    if (!listId) {
      let connected = false
      const discoverList = () => {
        void shoppingList.getRealtimeListInfo(familyId).then(info => {
          if (!activeEffect || !info.listId) return
          setRealtimeList({ familyId, listId: info.listId })
          reportListReady(familyId, info.listId)
          reportPendingCount(familyId, info.pendingCount)
        }).catch(() => {
          if (activeEffect) reportPendingCount(familyId, null)
        })
      }
      const unsubscribe = subscribeToFamilyGroceryList(supabase, familyId, discoverList, status => {
        if (!activeEffect) return
        if (status === 'SUBSCRIBED') {
          connected = true
          discoverList()
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          connected = false
          reportPendingCount(familyId, null)
        }
      })
      const handleVisibility = () => {
        if (document.visibilityState === 'visible' && connected) discoverList()
      }
      document.addEventListener('visibilitychange', handleVisibility)
      return () => {
        activeEffect = false
        document.removeEventListener('visibilitychange', handleVisibility)
        unsubscribe()
      }
    }
    let connected = false
    let countTimer: ReturnType<typeof setTimeout> | null = null
    let countRequest = 0

    const dispatchReconcile = () => {
      window.dispatchEvent(new CustomEvent(GROCERY_LIST_SYNC_EVENT, {
        detail: { familyId: resolvedFamilyId, listId, reconcile: true },
      }))
    }
    const refreshCount = () => {
      if (countTimer) clearTimeout(countTimer)
      const request = ++countRequest
      countTimer = setTimeout(() => {
        countTimer = null
        const revision = pendingCountRevision.current
        void shoppingList.getPendingCountForList(listId).then(count => {
          if (activeEffect && request === countRequest && revision === pendingCountRevision.current) reportPendingCount(resolvedFamilyId, count)
        }).catch(() => {
          if (activeEffect && request === countRequest && revision === pendingCountRevision.current) reportPendingCount(resolvedFamilyId, null)
        })
      }, 80)
    }
    const unsubscribe = subscribeToGroceryList(supabase, listId, change => {
      if (!activeEffect) return
      window.dispatchEvent(new CustomEvent(GROCERY_LIST_SYNC_EVENT, {
        detail: { familyId: resolvedFamilyId, listId, change },
      }))
      refreshCount()
    }, status => {
      if (!activeEffect) return
      if (status === 'SUBSCRIBED') {
        connected = true
        dispatchReconcile()
        refreshCount()
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        countRequest += 1
        reportPendingCount(resolvedFamilyId, null)
      }
    })

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && connected) {
        dispatchReconcile()
        refreshCount()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      activeEffect = false
      if (countTimer) clearTimeout(countTimer)
      document.removeEventListener('visibilitychange', handleVisibility)
      unsubscribe()
    }
  }, [resolvedFamilyId, realtimeList, session?.user.id, reportListReady, reportPendingCount])

  useEffect(() => {
    if (!session) {
      setWeather(null)
      setWeatherPreferenceLoadedUserId('')
      setWeatherBusy(false)
      setWeatherError('')
      setLocationDraft('')
      return
    }
    const userId = session.user.id
    let active = true
    setWeather(null)
    setLocationDraft('')
    setLocationOpen(false)
    setWeatherPreferenceLoadedUserId('')
    setWeatherBusy(true)
    setWeatherError('')
    setLocationHint('')
    void restoreSavedWeather(
      userId,
      loadUserWeatherPreference,
      location => loadWeather(location, location.label, userId),
      location => { if (active) setLocationDraft(location.label) },
    ).then(result => {
      if (!active) return
      if (result) {
        setLocationDraft(result.location.label)
        setWeather(result.weather)
      } else if (!('geolocation' in navigator)) {
        setWeatherError('Platsinformation saknas i den här webbläsaren. Ange en ort manuellt.')
      }
    }).catch(error => {
      if (active) {
        setWeatherError(friendlyError(error, 'Den sparade väderplatsen kunde inte hämtas. Välj en ort och försök igen.'))
        setLocationOpen(true)
      }
    }).finally(() => {
      if (active) {
        setWeatherBusy(false)
        setWeatherPreferenceLoadedUserId(userId)
      }
    })
    return () => { active = false }
  }, [session?.user.id])

  async function signIn(email: string, password: string) {
    setAuthBusy(true); setAuthError(''); setAuthNotice('')
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password })
      if (data.session) {
        setSession(data.session)
        navigate(appPathWithInvitation(invitationId, invitationToken), { replace: true })
      }
      if (error) setAuthError(friendlyError(error, 'Det gick inte att logga in. Kontrollera uppgifterna och försök igen.'))
    } catch (error) {
      setAuthError(friendlyError(error, 'Kunde inte ansluta till FamilyHub. Försök igen.'))
    } finally { setAuthBusy(false) }
  }

  async function signUp(email: string, password: string, displayName: string) {
    setAuthBusy(true); setAuthError(''); setAuthNotice('')
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { display_name: displayName },
          emailRedirectTo: invitationId
            ? invitationAuthReturnUrl(window.location.origin, '/app', invitationId)
            : new URL('/app', window.location.origin).toString(),
        },
      })
      if (data.session) {
        setSession(data.session)
        navigate(appPathWithInvitation(invitationId, invitationToken), { replace: true })
      }
      if (error) setAuthError(friendlyError(error, 'Det gick inte att skapa kontot. Kontrollera uppgifterna och försök igen.'))
      else if (data.session) setAuthNotice(invitationId ? 'Kontot är skapat. Vi ansluter dig till familjen…' : 'Kontot är skapat. Nu kan du sätta upp er familj.')
      else setAuthNotice(invitationId
        ? 'Kontot är registrerat. Bekräfta e-posten så ansluter vi dig automatiskt till familjen.'
        : 'Kontot är registrerat. Kontrollera din e-post för att bekräfta adressen och logga sedan in.')
    } catch (error) {
      setAuthError(friendlyError(error, 'Kunde inte ansluta till FamilyHub. Försök igen.'))
    } finally { setAuthBusy(false) }
  }

  async function signOut() {
    setAuthBusy(true); setAuthError('')
    try {
      const { error } = await supabase.auth.signOut()
      if (error) setAuthError(friendlyError(error, 'Det gick inte att logga ut. Försök igen.'))
    } catch (error) {
      setAuthError(friendlyError(error, 'Kunde inte ansluta till FamilyHub. Försök igen.'))
    } finally { setAuthBusy(false) }
  }

  async function createFamily(name: string) {
    setFamilyBusy(true); setFamilyError('')
    try {
      const { error } = await supabase.rpc('create_family', { family_name: name })
      if (error) {
        setFamilyError(friendlyError(error, 'Familjen kunde inte skapas. Försök igen.'))
        return
      }
      const snapshot = await loadAccount(session!.user)
      setAccount(snapshot)
    } catch (error) {
      setFamilyError(friendlyError(error, 'Familjen kunde inte skapas eller läsas in. Försök igen.'))
    } finally { setFamilyBusy(false) }
  }

  async function retryAccountLoad() {
    if (!session) return
    setAccountBusy(true); setAccountError('')
    try { setAccount(await loadAccount(session.user)) }
    catch (error) { setAccountError(friendlyError(error, 'Det gick inte att läsa din profil. Försök igen.')) }
    finally { setAccountBusy(false) }
  }

  function useInvitation(linkOrToken: string) {
    const token = extractInvitationToken(linkOrToken)
    const id = extractInvitationId(linkOrToken)
    if (!token && !id) { setInvitationError('Inbjudningslänken känns inte igen.'); return }
    const email = id ? extractInvitedEmail(linkOrToken) : null
    setInvitationLinkOpened(true); setInvitationPreview(null); setInvitationError(''); setInvitationRetryable(false); setInvitationToken(token); setInvitationId(id); setInvitedEmail(email)
    const invitationFragment = id ? `invitation_id=${id}${email ? `&email=${encodeURIComponent(email)}` : ''}` : `invite=${token}`
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#${invitationFragment}`)
  }

  async function joinInvitation() {
    if (!invitationToken || !session) return
    setInvitationBusy(true); setInvitationError('')
    try {
      const accepted = await acceptInvitation(invitationToken)
      const snapshot = await loadAccount(session.user)
      setAccount(snapshot); setActiveFamilyId(accepted.family_id); setInvitationToken(null); setInvitationPreview(null)
      window.history.replaceState(window.history.state, '', clearInvitationFromUrl(window.location.href))
      setActive('Översikt')
    } catch (error) {
      setInvitationError(friendlyError(error, 'Inbjudan kunde inte accepteras. Kontrollera att din e-postadress är bekräftad.'))
    } finally { setInvitationBusy(false) }
  }

  const clearInvitation = () => {
    autoAcceptingInvitationId.current = null
    setInvitationId(null); setInvitedEmail(null); setInvitationToken(null); setInvitationPreview(null); setInvitationError(''); setInvitationRetryable(false); setInvitationLinkOpened(false)
    window.history.replaceState(window.history.state, '', clearInvitationFromUrl(window.location.href))
  }

  function retryInvitationAcceptance() {
    autoAcceptingInvitationId.current = null
    setInvitationError(''); setInvitationRetryable(false)
    setInvitationRetryCount(count => count + 1)
  }

  const authElement = (mode: AuthRouteMode) => <AuthScreen
    mode={mode}
    busy={authBusy}
    error={authError || invitationError}
    notice={authNotice}
    invitation={invitationLinkOpened}
    invitedEmail={invitedEmail}
    onLogin={signIn}
    onSignup={signUp}
    onModeChange={nextMode => navigate(authPathForMode(nextMode, location.search, location.hash))}
  />

  if (authLoading) {
    if (location.pathname === '/' && !invitationLinkOpened && !location.search && !location.hash) return <LandingPage />
    return <main className="screen-state"><div className="screen-state-theme"><ThemeToggle/></div><span className="screen-spinner"/><p>Kontrollerar din inloggning…</p></main>
  }
  if (invitationLinkOpened && !invitationId && !invitationToken && invitationError) return <InvitationJoin preview={null} loading={false} busy={false} error={invitationError} onAccept={() => undefined} onCancel={clearInvitation}/>
  if (!session) return <Routes>
    <Route path="/" element={invitationLinkOpened ? <Navigate to={authPathForMode('signup', location.search, location.hash)} replace/> : <LandingPage/>}/>
    <Route path="/login" element={invitationLinkOpened ? <Navigate to={authPathForMode('signup', location.search, location.hash)} replace/> : authElement('login')}/>
    <Route path="/signup" element={authElement('signup')}/>
    <Route path="/app" element={<Navigate to={authPathForProtectedApp(location.search, location.hash, invitationLinkOpened)} replace/>}/>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes>
  if (accountBusy) return <main className="screen-state"><div className="screen-state-theme"><ThemeToggle/></div><span className="screen-spinner"/><p>Hämtar din familj…</p></main>
  if (accountError || !account) return <main className="screen-state"><div className="screen-state-theme"><ThemeToggle/></div><div className="state-card"><span className="panel-overline">FAMILYHUB</span><h1>Vi kunde inte läsa din profil</h1><p>{accountError || 'Något gick fel. Försök igen.'}</p><div className="state-actions"><button className="button button-dark" onClick={retryAccountLoad}>Försök igen</button><button className="text-action" onClick={signOut}>Logga ut</button></div></div></main>
  if (invitationId) return invitationBusy || !invitationError
    ? <main className="screen-state"><div className="screen-state-theme"><ThemeToggle/></div><span className="screen-spinner"/><p>Ansluter dig till familjen…</p></main>
    : <main className="screen-state"><div className="screen-state-theme"><ThemeToggle/></div><section className="state-card"><span className="panel-overline">FAMILYHUB · INBJUDAN</span><h1>Vi kunde inte ansluta dig</h1><p>{invitationError}</p><div className="state-actions">{invitationRetryable && <button className="button button-dark" onClick={retryInvitationAcceptance}>Försök igen</button>}<button className={invitationRetryable ? 'text-action' : 'button button-dark'} onClick={clearInvitation}>Till FamilyHub</button><button className="text-action" onClick={signOut}>Logga ut</button></div></section></main>
  if (invitationToken) return <InvitationJoin preview={invitationPreview} loading={invitationLoading} busy={invitationBusy} error={invitationError} onAccept={() => void joinInvitation()} onCancel={clearInvitation}/>
  if (location.pathname !== '/app') return <Navigate to="/app" replace/>
  if (!account.families.length) return <FamilyOnboarding displayName={account.profile.display_name} busy={familyBusy} error={familyError} signOutError={authError} onCreateFamily={createFamily} onUseInvitation={useInvitation} onSignOut={signOut}/>

  const activeFamily: FamilySummary = account.families.find(family => family.id === activeFamilyId) ?? account.families[0]
  const isFamilyManagement = active === 'Familj'
  const visibleWeather = weather?.userId === session.user.id ? weather : null
  const weatherPreferenceLoading = weatherPreferenceLoadedUserId !== session.user.id

  const profileInitial = account.profile.display_name.trim().charAt(0).toLocaleUpperCase('sv-SE') || '•'

  async function findCityWeather(city: string) {
    if (!city.trim()) return
    setLocationBusy(true); setWeatherBusy(true); setWeatherError(''); setLocationHint('')
    try {
      const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: city.trim(), count: '1', language: 'sv', format: 'json' })}`)
      if (!response.ok) throw new Error('Orten kunde inte sökas just nu.')
      const data = await response.json() as GeocodeResult
      const result = data.results?.[0]
      if (!result) throw new Error('Hittade ingen ort med det namnet. Prova igen.')
      const label = [result.name, result.admin1, result.country].filter(Boolean).join(', ')
      const location: SavedWeatherLocation = { latitude: result.latitude, longitude: result.longitude, label }
      setLocationDraft(city.trim())
      let saved = true
      try { await saveUserWeatherPreference(session!.user.id, location) }
      catch {
        saved = false
        setWeatherError('Platsen kunde inte sparas. Kontrollera anslutningen och välj orten igen.')
      }
      setWeather(await loadWeather(location, label, session!.user.id))
      if (saved) setLocationOpen(false)
    } catch (error) {
      setWeatherError(error instanceof Error ? error.message : 'Något gick fel när vädret skulle hämtas.')
    } finally { setLocationBusy(false); setWeatherBusy(false) }
  }

  function useDeviceLocation() {
    setWeatherError(''); setLocationHint(''); setWeatherBusy(true); setLocationBusy(true)
    if (!navigator.geolocation) {
      setWeatherError('Platsinformation är inte tillgänglig i den här webbläsaren. Ange en ort manuellt.')
      setWeatherBusy(false); setLocationBusy(false); return
    }
    navigator.geolocation.getCurrentPosition(async position => {
      try {
        const coords = { latitude: position.coords.latitude, longitude: position.coords.longitude }
        const label = await reverseGeocodeWeatherPlace(coords).catch(() => 'Din plats')
        const location: SavedWeatherLocation = { ...coords, label }
        setLocationDraft(label)
        let saved = true
        try { await saveUserWeatherPreference(session!.user.id, location) }
        catch {
          saved = false
          setWeatherError('Platsen kunde inte sparas. Kontrollera anslutningen och välj platsen igen.')
        }
        setWeather(await loadWeather(coords, label, session!.user.id))
        setLocationHint('Visar väder för din aktuella plats.')
        if (saved) setLocationOpen(false)
      } catch (error) {
        setWeatherError(error instanceof Error ? error.message : 'Vädret kunde inte hämtas just nu.')
      } finally { setWeatherBusy(false); setLocationBusy(false) }
    }, error => {
      const message = error.code === error.PERMISSION_DENIED
        ? 'Platsåtkomst nekades. Ange en ort manuellt eller ändra behörigheten i webbläsaren.'
        : error.code === error.POSITION_UNAVAILABLE ? 'Din plats kunde inte hittas. Ange en ort manuellt.' : 'Det tog för lång tid att hitta din plats. Försök igen eller ange en ort.'
      setWeatherError(message); setLocationOpen(true); setWeatherBusy(false); setLocationBusy(false)
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 })
  }

  const addTask = () => {
    if (!draft.trim()) return
    setTasks([...tasks, { id: Date.now(), title: draft.trim(), meta: 'Idag · Tillagd nyss', done: false }])
    setDraft(''); setNewItem(false)
  }
  const dateParts = new Intl.DateTimeFormat('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' }).formatToParts(new Date())
  const weekdayShort = dateParts.find(part => part.type === 'weekday')?.value.replace('.', '').toUpperCase() ?? ''
  const dayNumber = dateParts.find(part => part.type === 'day')?.value ?? ''
  const greetingName = account.profile.display_name.trim().split(/\s+/)[0]
  const visiblePendingItemCount = pendingItemCount?.familyId === activeFamily.id ? pendingItemCount.count : null

  return <div className="app-shell">
    <aside className="sidebar">
      <Link className="brand" to="/app" aria-label="FamilyHub, startsida"><img className="brand-mark" src="/familyhub-icon-512.png" alt="" /><span>family<span className="brand-light">hub</span></span></Link>
      <div className="workspace-label">ERT HEM</div>
      <nav className="nav-list" aria-label="Huvudmeny">{navItems.map(item => <button key={item.label} aria-label={item.label === 'Inköpslista' && visiblePendingItemCount !== null ? `${item.label}, ${visiblePendingItemCount} varor` : item.label} title={item.label} className={`nav-item ${active === item.label ? 'selected' : ''}`} onClick={() => setActive(item.label)}><Icon name={item.icon}/><span>{item.label}</span>{item.label === 'Inköpslista' && visiblePendingItemCount !== null && visiblePendingItemCount > 0 && <span className="nav-count">{visiblePendingItemCount}</span>}</button>)}</nav>
      <div className="sidebar-bottom"><button aria-label="Familjemedlemmar" title="Familjemedlemmar" className={`nav-item ${isFamilyManagement ? 'selected' : ''}`} onClick={() => setActive('Familj')}><Icon name="settings"/><span>Familjemedlemmar</span></button><div className="profile-row"><div className="avatar profile-avatar">{profileInitial}</div><div><strong>{account.profile.display_name}</strong><small>{activeFamily.role === 'admin' ? 'Familjeadmin' : activeFamily.role === 'child' ? 'Barn' : 'Familjemedlem'}</small></div><button aria-label="Logga ut" title="Logga ut" onClick={signOut} className="icon-button"><Icon name="logout" size={17}/></button></div></div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div className="mobile-brand"><img className="brand-mark" src="/familyhub-icon-512.png" alt="" /><span>family<span className="brand-light">hub</span></span></div><div className="breadcrumb">{activeFamily.name} <span>/</span> <b>{active}</b></div><div className="top-actions"><div className="today-pill"><Icon name="calendar" size={16}/> <span>{dateLong}</span></div><div className="weather-wrap"><button className="weather-pill" onClick={() => setLocationOpen(!locationOpen)} aria-expanded={locationOpen} aria-label="Väder och platsinställningar">{weatherBusy || weatherPreferenceLoading ? <span className="weather-spinner"/> : <Icon name={visibleWeather && visibleWeather.code <= 3 ? 'sun' : 'cloud'} size={18}/>}<span>{visibleWeather ? `${visibleWeather.temperature}°` : 'Väder'} <small>{weatherBusy ? 'Hämtar…' : visibleWeather?.location ?? 'Ange plats'}</small></span></button>{locationOpen && <div className="location-popover"><div className="location-popover-title"><Icon name="pin" size={16}/><b>Väder och plats</b></div><p>{weatherError || locationHint || (visibleWeather ? `Väder för ${visibleWeather.location}.` : 'Använd din plats eller välj en ort för lokalt väder.')}</p>{visibleWeather && <div className="weather-detail">{weatherDescription(visibleWeather.code)} <strong>{visibleWeather.temperature}°C</strong></div>}<button className="location-button" onClick={useDeviceLocation} disabled={locationBusy || weatherPreferenceLoading}><Icon name="pin" size={15}/>{locationBusy ? 'Hämtar plats…' : 'Använd min plats'}</button><form onSubmit={event => { event.preventDefault(); void findCityWeather(locationDraft) }}><label htmlFor="location-input">Eller ange ort</label><div className="location-form"><input id="location-input" value={locationDraft} onChange={event => setLocationDraft(event.target.value)} placeholder="Sök efter en ort" disabled={weatherPreferenceLoading}/><button type="submit" disabled={locationBusy || weatherPreferenceLoading || !locationDraft.trim()} aria-label="Sök ort"><Icon name="arrow" size={16}/></button></div></form></div>}</div><InstallGuide platform={getInstallPlatform(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)} canInstall={pwaInstall.canInstall} installed={pwaInstall.installed} onInstall={pwaInstall.install}/><ThemeToggle/><div className="avatar profile-avatar top-profile">{profileInitial}</div><button className="icon-button top-logout" aria-label="Logga ut" title="Logga ut" onClick={signOut}><Icon name="logout" size={17}/></button></div></header>
      {authError && <div className="session-alert" role="alert">{authError}<button onClick={() => setAuthError('')} aria-label="Stäng meddelande">×</button></div>}
      {isFamilyManagement ? <FamilyManagement familyId={activeFamily.id} familyName={activeFamily.name} currentUserId={session.user.id} isAdmin={activeFamily.role === 'admin'} onUseInvitation={useInvitation}/> : active === 'Inköpslista' ? <ShoppingList key={activeFamily.id} familyId={activeFamily.id} familyName={activeFamily.name} userId={session.user.id} onPendingCountChange={reportPendingCount} onListReady={reportListReady}/> : <div className="content-wrap">
        <section className="welcome-row"><div><div className="eyebrow">{dateLong.toLocaleUpperCase('sv-SE')} <span className="eyebrow-dot">·</span> {activeFamily.name.toLocaleUpperCase('sv-SE')}</div><h1>{dashboardGreeting}, {greetingName} <span className="wave">✳</span></h1><p>Här är familjens planer för dagen.</p></div><button className="button button-dark" onClick={() => setNewItem(true)}><Icon name="plus" size={18}/><span className="quick-add-full">Lägg till på dagen</span><span className="quick-add-short">Lägg till</span></button></section>
        <section className="summary-grid" aria-label="Familjens översikt">
          <article className="summary-card">
            <div className="summary-top"><span className="summary-icon icon-blue"><Icon name="calendar"/></span><span className="summary-kicker">IDAG</span></div>
            <strong className="summary-number">Dagens agenda</strong>
            <div className="summary-footer">Familjens planer, samlade</div>
          </article>
          <article className="summary-card">
            <div className="summary-top"><span className="summary-icon icon-cyan"><Icon name="check"/></span><span className="summary-kicker">TILLSAMMANS</span></div>
            <strong className="summary-number">Familjeuppgifter</strong>
            <div className="summary-footer">Små saker, gjorda tillsammans</div>
          </article>
          <button className="summary-card grocery-card grocery-link" aria-label={visiblePendingItemCount === null ? 'Inköpslistan' : `${visiblePendingItemCount} varor i inköpslistan`} onClick={() => setActive('Inköpslista')}>
            <div className="summary-top"><span className="summary-icon icon-indigo"><Icon name="basket"/></span><span className="summary-kicker">INKÖP</span></div>
            <strong className="summary-number">{visiblePendingItemCount === null ? 'Inköpslistan' : `${visiblePendingItemCount} ${visiblePendingItemCount === 1 ? 'vara' : 'varor'} i inköpslistan`}</strong>
            <div className="summary-footer">Familjens gemensamma inköpslista</div>
          </button>
        </section>

        <section className="dashboard-grid"><div className="panel agenda-panel"><div className="panel-heading"><div><div className="panel-overline">DAGENS PLAN</div><h2>Dagens agenda</h2></div><button className="text-action" onClick={() => setActive('Kalender')}>Hela kalendern <Icon name="arrow" size={15}/></button></div><div className="agenda-date"><span className="date-square"><b>{weekdayShort}</b><strong>{dayNumber}</strong></span><span><b>{dayName.charAt(0).toUpperCase() + dayName.slice(1)}</b><small>{dateShort} · Idag</small></span><span className="agenda-weather">{visibleWeather && <><Icon name={visibleWeather.code <= 3 ? 'sun' : 'cloud'} size={16}/> {visibleWeather.temperature}°</>}</span></div><div className="event-list">{events.length ? events.map(event => <div className={'event-row ' + event.color} key={event.title}><time>{event.time}</time><span className={'event-marker ' + event.color}/><div className={'event-icon ' + event.color}>{event.icon}</div><div className="event-info"><b>{event.title}</b><small>Familjens kalender</small></div><button aria-label={'Fler alternativ för ' + event.title} className="icon-button event-more"><Icon name="more" size={18}/></button></div>) : <p className="agenda-empty">Inga planerade händelser ännu.</p>}</div><button className="agenda-add" onClick={() => setActive('Kalender')}><Icon name="plus" size={16}/> Lägg till händelse</button></div>

        <div className="right-column"><div className="panel tasks-panel"><div className="panel-heading"><div><div className="panel-overline">SMÅ SAKER, GJORDA</div><h2>Familjeuppgifter <span className="heading-count">{tasks.filter(task => !task.done).length}</span></h2></div><button className="icon-button" aria-label="Fler alternativ för uppgifter"><Icon name="more"/></button></div><div className="task-list">{tasks.length ? tasks.map(task => <label key={task.id} className={'task-row ' + (task.done ? 'task-done' : '')}><input type="checkbox" checked={task.done} onChange={() => setTasks(tasks.map(item => item.id === task.id ? { ...item, done: !item.done } : item))}/><span className="custom-check"><Icon name="check" size={13}/></span><span className="task-copy"><b>{task.title}</b><small>{task.meta}</small></span></label>) : <p className="task-empty">Inga uppgifter ännu.</p>}</div><button className="add-task" onClick={() => setNewItem(true)}><Icon name="plus" size={16}/> Lägg till uppgift</button></div>
          <div className="quote-card"><div className="quote-art"><span className="sun-disc"/><span className="hill hill-one"/><span className="hill hill-two"/><span className="hill hill-three"/></div><div className="quote-copy"><span className="quote-label"><Icon name="sparkle" size={14}/> EN LITEN PÅMINNELSE</span><p>”Det bästa med minnen är att skapa dem.”</p><small>Ge plats åt något fint idag.</small></div></div>
        </div></section>
        <footer className="page-footer"><span>För vardagens små ögonblick.</span><span>FamilyHub <b>·</b> {activeFamily.name}</span></footer>
      </div>}
    </main>
    <nav className="mobile-nav" aria-label="Mobilmeny">{navItems.slice(0, 4).map(item => <button key={item.label} onClick={() => setActive(item.label)} className={active === item.label ? 'mobile-active' : ''}><Icon name={item.icon} size={20}/><span>{item.label}</span></button>)}<button onClick={() => setActive('Familj')} className={active === 'Familj' ? 'mobile-active' : ''}><Icon name="settings" size={20}/><span>Familjemedlemmar</span></button></nav>
    {newItem && <div className="modal-backdrop" onClick={() => setNewItem(false)}><form className="quick-modal" onSubmit={event => { event.preventDefault(); addTask() }} onClick={event => event.stopPropagation()}><button type="button" className="modal-close" onClick={() => setNewItem(false)}>×</button><span className="panel-overline">ALLA HJÄLPS ÅT</span><h2>Lägg till en uppgift</h2><p>Samla familjen kring allt som behöver göras.</p><input autoFocus value={draft} onChange={event => setDraft(event.target.value)} placeholder="Vad behöver göras?"/><button className="button button-dark" type="submit"><Icon name="plus" size={17}/> Lägg till uppgift</button></form></div>}
  </div>
}
