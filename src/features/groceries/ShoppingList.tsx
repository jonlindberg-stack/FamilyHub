import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { shoppingList } from '../../lib/shoppingListApi'
import { findExistingGroceryItem, getExistingListProductDisposition, splitShoppingItems, type ShoppingItem, type ShoppingSnapshot } from '../../lib/shoppingList'
import { getGroceryQuickPicks, getGrocerySuggestions, makeCustomGroceryProduct, resolveEnterProduct, type GrocerySuggestion } from '../../lib/grocerySuggestions'
import { calculateGroceryPurchaseForecasts, type GroceryPurchaseForecast } from '../../lib/groceryPurchaseForecast'
import { groceryForecastDismissals } from '../../lib/groceryForecastDismissalsApi'
import { filterDismissedPurchaseForecasts, mergeForecastDismissal, type GroceryForecastDismissal } from '../../lib/groceryForecastDismissals'
import { formatPurchaseIntervalLabel, groceryForecastAddLabel, purchaseForecastStatusLabel } from '../../lib/groceryText'
import { GROCERY_LIST_SYNC_EVENT, subscribeToGroceryForecastDismissals, type GroceryListSyncNotice } from '../../lib/groceryListRealtime'
import { normalizeGroceryItemKey } from '../../lib/groceryCatalog'
import { supabase } from '../../lib/supabase'

type Props = { familyId: string; familyName: string; userId: string; onPendingCountChange: (familyId: string, count: number | null) => void; onListReady: (familyId: string, listId: string) => void }

export function ShoppingList({ familyId, familyName, userId, onPendingCountChange, onListReady }: Props) {
  const [snapshot, setSnapshot] = useState<ShoppingSnapshot | null>(null)
  const snapshotRef = useRef<ShoppingSnapshot | null>(null)
  const [forecastDismissals, setForecastDismissals] = useState<GroceryForecastDismissal[] | null>(null)
  const [forecastDismissalError, setForecastDismissalError] = useState('')
  const [dismissingForecastKeys, setDismissingForecastKeys] = useState<Set<string>>(() => new Set())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(0)
  const [editingQuantity, setEditingQuantity] = useState<string | null>(null)
  const [quantityDraft, setQuantityDraft] = useState('')
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null)
  const adding = useRef(false)
  const quantitySaving = useRef(false)
  const nameInput = useRef<HTMLInputElement>(null)
  const forecastDismissalRevision = useRef(0)
  const dismissingForecastKeysRef = useRef(new Set<string>())

  function commitSnapshot(next: ShoppingSnapshot | null) {
    snapshotRef.current = next
    setSnapshot(next)
    if (next) {
      onListReady(familyId, next.list.id)
      onPendingCountChange(familyId, splitShoppingItems(next.items).pending.length)
    } else {
      onPendingCountChange(familyId, null)
    }
  }

  const loadForecastDismissals = useCallback(async () => {
    const revision = ++forecastDismissalRevision.current
    try {
      const dismissals = await groceryForecastDismissals.list(familyId)
      if (revision !== forecastDismissalRevision.current) return
      setForecastDismissals(dismissals)
      setForecastDismissalError('')
    } catch {
      if (revision === forecastDismissalRevision.current) {
        setForecastDismissalError('Familjens prognosval kunde inte synkas. Försök igen.')
      }
    }
  }, [familyId])

  useEffect(() => {
    let active = true
    let connected = false
    setForecastDismissals(null)
    setForecastDismissalError('')
    const unsubscribe = subscribeToGroceryForecastDismissals(supabase, familyId, dismissal => {
      if (!active) return
      forecastDismissalRevision.current += 1
      setForecastDismissals(current => mergeForecastDismissal(current ?? [], dismissal))
      setForecastDismissalError('')
    }, status => {
      if (!active) return
      if (status === 'SUBSCRIBED') {
        connected = true
        void loadForecastDismissals()
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        connected = false
        setForecastDismissalError('Familjens prognoser kunde inte synkas just nu.')
      }
    })
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && connected) void loadForecastDismissals()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      active = false
      forecastDismissalRevision.current += 1
      document.removeEventListener('visibilitychange', handleVisibility)
      unsubscribe()
    }
  }, [familyId, loadForecastDismissals])

  async function dismissPurchaseForecast(forecast: GroceryPurchaseForecast) {
    const key = normalizeGroceryItemKey(forecast.productName)
    if (!key || dismissingForecastKeysRef.current.has(key)) return
    dismissingForecastKeysRef.current.add(key)
    setDismissingForecastKeys(new Set(dismissingForecastKeysRef.current))
    setForecastDismissalError('')
    try {
      const dismissal = await groceryForecastDismissals.upsert(familyId, forecast.productName, forecast.lastPurchasedAt)
      forecastDismissalRevision.current += 1
      setForecastDismissals(current => mergeForecastDismissal(current ?? [], dismissal))
    } catch {
      setForecastDismissalError('Förslaget kunde inte döljas. Kontrollera anslutningen och försök igen.')
    } finally {
      dismissingForecastKeysRef.current.delete(key)
      setDismissingForecastKeys(new Set(dismissingForecastKeysRef.current))
    }
  }

  async function refresh(showLoading = true) {
    if (showLoading) setLoading(true)
    setError('')
    try {
      const data = await shoppingList.load(familyId)
      commitSnapshot(data)
    } catch {
      onPendingCountChange(familyId, null)
      setError('Inköpslistan kunde inte hämtas. Kontrollera anslutningen och försök igen.')
    }
    finally { setLoading(false) }
  }

  useEffect(() => {
    let active = true
    setLoading(true); setError(''); commitSnapshot(null)
    void shoppingList.load(familyId).then(data => {
      if (active) {
        commitSnapshot(data)
      }
    }).catch(() => {
      if (active) {
        onPendingCountChange(familyId, null)
        setError('Inköpslistan kunde inte hämtas. Kontrollera anslutningen och försök igen.')
      }
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [familyId, onPendingCountChange, onListReady])

  useEffect(() => {
    async function reconcile(listId: string, refreshHistory: boolean) {
      try {
        const [items, history] = await Promise.all([
          shoppingList.getItems(listId),
          refreshHistory ? shoppingList.getHistory(familyId) : Promise.resolve(null),
        ])
        const current = snapshotRef.current
        if (!current || current.list.id !== listId) return
        commitSnapshot({ ...current, items, ...(history ? { history } : {}) })
        setError('')
      } catch {
        onPendingCountChange(familyId, null)
        setError('Inköpslistan kunde inte synkas. Kontrollerar igen när anslutningen återställs.')
      }
    }

    function handleSync(event: Event) {
      const notice = (event as CustomEvent<GroceryListSyncNotice>).detail
      if (notice.familyId !== familyId || snapshotRef.current?.list.id !== notice.listId) return
      if (notice.reconcile) {
        void reconcile(notice.listId, true)
        return
      }

      const change = notice.change
      if (!change) return
      const current = snapshotRef.current
      if (!current || current.list.id !== notice.listId) return
      const previousItem = current.items.find(item => item.id === change.item.id)
      const refreshHistory = change.refreshHistory || (
        change.eventType === 'UPDATE' && previousItem?.is_completed === false && change.item.is_completed
      )
      const items = change.item.deleted_at
        ? current.items.filter(item => item.id !== change.item.id)
        : current.items.some(item => item.id === change.item.id)
          ? current.items.map(item => item.id === change.item.id ? change.item : item)
          : [...current.items, change.item].sort((a, b) => a.created_at.localeCompare(b.created_at))
      commitSnapshot({ ...current, items })
      if (refreshHistory) {
        void shoppingList.getHistory(familyId).then(history => {
          const latest = snapshotRef.current
          if (latest?.list.id === notice.listId) commitSnapshot({ ...latest, history })
        }).catch(() => {
          onPendingCountChange(familyId, null)
          setError('Köphistoriken kunde inte synkas ännu. Försök igen när anslutningen är tillbaka.')
        })
      }
    }

    window.addEventListener(GROCERY_LIST_SYNC_EVENT, handleSync)
    return () => window.removeEventListener(GROCERY_LIST_SYNC_EVENT, handleSync)
  }, [familyId, onPendingCountChange, onListReady])

  async function addProduct(product: GrocerySuggestion | ReturnType<typeof makeCustomGroceryProduct>) {
    if (!snapshot || !product || adding.current) return
    adding.current = true; setBusy(true); setError('')
    try {
      const result = await shoppingList.add(snapshot.list.id, { name: product.name, quantity, added_by: userId })
      if (result.status === 'added') { setName(''); setQuantity('') }
      else if (result.status === 'exists') await selectExistingItem(result.item)
      else return
      setActiveSuggestionIndex(0)
      await refresh(false)
      if (result.status === 'added') nameInput.current?.focus()
    } catch { setError('Varan kunde inte läggas till. Försök igen.') }
    finally { adding.current = false; setBusy(false) }
  }

  function submitProduct(event: FormEvent) {
    event.preventDefault()
    const product = resolveEnterProduct(name, suggestions, activeSuggestionIndex)
    if (product) void addProduct(product)
  }

  async function updateItem(update: () => Promise<void>) {
    setBusy(true); setError('')
    try { await update(); await refresh(false) }
    catch { setError('Ändringen kunde inte sparas. Försök igen.') }
    finally { setBusy(false) }
  }

  async function saveQuantity(item: ShoppingItem) {
    if (quantitySaving.current) return
    if ((quantityDraft.trim() || '') === (item.quantity ?? '')) { setEditingQuantity(null); return }
    quantitySaving.current = true
    await updateItem(() => shoppingList.setQuantity(item.id, quantityDraft))
    quantitySaving.current = false
    setEditingQuantity(null)
  }

  function quantityKeyDown(event: KeyboardEvent<HTMLInputElement>, item: ShoppingItem) {
    if (event.key === 'Enter') { event.preventDefault(); void saveQuantity(item) }
    if (event.key === 'Escape') setEditingQuantity(null)
  }

  function searchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && suggestions.length) {
      event.preventDefault()
      setActiveSuggestionIndex(index => Math.min(index + 1, suggestions.length - 1))
    } else if (event.key === 'ArrowUp' && suggestions.length) {
      event.preventDefault()
      setActiveSuggestionIndex(index => Math.max(index - 1, 0))
    }
  }

  function focusExistingItem(item: ShoppingItem) {
    setName('')
    setQuantity('')
    setEditingQuantity(item.id)
    setQuantityDraft(item.quantity ?? '')
    setHighlightedItemId(item.id)
    window.setTimeout(() => document.getElementById(`shopping-item-${item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0)
    window.setTimeout(() => setHighlightedItemId(current => current === item.id ? null : current), 1800)
  }

  async function reactivateExistingItem(item: ShoppingItem) {
    setBusy(true); setError('')
    try {
      await shoppingList.setCompleted(item, false)
      setName(''); setQuantity(''); setEditingQuantity(null)
      await refresh(false)
      setHighlightedItemId(item.id)
      window.setTimeout(() => document.getElementById(`shopping-item-${item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0)
      window.setTimeout(() => setHighlightedItemId(current => current === item.id ? null : current), 1800)
    } catch { setError('Varan kunde inte läggas tillbaka på listan. Försök igen.') }
    finally { setBusy(false) }
  }

  async function selectExistingItem(item: ShoppingItem) {
    if (getExistingListProductDisposition(item) === 'reactivate') await reactivateExistingItem(item)
    else focusExistingItem(item)
  }

  function chooseProduct(product: GrocerySuggestion | ReturnType<typeof makeCustomGroceryProduct>) {
    if (!product) return
    const existing = findExistingGroceryItem(product.name, items)
    if (existing) void selectExistingItem(existing)
    else void addProduct(product)
  }

  const items = snapshot?.items ?? []
  const { pending, completed } = splitShoppingItems(items)
  const memberNames = new Map((snapshot?.members ?? []).filter(member => member.user_id).map(member => [member.user_id!, member.user_id === userId ? 'dig' : member.display_name]))
  const history = snapshot?.history ?? []
  const suggestions = getGrocerySuggestions(name, history, familyId, { limit: 7, existingItems: items })
  const quickPicks = getGroceryQuickPicks(history, familyId, { limit: 6, existingItems: items })
  const calculatedPurchaseForecasts = calculateGroceryPurchaseForecasts(history, familyId, Date.now(), items)
    .filter((forecast): forecast is GroceryPurchaseForecast & { status: 'approaching' | 'due' } => forecast.status !== 'early')
  const purchaseForecasts = forecastDismissals === null
    ? []
    : filterDismissedPurchaseForecasts(calculatedPurchaseForecasts, forecastDismissals, familyId)

  function renderItem(item: ShoppingItem) {
    const isEditing = editingQuantity === item.id
    return <li id={`shopping-item-${item.id}`} className={`shopping-item ${item.is_completed ? 'shopping-item-done' : ''} ${highlightedItemId === item.id ? 'shopping-item-highlighted' : ''}`} key={item.id}>
      <label className="shopping-check"><input type="checkbox" checked={item.is_completed} disabled={busy} onChange={event => void updateItem(() => shoppingList.setCompleted(item, event.target.checked))}/><span aria-hidden="true"/></label>
      <div className="shopping-item-copy"><strong>{item.name}</strong>{isEditing
        ? <input className="shopping-quantity-edit" aria-label={`Mängd för ${item.name}`} autoFocus value={quantityDraft} onChange={event => setQuantityDraft(event.target.value)} onKeyDown={event => quantityKeyDown(event, item)} onBlur={() => { if (!quantitySaving.current) void saveQuantity(item) }}/>
        : <button className="shopping-quantity" onClick={() => { setEditingQuantity(item.id); setQuantityDraft(item.quantity ?? '') }} aria-label={`Ändra mängd för ${item.name}`}>{item.quantity || 'Lägg till mängd'}</button>}
        {item.added_by && memberNames.has(item.added_by) && <small>Tillagd av {memberNames.get(item.added_by)}</small>}
      </div>
      <button className="shopping-remove" disabled={busy} onClick={() => void updateItem(() => shoppingList.remove(item.id))} aria-label={`Ta bort ${item.name}`} title="Ta bort">×</button>
    </li>
  }

  return <div className="shopping-page">
    <header className="shopping-heading"><div><div className="panel-overline">FAMILJENS LISTA · {familyName.toLocaleUpperCase('sv-SE')}</div><h1>Inköpslista</h1><p>Lägg till det ni behöver, så ser alla det här.</p></div><button className="shopping-refresh" onClick={() => void refresh()} disabled={loading} aria-label="Uppdatera listan">↻</button></header>
    <form className="shopping-add" onSubmit={submitProduct}>
      <div className="shopping-search-wrap">
        <input ref={nameInput} className="shopping-name-input" value={name} onChange={event => { setName(event.target.value); setActiveSuggestionIndex(0) }} onKeyDown={searchKeyDown} placeholder="Vad behöver ni handla?" aria-label="Sök eller lägg till vara" role="combobox" aria-autocomplete="list" aria-expanded={Boolean(name.trim())} aria-controls="grocery-suggestions" aria-activedescendant={suggestions.length ? `grocery-suggestion-${activeSuggestionIndex}` : undefined} maxLength={200} disabled={!snapshot || loading || busy}/>
        {Boolean(name.trim()) && <div className="grocery-suggestions" id="grocery-suggestions" role="listbox" aria-label="Produktförslag">
          {suggestions.map((suggestion, index) => {
            const existing = findExistingGroceryItem(suggestion.name, items)
            const disposition = getExistingListProductDisposition(existing)
            return <button id={`grocery-suggestion-${index}`} className={`grocery-suggestion ${activeSuggestionIndex === index ? 'grocery-suggestion-active' : ''} ${disposition === 'already-listed' ? 'grocery-suggestion-existing' : ''}`} key={suggestion.id} type="button" role="option" aria-selected={activeSuggestionIndex === index} disabled={busy} onMouseEnter={() => setActiveSuggestionIndex(index)} onClick={() => chooseProduct(suggestion)}><span className="grocery-suggestion-copy"><strong>{suggestion.name}</strong><small>{suggestion.category}</small></span>{disposition === 'already-listed' ? <span className="grocery-existing-status">Ligger redan i listan{existing?.quantity ? ` · ${existing.quantity}` : ''}</span> : <span className="grocery-suggestion-meta">{disposition === 'reactivate' && existing?.quantity ? <small>{existing.quantity}</small> : suggestion.defaultUnit && <small>{suggestion.defaultUnit}</small>}<span>＋ Lägg till</span></span>}</button>
          })}
          <button className="grocery-custom-suggestion" type="button" disabled={busy} onClick={() => chooseProduct(makeCustomGroceryProduct(name))}>Lägg till “{name.trim()}” som egen vara <span>＋</span></button>
        </div>}
      </div>
      <input className="shopping-add-quantity" value={quantity} onChange={event => setQuantity(event.target.value)} placeholder="Mängd" aria-label="Mängd (valfritt)" maxLength={80} disabled={!snapshot || loading || busy}/>
      <button className="button button-dark" type="submit" disabled={!name.trim() || !snapshot || loading || busy}><span aria-hidden="true">＋</span><span>Lägg till</span></button>
    </form>
    {forecastDismissalError && <div className="shopping-error" role="alert"><span>{forecastDismissalError}</span><button type="button" onClick={() => void loadForecastDismissals()}>Försök igen</button></div>}
    {!name.trim() && !loading && snapshot && purchaseForecasts.length > 0 && <section className="grocery-forecasts" aria-labelledby="grocery-forecasts-heading">
      <div className="grocery-forecasts-heading"><h2 id="grocery-forecasts-heading">{'Dags att fylla p\u00e5?'}</h2></div>
      <ul>{purchaseForecasts.map(forecast => {
        const forecastKey = normalizeGroceryItemKey(forecast.productName)
        return <li className="grocery-forecast-row" key={forecastKey}>
        <button type="button" className="grocery-forecast" disabled={busy} onClick={() => chooseProduct(makeCustomGroceryProduct(forecast.productName))}>
          <span className="grocery-forecast-product"><strong>{forecast.productName}</strong><small>{formatPurchaseIntervalLabel(forecast.medianIntervalDays)}</small></span>
          <span className={`grocery-forecast-status ${forecast.status === 'due' ? 'grocery-forecast-status-due' : ''}`}>{purchaseForecastStatusLabel(forecast.status)}</span>
          <span className="grocery-forecast-action">{groceryForecastAddLabel}</span>
        </button>
        <button type="button" className="grocery-forecast-dismiss" aria-label={`Dölj ${forecast.productName} från familjens prognoser`} title="Dölj för familjen" disabled={busy || dismissingForecastKeys.has(forecastKey)} onClick={() => void dismissPurchaseForecast(forecast)}>×</button>
      </li>})}</ul>
    </section>}
    {!name.trim() && !loading && snapshot && <div className="grocery-quick-picks" aria-label="Vanliga varor"><span>Snabbval</span>{quickPicks.map(product => {
      const existing = findExistingGroceryItem(product.name, items)
      const disposition = getExistingListProductDisposition(existing)
      return <button className={disposition === 'already-listed' ? 'grocery-quick-existing' : ''} key={product.id} type="button" disabled={busy} onClick={() => chooseProduct(product)}><span>{product.name}</span>{disposition === 'already-listed' && <small>Ligger redan i listan</small>}</button>
    })}</div>}
    {error && <div className="shopping-error" role="alert">{error}<button onClick={() => void refresh()} disabled={loading}>Försök igen</button></div>}
    {loading ? <div className="shopping-state"><span className="screen-spinner"/><p>Hämtar inköpslistan…</p></div> : snapshot && <>
      {!items.length ? <div className="shopping-empty"><span className="shopping-empty-icon">✓</span><h2>Listan är tom</h2><p>Skriv in en vara ovan. Du kan lämna mängden tom.</p></div> : <div className="shopping-sections">
        <section><div className="shopping-section-heading"><h2>Att köpa</h2><span>{pending.length}</span></div>{pending.length ? <ul>{pending.map(renderItem)}</ul> : <p className="shopping-section-empty">Allt är inköpt.</p>}</section>
        {completed.length > 0 && <section className="shopping-completed"><div className="shopping-section-heading"><h2>Inköpt</h2><span>{completed.length}</span></div><ul>{completed.map(renderItem)}</ul></section>}
      </div>}
    </>}
  </div>
}
