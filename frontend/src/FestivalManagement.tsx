import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft, Loader2, Plus, Save, X } from 'lucide-react'
import { clearAuthentication, getStoredToken } from './authStorage'
import { API_URL as API } from './api'

type Festival = { festival_id: number; festival_name: string; description: string | null; website: string | null; organizer_name: string }
type Edition = { edition_id: number; edition_year: number; start_date: string; end_date: string; edition_status: string; venue_id: number; venue_name: string; city: string; country: string }
type Venue = { venue_id: number; venue_name: string; address: string; city: string; country: string; capacity: number; description: string | null }
type Stage = { stage_id: number; venue_id: number; stage_name: string; capacity: number; description: string | null }
type FestivalDay = { festival_day_id: number; edition_id: number; festival_date: string; day_description: string | null }
type Artist = { artist_id: number; artist_name: string; artist_type: string; country: string | null }
type Performance = { performance_id: number; performance_name: string; start_time: string; end_time: string; status: string; festival_day_id: number; stage_id: number; festival_date: string; stage_name: string; artist_id: number | null; artist_name: string | null }
type TicketType = { ticket_type_id: number; type_name: string; description: string | null }
type EditionTicket = { edition_ticket_type_id: number; edition_id: number; ticket_type_id: number; type_name: string; price: number; total_quantity: number; reserved_quantity: number; sold_quantity: number; sales_start_date: string; sales_end_date: string; is_available: boolean }
type Section = 'Overview' | 'Editions' | 'Venues & stages' | 'Festival days' | 'Schedule' | 'Tickets'

const sections: Section[] = ['Overview', 'Editions', 'Venues & stages', 'Festival days', 'Schedule', 'Tickets']
const performanceStatuses = ['SCHEDULED', 'ONGOING', 'COMPLETED', 'CANCELLED'] as const

const todayLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)

async function request<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const token = getStoredToken()
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 401) {
      clearAuthentication()
      window.location.href = '/login'
    }
    throw new Error(typeof data?.detail === 'string' ? data.detail : `Request failed (${response.status}).`)
  }
  return data as T
}

function dateOnly(value: string) {
  return value ? value.slice(0, 10) : ''
}

function dateTimeLocal(value: string) {
  return value ? value.slice(0, 16) : ''
}

const fieldClass = 'mt-1 w-full min-h-11 rounded-lg border border-purple-200/20 bg-[#171423] px-3 py-2 text-sm text-white placeholder:text-purple-100/45 outline-none focus:border-purple-400'
const labelClass = 'block text-sm font-medium text-purple-50/90'
const buttonClass = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-purple-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-purple-500 disabled:cursor-wait disabled:opacity-55'
const secondaryButtonClass = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-purple-100/20 px-4 py-2 text-sm font-semibold text-purple-50 hover:bg-white/5 disabled:opacity-55'
const panelClass = 'rounded-xl border border-purple-100/15 bg-[#211d2b] p-5 sm:p-6'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className={labelClass}>{label}{children}</label>
}

function Message({ error, success }: { error: string; success: string }) {
  if (!error && !success) return null
  return error
    ? <p role="alert" className="rounded-lg border border-red-300/25 bg-red-400/10 px-4 py-3 text-sm text-red-100">{error}</p>
    : <p role="status" className="rounded-lg border border-emerald-300/25 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">{success}</p>
}

export default function FestivalManagement() {
  const festivalId = window.location.pathname.split('/').pop() ?? ''
  const [festival, setFestival] = useState<Festival | null>(null)
  const [editions, setEditions] = useState<Edition[]>([])
  const [venues, setVenues] = useState<Venue[]>([])
  const [artists, setArtists] = useState<Artist[]>([])
  const [ticketTypes, setTicketTypes] = useState<TicketType[]>([])
  const [selectedEditionId, setSelectedEditionId] = useState<number | null>(null)
  const [days, setDays] = useState<FestivalDay[]>([])
  const [stages, setStages] = useState<Stage[]>([])
  const [venueStages, setVenueStages] = useState<Stage[]>([])
  const [schedule, setSchedule] = useState<Performance[]>([])
  const [editionTickets, setEditionTickets] = useState<EditionTicket[]>([])
  const [section, setSection] = useState<Section>('Overview')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [editionMode, setEditionMode] = useState<number | 'new' | null>(null)
  const [editionForm, setEditionForm] = useState({ edition_year: String(new Date().getFullYear()), start_date: '', end_date: '', venue_id: '', edition_status: 'PLANNED' })
  const [venueMode, setVenueMode] = useState<number | 'new' | null>(null)
  const [venueForm, setVenueForm] = useState({ venue_name: '', address: '', city: '', country: '', capacity: '', description: '' })
  const [stageMode, setStageMode] = useState<number | 'new' | null>(null)
  const [stageForm, setStageForm] = useState({ stage_name: '', capacity: '', description: '' })
  const [dayMode, setDayMode] = useState<number | 'new' | null>(null)
  const [dayForm, setDayForm] = useState({ festival_date: '', day_description: '' })
  const [performanceMode, setPerformanceMode] = useState<number | 'new' | null>(null)
  const [performanceForm, setPerformanceForm] = useState({ performance_name: '', festival_day_id: '', stage_id: '', artist_id: '', start_time: '', end_time: '', performance_status: 'SCHEDULED' })
  const [artistFormOpen, setArtistFormOpen] = useState(false)
  const [artistForm, setArtistForm] = useState({ artist_name: '', artist_type: 'BAND', country: '', biography: '', website: '' })
  const artistNameRef = useRef<HTMLInputElement>(null)
  const [ticketMode, setTicketMode] = useState<number | 'new' | null>(null)
  const [ticketForm, setTicketForm] = useState({ ticket_type_id: '', price: '', total_quantity: '', sales_start_date: '', sales_end_date: '', is_available: true })
  const [editingTicketTypeId, setEditingTicketTypeId] = useState<number | null>(null)
  const [newTicketType, setNewTicketType] = useState({ type_name: '', description: '' })
  const [existingStageId, setExistingStageId] = useState('')

  const selectedEdition = useMemo(() => editions.find((edition) => edition.edition_id === selectedEditionId) ?? null, [editions, selectedEditionId])

  useEffect(() => {
    if (!artistFormOpen) return
    window.requestAnimationFrame(() => artistNameRef.current?.focus({ preventScroll: true }))
  }, [artistFormOpen])

  const fetchBase = useCallback(async () => Promise.all([
      request<Festival>(`/festivals/${festivalId}`),
      request<Edition[]>(`/festivals/${festivalId}/editions`),
      request<Venue[]>('/venues/'),
      request<Artist[]>('/artists/'),
      request<TicketType[]>('/tickets/types'),
  ]), [festivalId])

  const applyBase = useCallback(([festivalData, editionData, venueData, artistData, typeData]: [Festival, Edition[], Venue[], Artist[], TicketType[]]) => {
    setFestival(festivalData)
    setEditions(editionData)
    setVenues(venueData)
    setArtists(artistData)
    setTicketTypes(typeData)
    setSelectedEditionId((current) => current && editionData.some((item) => item.edition_id === current) ? current : editionData[0]?.edition_id ?? null)
  }, [])

  const loadBase = useCallback(async () => {
    applyBase(await fetchBase())
  }, [applyBase, fetchBase])

  const fetchEdition = useCallback((editionId: number) => Promise.all([
        request<FestivalDay[]>(`/festival-editions/${editionId}/days`),
        request<Stage[]>(`/festival-editions/${editionId}/stages`),
        request<Performance[]>(`/artists/schedule/edition/${editionId}`),
        request<EditionTicket[]>(`/tickets/editions/${editionId}/manage`),
  ]), [])

  const applyEdition = useCallback(([dayData, stageData, scheduleData, ticketData]: [FestivalDay[], Stage[], Performance[], EditionTicket[]]) => {
    setDays(dayData)
    setStages(stageData)
    setSchedule(scheduleData)
    setEditionTickets(ticketData)
  }, [])

  const loadEdition = useCallback(async (editionId: number) => {
    applyEdition(await fetchEdition(editionId))
  }, [applyEdition, fetchEdition])

  useEffect(() => {
    let active = true
    void fetchBase().then((data) => {
      if (active) applyBase(data)
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Festival information could not be loaded.')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [applyBase, fetchBase])

  useEffect(() => {
    if (!selectedEditionId) return
    let active = true
    void fetchEdition(selectedEditionId).then((data) => {
      if (active) applyEdition(data)
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Edition information could not be loaded.')
    })
    return () => { active = false }
  }, [applyEdition, fetchEdition, selectedEditionId])

  const selectedVenueId = selectedEdition?.venue_id
  const selectedVenue = venues.find((venue) => venue.venue_id === selectedVenueId)
  const editingEdition = typeof editionMode === 'number' ? editions.find((edition) => edition.edition_id === editionMode) : null
  const editionIsReadOnly = editingEdition?.edition_status === 'COMPLETED' || editingEdition?.edition_status === 'CANCELLED'
  const otherTicketQuantity = editionTickets
    .filter((ticket) => ticketMode === 'new' || ticket.edition_ticket_type_id !== ticketMode)
    .reduce((total, ticket) => total + ticket.total_quantity, 0)
  const remainingCapacity = Math.max(0, (selectedVenue?.capacity ?? 0) - otherTicketQuantity)

  useEffect(() => {
    if (!selectedVenueId) return
    let active = true
    void request<Stage[]>(`/venues/${selectedVenueId}/stages`)
      .then((data) => { if (active) setVenueStages(data) })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Venue stages could not be loaded.') })
    return () => { active = false }
  }, [selectedVenueId, venues])

  async function submit(event: FormEvent<HTMLFormElement>, action: () => Promise<void>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setSuccess('')
    try { await action() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Changes could not be saved.') }
    finally { setSaving(false) }
  }

  function showSuccess(message: string) { setSuccess(message); setError('') }

  function changePerformanceDay(dayId: string) {
    const festivalDate = dateOnly(days.find((day) => day.festival_day_id === Number(dayId))?.festival_date ?? '')
    const moveDate = (value: string) => value && festivalDate ? `${festivalDate}T${value.slice(11, 16)}` : value
    setPerformanceForm((current) => ({
      ...current,
      festival_day_id: dayId,
      start_time: moveDate(current.start_time),
      end_time: moveDate(current.end_time),
    }))
  }

  async function saveEdition(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      const body = { ...editionForm, edition_year: Number(editionForm.edition_year), venue_id: Number(editionForm.venue_id) }
      if (!body.venue_id || !body.start_date || !body.end_date) throw new Error('Complete the dates and choose a venue.')
      if (editionMode === 'new') {
        const result = await request<{ edition_id: number }>(`/festivals/${festivalId}/editions`, 'POST', body)
        setSelectedEditionId(result.edition_id)
      } else if (typeof editionMode === 'number') {
        await request(`/festival-editions/${editionMode}`, 'PUT', body)
      }
      setEditionMode(null)
      await loadBase()
      showSuccess('Edition saved.')
    })
  }

  async function saveVenue(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      const body = { ...venueForm, capacity: Number(venueForm.capacity) }
      if (venueMode === 'new') await request('/venues/', 'POST', body)
      else if (typeof venueMode === 'number') await request(`/venues/${venueMode}`, 'PUT', body)
      setVenueMode(null)
      await loadBase()
      showSuccess('Venue saved.')
    })
  }

  async function saveStage(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      if (!selectedEditionId) throw new Error('Create a festival edition first.')
      const body = { ...stageForm, capacity: Number(stageForm.capacity) }
      if (stageMode === 'new') await request(`/festival-editions/${selectedEditionId}/stages/new`, 'POST', body)
      else if (typeof stageMode === 'number') await request(`/stages/${stageMode}`, 'PUT', body)
      setStageMode(null)
      await loadEdition(selectedEditionId)
      await loadBase()
      showSuccess('Stage saved.')
    })
  }

  async function saveDay(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      if (!selectedEditionId) throw new Error('Create a festival edition first.')
      if (dayMode === 'new') await request(`/festival-editions/${selectedEditionId}/days`, 'POST', dayForm)
      else if (typeof dayMode === 'number') await request(`/festival-days/${dayMode}`, 'PUT', dayForm)
      setDayMode(null)
      await loadEdition(selectedEditionId)
      showSuccess('Festival day saved.')
    })
  }

  async function savePerformance(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      if (!selectedEditionId) throw new Error('Create a festival edition first.')
      const body = {
        edition_id: selectedEditionId,
        festival_day_id: Number(performanceForm.festival_day_id),
        stage_id: Number(performanceForm.stage_id),
        artist_id: Number(performanceForm.artist_id),
        performance_name: performanceForm.performance_name.trim(),
        start_time: performanceForm.start_time,
        end_time: performanceForm.end_time,
        performance_status: performanceForm.performance_status,
      }
      if (!body.festival_day_id || !body.stage_id || !body.artist_id) throw new Error('Choose a festival day, stage and artist.')
      if (performanceMode === 'new') await request('/artists/performances', 'POST', body)
      else if (typeof performanceMode === 'number') await request(`/artists/performances/${performanceMode}`, 'PUT', body)
      setPerformanceMode(null)
      await loadEdition(selectedEditionId)
      showSuccess('Performance saved.')
    })
  }

  async function saveArtist(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      const body = {
        artist_name: artistForm.artist_name.trim(),
        artist_type: artistForm.artist_type,
        country: artistForm.country.trim() || null,
        biography: artistForm.biography.trim() || null,
        website: artistForm.website.trim() || null,
      }
      const result = await request<{ artist_id: number }>('/artists/', 'POST', body)
      const artist: Artist = {
        artist_id: result.artist_id,
        artist_name: body.artist_name,
        artist_type: body.artist_type,
        country: body.country,
      }
      setArtists((current) => [...current.filter((item) => item.artist_id !== artist.artist_id), artist]
        .sort((left, right) => left.artist_name.localeCompare(right.artist_name)))
      setPerformanceForm((current) => ({
        ...current,
        artist_id: String(artist.artist_id),
        performance_name: current.performance_name || artist.artist_name,
        festival_day_id: current.festival_day_id || String(days[0]?.festival_day_id ?? ''),
        stage_id: current.stage_id || String(stages[0]?.stage_id ?? ''),
      }))
      setPerformanceMode((current) => current ?? 'new')
      setArtistFormOpen(false)
      setArtistForm({ artist_name: '', artist_type: 'BAND', country: '', biography: '', website: '' })
      showSuccess('Artist saved. Complete the performance details below to add them to this festival.')
    })
  }

  async function saveTicket(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      if (!selectedEditionId) throw new Error('Create a festival edition first.')
      const body = {
        ticket_type_id: Number(ticketForm.ticket_type_id),
        price: Number(ticketForm.price),
        total_quantity: Number(ticketForm.total_quantity),
        sales_start_date: ticketForm.sales_start_date,
        sales_end_date: ticketForm.sales_end_date,
        is_available: ticketForm.is_available,
      }
      if (!body.ticket_type_id) throw new Error('Choose a ticket type.')
      if (ticketMode === 'new') await request('/tickets/editions', 'POST', { ...body, edition_id: selectedEditionId })
      else if (typeof ticketMode === 'number') await request(`/tickets/editions/${ticketMode}`, 'PUT', body)
      setTicketMode(null)
      await loadEdition(selectedEditionId)
      showSuccess('Ticket configuration saved.')
    })
  }

  async function createTicketType(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      const body = { type_name: newTicketType.type_name.trim(), description: newTicketType.description.trim() || null }
      if (editingTicketTypeId === null) await request('/tickets/types', 'POST', body)
      else await request(`/tickets/types/${editingTicketTypeId}`, 'PUT', body)
      setEditingTicketTypeId(null)
      setNewTicketType({ type_name: '', description: '' })
      await loadBase()
      showSuccess('Ticket type added. You can now configure it for this edition.')
    })
  }

  async function assignExistingStage(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      if (!selectedEditionId || !existingStageId) throw new Error('Choose a stage to add.')
      await request(`/festival-editions/${selectedEditionId}/stages?stage_id=${existingStageId}`, 'POST')
      setExistingStageId('')
      await loadEdition(selectedEditionId)
      showSuccess('Stage added to this edition.')
    })
  }

  const content = () => {
    if (loading) return <p className="flex items-center justify-center gap-2 py-24 text-purple-100/70"><Loader2 className="animate-spin" size={18} /> Loading festival information…</p>
    if (!festival) return <p className="py-16 text-center text-purple-100/70">Festival information is unavailable.</p>

    const upcomingDays = days.filter((day) => dateOnly(day.festival_date) >= todayLocal)
    const performanceDayDate = dateOnly(days.find((day) => day.festival_day_id === Number(performanceForm.festival_day_id))?.festival_date ?? '')
    const performanceMinimum = performanceDayDate
      ? performanceDayDate === todayLocal ? nowLocal : `${performanceDayDate}T00:00`
      : nowLocal

    if (section === 'Overview') return (
      <div className={panelClass}>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-purple-300">Festival overview</p>
        <h2 className="mt-3 text-2xl font-bold">{festival.festival_name}</h2>
        <p className="mt-3 max-w-3xl leading-relaxed text-purple-50/70">{festival.description || 'No description has been added.'}</p>
        <dl className="mt-7 grid gap-5 border-t border-purple-100/10 pt-5 sm:grid-cols-3">
          <div><dt className="text-xs text-purple-100/55">Organizer</dt><dd className="mt-1 font-medium">{festival.organizer_name}</dd></div>
          <div><dt className="text-xs text-purple-100/55">Website</dt><dd className="mt-1 break-all font-medium">{festival.website || 'Not added'}</dd></div>
          <div><dt className="text-xs text-purple-100/55">Editions</dt><dd className="mt-1 font-medium">{editions.length}</dd></div>
        </dl>
        <a href="/admin" className={`${secondaryButtonClass} mt-7`}><ArrowLeft size={16} /> Back to dashboard</a>
      </div>
    )

    if (section === 'Editions') return <div className="space-y-5">
      <section className={panelClass}>
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Festival editions</h2><p className="mt-1 text-sm text-purple-100/65">Set dates, venue and status for each year.</p></div><button type="button" className={buttonClass} onClick={() => { setEditionForm({ edition_year: String(new Date().getFullYear()), start_date: '', end_date: '', venue_id: String(venues[0]?.venue_id ?? ''), edition_status: 'PLANNED' }); setEditionMode('new') }}><Plus size={16} /> Add edition</button></div>
        {editions.length === 0 ? <p className="mt-6 text-sm text-purple-100/60">No editions yet. Add one to set up stages, days, schedule and tickets.</p> : <div className="mt-5 divide-y divide-purple-100/10">{editions.map((item) => <div key={item.edition_id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><p className="font-semibold">{item.edition_year} · {item.venue_name}</p><p className="mt-1 text-sm text-purple-100/65">{dateOnly(item.start_date)} – {dateOnly(item.end_date)} · {item.city}, {item.country} · {item.edition_status}</p></div><button type="button" className={secondaryButtonClass} onClick={() => { setEditionForm({ edition_year: String(item.edition_year), start_date: dateOnly(item.start_date), end_date: dateOnly(item.end_date), venue_id: String(item.venue_id), edition_status: item.edition_status }); setEditionMode(item.edition_id) }}>Edit</button></div>)}</div>}
      </section>
      {editionMode !== null && <form onSubmit={saveEdition} className={panelClass}><h3 className="mb-4 font-bold">{editionMode === 'new' ? 'Add edition' : `Edit ${editionForm.edition_year} edition`}</h3>{editionIsReadOnly && <p className="mb-4 text-sm text-amber-100/80">Completed or cancelled editions are read-only.</p>}<fieldset disabled={editionIsReadOnly}><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Edition year"><input className={fieldClass} type="number" min="1900" max="2200" required value={editionForm.edition_year} onChange={(e) => setEditionForm({ ...editionForm, edition_year: e.target.value })} /></Field>
        <Field label="Start date"><input className={fieldClass} type="date" min={todayLocal} disabled={editionIsReadOnly || (editionMode !== 'new' && editionForm.start_date < todayLocal)} required value={editionForm.start_date} onChange={(e) => setEditionForm({ ...editionForm, start_date: e.target.value, edition_year: editionMode === 'new' ? e.target.value.slice(0, 4) || editionForm.edition_year : editionForm.edition_year })} /></Field>
        <Field label="End date"><input className={fieldClass} type="date" required min={editionForm.start_date > todayLocal ? editionForm.start_date : todayLocal} disabled={editionIsReadOnly || (editionMode !== 'new' && editionForm.end_date < todayLocal)} value={editionForm.end_date} onChange={(e) => setEditionForm({ ...editionForm, end_date: e.target.value })} /></Field>
        <Field label="Venue"><select className={fieldClass} required value={editionForm.venue_id} onChange={(e) => setEditionForm({ ...editionForm, venue_id: e.target.value })}><option value="">Choose a venue</option>{venues.map((venue) => <option key={venue.venue_id} value={venue.venue_id}>{venue.venue_name} · {venue.city}</option>)}</select></Field>
        {editionMode !== 'new' && <Field label="Status"><select className={fieldClass} value={editionForm.edition_status} onChange={(e) => setEditionForm({ ...editionForm, edition_status: e.target.value })}><option>{editionForm.edition_status}</option>{editionForm.edition_status !== 'CANCELLED' && <option>CANCELLED</option>}</select></Field>}
      </div></fieldset><div className="mt-5 flex flex-wrap gap-3"><button disabled={saving || editionIsReadOnly} className={buttonClass}><Save size={16} /> {saving ? 'Saving…' : 'Save edition'}</button><button type="button" className={secondaryButtonClass} onClick={() => setEditionMode(null)}><X size={16} /> Cancel</button></div></form>}
    </div>

    if (section === 'Venues & stages') return <div className="space-y-5">
      <section className={panelClass}><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Venues</h2><p className="mt-1 text-sm text-purple-100/65">Add a venue in any city. Saved venues are available to every edition.</p></div><button type="button" className={buttonClass} onClick={() => { setVenueForm({ venue_name: '', address: '', city: '', country: '', capacity: '', description: '' }); setVenueMode('new') }}><Plus size={16} /> Add venue</button></div>
        <div className="mt-5 grid gap-3 md:grid-cols-2">{venues.map((venue) => <article key={venue.venue_id} className="rounded-lg border border-purple-100/10 bg-[#191725] p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{venue.venue_name}</h3><p className="mt-1 text-sm text-purple-100/65">{venue.address} · {venue.city}, {venue.country}</p><p className="mt-1 text-xs text-purple-100/50">Capacity {venue.capacity.toLocaleString()}</p></div><button type="button" className={secondaryButtonClass} onClick={() => { setVenueForm({ venue_name: venue.venue_name, address: venue.address, city: venue.city, country: venue.country, capacity: String(venue.capacity), description: venue.description ?? '' }); setVenueMode(venue.venue_id) }}>Edit</button></div></article>)}</div>
      </section>
      {venueMode !== null && <form onSubmit={saveVenue} className={panelClass}><h3 className="mb-4 font-bold">{venueMode === 'new' ? 'Add venue' : 'Edit venue'}</h3><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Venue name"><input className={fieldClass} required minLength={2} value={venueForm.venue_name} onChange={(e) => setVenueForm({ ...venueForm, venue_name: e.target.value })} /></Field><Field label="Address"><input className={fieldClass} required value={venueForm.address} onChange={(e) => setVenueForm({ ...venueForm, address: e.target.value })} /></Field><Field label="City"><input className={fieldClass} required value={venueForm.city} onChange={(e) => setVenueForm({ ...venueForm, city: e.target.value })} /></Field><Field label="Country"><input className={fieldClass} required value={venueForm.country} onChange={(e) => setVenueForm({ ...venueForm, country: e.target.value })} /></Field><Field label="Capacity"><input className={fieldClass} type="number" min="1" required value={venueForm.capacity} onChange={(e) => setVenueForm({ ...venueForm, capacity: e.target.value })} /></Field><Field label="Description (optional)"><input className={fieldClass} value={venueForm.description} onChange={(e) => setVenueForm({ ...venueForm, description: e.target.value })} /></Field>
      </div><div className="mt-5 flex gap-3"><button disabled={saving} className={buttonClass}><Save size={16} /> Save venue</button><button type="button" className={secondaryButtonClass} onClick={() => setVenueMode(null)}>Cancel</button></div></form>}
      <section className={panelClass}><h2 className="text-xl font-bold">Stages for this edition</h2>{!selectedEdition ? <p className="mt-4 text-sm text-purple-100/60">Add an edition to manage its stages.</p> : <>
        <p className="mt-1 text-sm text-purple-100/65">{selectedEdition.venue_name} · {selectedEdition.edition_year}</p><div className="mt-4 flex flex-wrap items-end gap-3"><Field label="Existing stages at this venue"><select className={`${fieldClass} min-w-64`} value={existingStageId} onChange={(e) => setExistingStageId(e.target.value)}><option value="">Choose a stage</option>{venueStages.filter((stage) => !stages.some((assigned) => assigned.stage_id === stage.stage_id)).map((stage) => <option value={stage.stage_id} key={stage.stage_id}>{stage.stage_name}</option>)}</select></Field><form onSubmit={assignExistingStage}><button className={secondaryButtonClass} disabled={saving || !existingStageId}>Add existing stage</button></form><button type="button" className={buttonClass} onClick={() => { setStageForm({ stage_name: '', capacity: '', description: '' }); setStageMode('new') }}><Plus size={16} /> New stage</button></div>
        {stages.length === 0 ? <p className="mt-5 text-sm text-purple-100/60">No stages assigned to this edition.</p> : <div className="mt-4 divide-y divide-purple-100/10">{stages.map((stage) => <div key={stage.stage_id} className="flex items-center justify-between gap-3 py-3"><div><p className="font-medium">{stage.stage_name}</p><p className="text-xs text-purple-100/55">Capacity {stage.capacity.toLocaleString()}</p></div><button type="button" className={secondaryButtonClass} onClick={() => { setStageForm({ stage_name: stage.stage_name, capacity: String(stage.capacity), description: stage.description ?? '' }); setStageMode(stage.stage_id) }}>Edit</button></div>)}</div>}
      </>}</section>
      {stageMode !== null && <form onSubmit={saveStage} className={panelClass}><h3 className="mb-4 font-bold">{stageMode === 'new' ? 'Add stage to this edition' : 'Edit stage'}</h3><div className="grid gap-4 sm:grid-cols-3"><Field label="Stage name"><input className={fieldClass} required value={stageForm.stage_name} onChange={(e) => setStageForm({ ...stageForm, stage_name: e.target.value })} /></Field><Field label="Capacity"><input className={fieldClass} type="number" min="1" required value={stageForm.capacity} onChange={(e) => setStageForm({ ...stageForm, capacity: e.target.value })} /></Field><Field label="Description (optional)"><input className={fieldClass} value={stageForm.description} onChange={(e) => setStageForm({ ...stageForm, description: e.target.value })} /></Field></div><div className="mt-5 flex gap-3"><button disabled={saving} className={buttonClass}>Save stage</button><button type="button" className={secondaryButtonClass} onClick={() => setStageMode(null)}>Cancel</button></div></form>}
    </div>

    if (section === 'Festival days') return <div className="space-y-5"><section className={panelClass}><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Festival days</h2><p className="mt-1 text-sm text-purple-100/65">Days must fall within the selected edition dates.</p></div><button type="button" disabled={!selectedEdition} className={buttonClass} onClick={() => { setDayForm({ festival_date: '', day_description: '' }); setDayMode('new') }}><Plus size={16} /> Add day</button></div>{days.length === 0 ? <p className="mt-5 text-sm text-purple-100/60">No festival days have been set up.</p> : <div className="mt-4 divide-y divide-purple-100/10">{days.map((day) => <div key={day.festival_day_id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{dateOnly(day.festival_date)}</p><p className="text-sm text-purple-100/60">{day.day_description || 'No description'}</p></div><button type="button" className={secondaryButtonClass} onClick={() => { setDayForm({ festival_date: dateOnly(day.festival_date), day_description: day.day_description ?? '' }); setDayMode(day.festival_day_id) }}>Edit</button></div>)}</div>}</section>
      {dayMode !== null && <form onSubmit={saveDay} className={panelClass}><h3 className="mb-4 font-bold">{dayMode === 'new' ? 'Add festival day' : 'Edit festival day'}</h3><div className="grid gap-4 sm:grid-cols-2"><Field label="Date"><input className={fieldClass} type="date" required min={dateOnly(selectedEdition?.start_date ?? '') > todayLocal ? dateOnly(selectedEdition?.start_date ?? '') : todayLocal} max={dateOnly(selectedEdition?.end_date ?? '')} disabled={dayMode !== 'new' && dayForm.festival_date < todayLocal} value={dayForm.festival_date} onChange={(e) => setDayForm({ ...dayForm, festival_date: e.target.value })} /></Field><Field label="Description (optional)"><input className={fieldClass} maxLength={150} value={dayForm.day_description} onChange={(e) => setDayForm({ ...dayForm, day_description: e.target.value })} /></Field></div><div className="mt-5 flex gap-3"><button disabled={saving} className={buttonClass}>Save day</button><button type="button" className={secondaryButtonClass} onClick={() => setDayMode(null)}>Cancel</button></div></form>}</div>

    if (section === 'Schedule') return <div className="space-y-5">
      <section className={panelClass}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-xl font-bold">Performance schedule</h2><p className="mt-1 text-sm text-purple-100/65">Save an artist with a performance to link them to this edition.</p></div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryButtonClass} onClick={() => { setArtistForm({ artist_name: '', artist_type: 'BAND', country: '', biography: '', website: '' }); setArtistFormOpen(true) }}><Plus size={16} /> Add artist</button>
            <button type="button" disabled={!selectedEdition || upcomingDays.length === 0 || stages.length === 0 || artists.length === 0} className={buttonClass} onClick={() => { setPerformanceForm({ performance_name: '', festival_day_id: String(upcomingDays[0]?.festival_day_id ?? ''), stage_id: String(stages[0]?.stage_id ?? ''), artist_id: '', start_time: '', end_time: '', performance_status: 'SCHEDULED' }); setPerformanceMode('new') }}><Plus size={16} /> Add performance</button>
          </div>
        </div>
        {(!selectedEdition || upcomingDays.length === 0 || stages.length === 0) && <p className="mt-4 text-sm text-amber-100/80">Add an edition, an upcoming festival day and a stage before scheduling a performance.</p>}
        {artists.length === 0 && <p className="mt-2 text-sm text-purple-100/65">There are no artists in the catalogue yet. Add one here, then complete their performance details.</p>}
        {schedule.length === 0 ? <p className="mt-5 text-sm text-purple-100/60">No performances yet. Add a day, assign a stage and choose an artist to build the schedule.</p> : <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="border-b border-purple-100/15 text-purple-100/60"><tr><th className="py-3 pr-4">Day & time</th><th className="py-3 pr-4">Artist</th><th className="py-3 pr-4">Stage</th><th className="py-3 pr-4">Status</th><th className="py-3"> </th></tr></thead><tbody>{schedule.map((item) => <tr key={`${item.performance_id}-${item.artist_id}`} className="border-b border-purple-100/10"><td className="py-3 pr-4">{dateOnly(item.festival_date)} · {dateTimeLocal(item.start_time).slice(11)}–{dateTimeLocal(item.end_time).slice(11)}</td><td className="py-3 pr-4">{item.artist_name || 'Artist not assigned'}</td><td className="py-3 pr-4">{item.stage_name}</td><td className="py-3 pr-4">{item.status}</td><td className="py-3 text-right"><button type="button" disabled={dateTimeLocal(item.start_time) < nowLocal} title={dateTimeLocal(item.start_time) < nowLocal ? 'Past performances cannot be edited.' : undefined} className={secondaryButtonClass} onClick={() => { setPerformanceForm({ performance_name: item.performance_name, festival_day_id: String(item.festival_day_id), stage_id: String(item.stage_id), artist_id: String(item.artist_id ?? ''), start_time: dateTimeLocal(item.start_time), end_time: dateTimeLocal(item.end_time), performance_status: item.status }); setPerformanceMode(item.performance_id) }}>Edit</button></td></tr>)}</tbody></table></div>}
      </section>
      {artistFormOpen && <form onSubmit={saveArtist} className={panelClass}>
        <h3 className="mb-1 font-bold">Add artist to the catalogue</h3>
        <p className="mb-4 text-sm text-purple-100/65">After saving, choose a festival day, stage and time to add the artist to this edition.</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Artist name (required)"><input ref={artistNameRef} className={fieldClass} required minLength={2} maxLength={150} value={artistForm.artist_name} onChange={(e) => setArtistForm({ ...artistForm, artist_name: e.target.value })} /></Field>
          <Field label="Artist type (required)"><select className={fieldClass} required value={artistForm.artist_type} onChange={(e) => setArtistForm({ ...artistForm, artist_type: e.target.value })}><option value="BAND">Band</option><option value="SOLO">Solo artist</option><option value="DJ">DJ</option></select></Field>
          <Field label="Country (optional)"><input className={fieldClass} maxLength={100} value={artistForm.country} onChange={(e) => setArtistForm({ ...artistForm, country: e.target.value })} /></Field>
          <Field label="Website (optional)"><input className={fieldClass} type="url" maxLength={255} value={artistForm.website} onChange={(e) => setArtistForm({ ...artistForm, website: e.target.value })} /></Field>
          <Field label="Biography (optional)"><input className={fieldClass} maxLength={1000} value={artistForm.biography} onChange={(e) => setArtistForm({ ...artistForm, biography: e.target.value })} /></Field>
        </div>
        <div className="mt-5 flex flex-wrap gap-3"><button disabled={saving} className={buttonClass}><Save size={16} /> {saving ? 'Saving…' : 'Save artist'}</button><button type="button" className={secondaryButtonClass} onClick={() => { if (artistForm.artist_name.trim() && !window.confirm('Discard this artist form?')) return; setArtistFormOpen(false) }}>Cancel</button></div>
      </form>}
      {performanceMode !== null && <form onSubmit={savePerformance} className={panelClass}><h3 className="mb-4 font-bold">{performanceMode === 'new' ? 'Add performance' : 'Edit performance'}</h3><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Performance name"><input className={fieldClass} required value={performanceForm.performance_name} onChange={(e) => setPerformanceForm({ ...performanceForm, performance_name: e.target.value })} /></Field><Field label="Festival day"><select className={fieldClass} required value={performanceForm.festival_day_id} onChange={(e) => changePerformanceDay(e.target.value)}><option value="">Choose a day</option>{upcomingDays.map((day) => <option value={day.festival_day_id} key={day.festival_day_id}>{dateOnly(day.festival_date)}{day.day_description ? ` · ${day.day_description}` : ''}</option>)}</select></Field>
        <Field label="Stage"><select className={fieldClass} required value={performanceForm.stage_id} onChange={(e) => setPerformanceForm({ ...performanceForm, stage_id: e.target.value })}><option value="">Choose a stage</option>{stages.map((stage) => <option value={stage.stage_id} key={stage.stage_id}>{stage.stage_name}</option>)}</select></Field><Field label="Artist"><select className={fieldClass} required value={performanceForm.artist_id} onChange={(e) => setPerformanceForm({ ...performanceForm, artist_id: e.target.value })}><option value="">Choose an artist</option>{artists.map((artist) => <option value={artist.artist_id} key={artist.artist_id}>{artist.artist_name} · {artist.artist_type}</option>)}</select></Field>
        <Field label="Start time"><input className={fieldClass} type="datetime-local" required min={performanceMinimum} max={performanceDayDate ? `${performanceDayDate}T23:59` : undefined} value={performanceForm.start_time} onChange={(e) => setPerformanceForm({ ...performanceForm, start_time: e.target.value })} /></Field><Field label="End time"><input className={fieldClass} type="datetime-local" required min={performanceForm.start_time || performanceMinimum} max={performanceDayDate ? `${performanceDayDate}T23:59` : undefined} value={performanceForm.end_time} onChange={(e) => setPerformanceForm({ ...performanceForm, end_time: e.target.value })} /></Field><Field label="Status"><select className={fieldClass} value={performanceForm.performance_status} onChange={(e) => setPerformanceForm({ ...performanceForm, performance_status: e.target.value })}>{performanceStatuses.map((status) => <option key={status}>{status}</option>)}</select></Field>
      </div><div className="mt-5 flex gap-3"><button disabled={saving} className={buttonClass}>Save performance</button><button type="button" className={secondaryButtonClass} onClick={() => setPerformanceMode(null)}>Cancel</button></div></form>}</div>

    return <div className="space-y-5"><section className={panelClass}><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Ticket types</h2><p className="mt-1 text-sm text-purple-100/65">Prices and availability are configured per edition.</p></div><button type="button" disabled={!selectedEdition} className={buttonClass} onClick={() => { setTicketForm({ ticket_type_id: '', price: '', total_quantity: '', sales_start_date: '', sales_end_date: '', is_available: true }); setTicketMode('new') }}><Plus size={16} /> Configure ticket type</button></div>
        {editionTickets.length === 0 ? <p className="mt-5 text-sm text-purple-100/60">No ticket types configured for this edition.</p> : <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="border-b border-purple-100/15 text-purple-100/60"><tr><th className="py-3 pr-4">Type</th><th className="py-3 pr-4">Price</th><th className="py-3 pr-4">Availability</th><th className="py-3 pr-4">Sales period</th><th className="py-3"> </th></tr></thead><tbody>{editionTickets.map((ticket) => <tr key={ticket.edition_ticket_type_id} className="border-b border-purple-100/10"><td className="py-3 pr-4">{ticket.type_name}</td><td className="py-3 pr-4">{ticket.price.toLocaleString('tr-TR')} ₺</td><td className="py-3 pr-4">{ticket.is_available ? `${ticket.total_quantity - ticket.reserved_quantity - ticket.sold_quantity} available` : 'Not on sale'}</td><td className="py-3 pr-4">{dateOnly(ticket.sales_start_date)} – {dateOnly(ticket.sales_end_date)}</td><td className="py-3 text-right"><button type="button" className={secondaryButtonClass} onClick={() => { setTicketForm({ ticket_type_id: String(ticket.ticket_type_id), price: String(ticket.price), total_quantity: String(ticket.total_quantity), sales_start_date: dateTimeLocal(ticket.sales_start_date), sales_end_date: dateTimeLocal(ticket.sales_end_date), is_available: ticket.is_available }); setTicketMode(ticket.edition_ticket_type_id) }}>Edit</button></td></tr>)}</tbody></table></div>}
      </section>
      {ticketMode !== null && <form onSubmit={saveTicket} className={panelClass}><h3 className="mb-4 font-bold">{ticketMode === 'new' ? 'Configure ticket type' : 'Edit ticket settings'}</h3><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Ticket type"><select className={fieldClass} required disabled={ticketMode !== 'new'} value={ticketForm.ticket_type_id} onChange={(e) => setTicketForm({ ...ticketForm, ticket_type_id: e.target.value })}><option value="">Choose a type</option>{ticketTypes.filter((type) => ticketMode !== 'new' || !editionTickets.some((item) => item.ticket_type_id === type.ticket_type_id)).map((type) => <option key={type.ticket_type_id} value={type.ticket_type_id}>{type.type_name}</option>)}</select></Field><Field label="Price (₺)"><input className={fieldClass} type="number" min="0.01" step="0.01" required value={ticketForm.price} onChange={(e) => setTicketForm({ ...ticketForm, price: e.target.value })} /></Field><Field label="Total quantity"><input className={fieldClass} type="number" min="1" max={remainingCapacity} required value={ticketForm.total_quantity} onChange={(e) => setTicketForm({ ...ticketForm, total_quantity: e.target.value })} /><span className="mt-1 block text-xs text-purple-100/55">Remaining capacity: {remainingCapacity}</span></Field><Field label="Sales start"><input className={fieldClass} type="datetime-local" required min={nowLocal} disabled={ticketMode !== 'new' && ticketForm.sales_start_date < nowLocal} value={ticketForm.sales_start_date} onChange={(e) => setTicketForm({ ...ticketForm, sales_start_date: e.target.value })} /></Field><Field label="Sales end"><input className={fieldClass} type="datetime-local" required min={ticketForm.sales_start_date > nowLocal ? ticketForm.sales_start_date : nowLocal} value={ticketForm.sales_end_date} onChange={(e) => setTicketForm({ ...ticketForm, sales_end_date: e.target.value })} /></Field><label className="flex min-h-11 items-center gap-3 self-end text-sm text-purple-50/90"><input type="checkbox" checked={ticketForm.is_available} onChange={(e) => setTicketForm({ ...ticketForm, is_available: e.target.checked })} /> Available for sale</label>
      </div><div className="mt-5 flex gap-3"><button disabled={saving} className={buttonClass}>Save ticket settings</button><button type="button" className={secondaryButtonClass} onClick={() => setTicketMode(null)}>Cancel</button></div></form>}
      <section className={panelClass}><h3 className="font-bold">Shared ticket types</h3><p className="mt-1 text-sm text-purple-100/60">These names and descriptions can be used by any edition.</p>{ticketTypes.length === 0 ? <p className="mt-4 text-sm text-purple-100/55">No ticket types have been added.</p> : <div className="mt-3 divide-y divide-purple-100/10">{ticketTypes.map((type) => <div key={type.ticket_type_id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{type.type_name}</p>{type.description && <p className="mt-1 text-sm text-purple-100/60">{type.description}</p>}</div><button type="button" className={secondaryButtonClass} onClick={() => { setEditingTicketTypeId(type.ticket_type_id); setNewTicketType({ type_name: type.type_name, description: type.description ?? '' }) }}>Edit</button></div>)}</div>}</section>
      <form onSubmit={createTicketType} className={panelClass}><h3 className="font-bold">{editingTicketTypeId === null ? 'Add a ticket type' : 'Edit ticket type'}</h3><p className="mt-1 text-sm text-purple-100/60">Ticket types are shared across festival editions.</p><div className="mt-4 grid gap-4 sm:grid-cols-2"><Field label="Name"><input className={fieldClass} required minLength={2} maxLength={100} value={newTicketType.type_name} onChange={(e) => setNewTicketType({ ...newTicketType, type_name: e.target.value })} /></Field><Field label="Description (optional)"><input className={fieldClass} value={newTicketType.description} onChange={(e) => setNewTicketType({ ...newTicketType, description: e.target.value })} /></Field></div><div className="mt-4 flex gap-3"><button disabled={saving} className={secondaryButtonClass}>{editingTicketTypeId === null ? <><Plus size={16} /> Add ticket type</> : <><Save size={16} /> Save changes</>}</button>{editingTicketTypeId !== null && <button type="button" className={secondaryButtonClass} onClick={() => { setEditingTicketTypeId(null); setNewTicketType({ type_name: '', description: '' }) }}>Cancel</button>}</div></form>
    </div>
  }

  return (
    <div className="min-h-screen bg-[#151121] text-white">
      <header className="border-b border-purple-100/15 bg-[#1a1725]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
          <a href="/admin" className="text-xl font-black tracking-wide">FREQUENCY<span className="text-purple-400">.</span></a>
          <div className="flex flex-wrap items-center gap-3"><a href="/" className={secondaryButtonClass}>Back Home</a><button type="button" className="min-h-10 rounded-lg border border-purple-100/20 px-4 py-2 text-sm font-semibold hover:bg-white/5" onClick={() => { clearAuthentication(); window.location.href = '/' }}>Logout</button></div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-8 sm:px-6 sm:py-10">
        <a href="/admin" className="inline-flex min-h-10 items-center gap-2 text-sm text-purple-200/80 hover:text-white"><ArrowLeft size={16} /> Admin dashboard</a>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.22em] text-purple-300">Festival management</p><h1 className="mt-2 text-3xl font-bold sm:text-4xl">{festival?.festival_name ?? 'Festival'}</h1></div><label className="text-sm font-medium text-purple-100/80">Edition<select className={`${fieldClass} mt-1 min-w-52`} value={selectedEditionId ?? ''} onChange={(e) => setSelectedEditionId(e.target.value ? Number(e.target.value) : null)}><option value="">Select an edition</option>{editions.map((edition) => <option key={edition.edition_id} value={edition.edition_id}>{edition.edition_year} · {edition.venue_name}</option>)}</select></label></div>
        <div className="mt-6 space-y-3"><Message error={error} success={success} /></div>
        <nav aria-label="Festival management sections" className="mt-7 flex gap-2 overflow-x-auto border-b border-purple-100/15 pb-2">{sections.map((item) => <button key={item} type="button" onClick={() => { setSection(item); setError(''); setSuccess('') }} aria-current={section === item ? 'page' : undefined} className={`min-h-10 shrink-0 rounded-lg px-4 py-2 text-sm font-semibold transition ${section === item ? 'bg-purple-600 text-white' : 'text-purple-100/70 hover:bg-white/5 hover:text-white'}`}>{item}</button>)}</nav>
        <div className="mt-5">{content()}</div>
      </main>
    </div>
  )
}
