import { useEffect, useState } from 'react'
import FestivalDetails from './FestivalDetails'
import TicketPurchase from './TicketPurchase'
import AdminDashboard from './AdminDashboard'
import Login from './Login'
import Register from './Register'
import MyTickets from './MyTickets'
import TicketCheckIn from './TicketCheckIn'
import CustomerAccount from './CustomerAccount'
import CustomerLogout from './CustomerLogout'
import { clearAuthentication, getStoredRole, getStoredToken } from './authStorage'
import FestivalManagement from './FestivalManagement'
import { API_URL } from './api'

import {
  ArrowRight,
  ArrowUpRight,
  Music2,
  Menu,
  X,
  Play,
  ChevronRight,
} from 'lucide-react'

async function getAuthorizedUser(token: string): Promise<{ role_id: number }> {
  const response = await fetch(`${API_URL}/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (response.status === 401) {
    clearAuthentication()
    window.location.href = '/login'
    throw new Error('Your session has expired.')
  }
  if (!response.ok) throw new Error('Access could not be verified.')
  return response.json()
}

function AuthorizationFailure() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#151121] px-5 text-center text-white">
      <p role="alert" className="text-purple-100/80">We could not verify your access. Check your connection and try again.</p>
      <button type="button" className="rounded-lg border border-purple-200/25 px-4 py-2 text-sm font-semibold hover:bg-white/5" onClick={() => window.location.reload()}>Try again</button>
    </div>
  )
}

// TYPES

type Artist = {
  ArtistID?: number
  ArtistName?: string
  Country?: string
  ArtistType?: string
  Biography?: string
  artist_id?: number
  artist_name?: string
  country?: string
  artist_type?: string
  biography?: string
  [key: string]: unknown
}

type Festival = {
  FestivalID?: number
  FestivalName?: string
  FestivalDescription?: string
  Name?: string
  Description?: string
  festival_id?: number
  festival_name?: string
  name?: string
  description?: string
  [key: string]: unknown
}

type ScheduleItem = {
  performance_id: number
  performance_name: string
  start_time: string
  end_time: string
  status: string
  stage_name: string
  artist_name: string
}

type ArtistWithFestival = {
  artist: Artist
  festivals: string[]
}

// DATA HELPERS

function extractList(
  data: unknown,
  resource: 'artists' | 'festivals'
): Record<string, unknown>[] {
  if (Array.isArray(data)) {
    return data.filter(
      (item): item is Record<string, unknown> =>
        item !== null && typeof item === 'object' && !Array.isArray(item)
    )
  }

  if (!data || typeof data !== 'object') return []

  const record = data as Record<string, unknown>

  const keys = [
    resource,
    `${resource}list`,
    'items',
    'results',
    'records',
    'data',
  ]

  for (const key of keys) {
    const foundKey = Object.keys(record).find(
      (item) => item.toLowerCase() === key.toLowerCase()
    )

    if (foundKey) {
      const result = extractList(record[foundKey], resource)

      if (result.length > 0) return result
    }
  }

  return []
}

function getField(item: object | null, ...names: string[]): unknown {
  if (!item || typeof item !== 'object') return undefined

  const record = item as Record<string, unknown>

  for (const name of names) {
    const itemKey = Object.keys(record).find(
      (key) =>
        key.toLowerCase().replace(/_/g, '') ===
        name.toLowerCase().replace(/_/g, '')
    )

    if (itemKey && record[itemKey] !== null && record[itemKey] !== undefined) {
      return record[itemKey]
    }
  }

  return undefined
}

// ARTIST HELPERS

function getArtistName(artist: Artist): string {
  const value = getField(artist, 'ArtistName', 'artist_name', 'name')
  return typeof value === 'string' ? value : 'Unknown Artist'
}

function getArtistId(artist: Artist): number {
  const value = getField(artist, 'ArtistID', 'artist_id', 'id')
  const id = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(id) ? id : 0
}

function getArtistCountry(artist: Artist): string {
  const value = getField(artist, 'Country', 'country')
  return typeof value === 'string' ? value : ''
}

function getArtistType(artist: Artist): string {
  const value = getField(artist, 'ArtistType', 'artist_type', 'type')
  return typeof value === 'string' ? value : 'ARTIST'
}

function getArtistInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

function getArtistImage(artist: Artist): string | undefined {
  const value = getField(artist, 'image_url', 'imageUrl', 'artist_image_url', 'photo_url', 'photoUrl', 'image')
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

// FESTIVAL HELPERS

function getFestivalName(festival: Festival): string {
  const value = getField(
    festival,
    'FestivalName',
    'festival_name',
    'Name',
    'name'
  )
  return typeof value === 'string' ? value : 'Festival'
}

function getFestivalDescription(festival: Festival): string {
  const value = getField(
    festival,
    'FestivalDescription',
    'Description',
    'description'
  )
  return typeof value === 'string' ? value : ''
}

function getFestivalId(festival: Festival): number | string {
  const value = getField(festival, 'FestivalID', 'festival_id', 'id')
  return typeof value === 'number' || typeof value === 'string' ? value : ''
}

// FESTIVAL IMAGES

const festivalImages = [
  'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?auto=format&fit=crop&w=1200&q=85',
  'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?auto=format&fit=crop&w=1200&q=85',
  'https://images.unsplash.com/photo-1506157786151-b8491531f063?auto=format&fit=crop&w=1200&q=85',
]

// HOME PAGE

function HomePage() {
  const [menuOpen, setMenuOpen] = useState(false)

  const [festivals, setFestivals] = useState<Festival[]>([])
  const [festivalEditionIds, setFestivalEditionIds] = useState<Record<string, number>>({})

  const [lineupArtists, setLineupArtists] = useState<ArtistWithFestival[]>([])

  const [artistsLoading, setArtistsLoading] = useState(true)
  const [festivalsLoading, setFestivalsLoading] = useState(true)

  const [artistError, setArtistError] = useState('')
  const [festivalError, setFestivalError] = useState('')

  // SHOW MY TICKETS ONLY FOR LOGGED-IN CUSTOMERS

  const isCustomer = getStoredRole() === '2' && Boolean(getStoredToken())
  const isAdmin = getStoredRole() === '1' && Boolean(getStoredToken())

  // LOAD REAL DATABASE DATA

  useEffect(() => {
    let cancelled = false

    const loadData = async () => {
      try {
        setArtistsLoading(true)
        setFestivalsLoading(true)

        setArtistError('')
        setFestivalError('')

        const [artistsResponse, festivalsResponse] =
          await Promise.all([
            fetch(`${API_URL}/artists/`),
            fetch(`${API_URL}/festivals/`),
          ])

        if (!artistsResponse.ok) {
          throw new Error('Artists API error')
        }

        if (!festivalsResponse.ok) {
          throw new Error('Festivals API error')
        }

        const artistsData = await artistsResponse.json()
        const festivalsData = await festivalsResponse.json()

        const artistList = extractList(artistsData, 'artists')
        const festivalList = extractList(festivalsData, 'festivals')

        if (cancelled) return

        setFestivals(festivalList)

        const allSchedules: {
          festivalName: string
          items: ScheduleItem[]
        }[] = []
        const primaryEditionIds: Record<string, number> = {}

        for (const festival of festivalList) {
          const festivalId = getFestivalId(festival)

          const editionsResponse = await fetch(
            `${API_URL}/festivals/${festivalId}/editions`
          )

          if (!editionsResponse.ok) continue

          const editions = await editionsResponse.json()

          if (Array.isArray(editions) && editions.length > 0) {
            const primaryEdition = editions.find((edition: Record<string, unknown>) => edition.is_open === true)
            const primaryEditionId = primaryEdition?.edition_id ?? primaryEdition?.EditionID
            if (primaryEditionId) {
              primaryEditionIds[String(festivalId)] = Number(primaryEditionId)
            }
          }

          for (const edition of editions) {
            const editionId =
              edition.edition_id ?? edition.EditionID

            if (!editionId) continue

            const scheduleResponse = await fetch(
              `${API_URL}/artists/schedule/edition/${editionId}`
            )

            if (!scheduleResponse.ok) continue

            const schedule: ScheduleItem[] =
              await scheduleResponse.json()

            allSchedules.push({
              festivalName: getFestivalName(festival),
              items: Array.isArray(schedule) ? schedule : [],
            })
          }
        }

        if (!cancelled) {
          setFestivalEditionIds(primaryEditionIds)
        }

        const artistMap = new Map<string, ArtistWithFestival>()

        for (const entry of allSchedules) {
          for (const performance of entry.items) {
            const artistName = performance.artist_name?.trim()

            if (!artistName) continue

            const artist = artistList.find(
              (item) =>
                getArtistName(item).trim().toLowerCase() ===
                artistName.toLowerCase()
            )

            if (!artist) continue

            const key = getArtistName(artist).toLowerCase()

            if (!artistMap.has(key)) {
              artistMap.set(key, {
                artist,
                festivals: [],
              })
            }

            const existing = artistMap.get(key)!

            if (!existing.festivals.includes(entry.festivalName)) {
              existing.festivals.push(entry.festivalName)
            }
          }
        }

        if (!cancelled) {
          setLineupArtists(Array.from(artistMap.values()))
        }

      } catch (error) {
        console.error('Loading error:', error)

        if (!cancelled) {
          setArtistError('Artists could not be loaded.')
          setFestivalError('Festivals could not be loaded.')
        }
      } finally {
        if (!cancelled) {
          setArtistsLoading(false)
          setFestivalsLoading(false)
        }
      }
    }

    loadData()

    return () => {
      cancelled = true
    }
  }, [])

  const closeMenu = () => setMenuOpen(false)

  const featuredArtists = lineupArtists.slice(0, 36)

  return (
    <div className="min-h-screen overflow-hidden bg-[#151121] text-white">

      {/* NAVBAR */}

      <nav className="fixed top-0 z-50 w-full border-b border-purple-300/10 bg-[#151121]/85 backdrop-blur-xl">

        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-6">

          <a href="/" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-400 to-violet-700">
              <Music2 size={23} />
            </div>

            <span className="text-xl font-black tracking-tight">
              FREQUENCY<span className="text-purple-400">.</span>
            </span>
          </a>

          <div className="hidden items-center gap-9 md:flex">
            <a href="#festivals" className="nav-link">Festivals</a>
            <a href="#artists" className="nav-link">Artists</a>
            <a href="#about" className="nav-link">About</a>

            {isCustomer && (
              <>
                <a href="/my-orders" className="nav-link font-bold text-purple-300 hover:text-white">My Orders</a>
                <a href="/refunds" className="nav-link font-bold text-purple-300 hover:text-white">Refunds</a>
                <a href="/my-tickets" className="nav-link font-bold text-purple-300 hover:text-white">My Tickets</a>
              </>
            )}
          </div>

          <div className="hidden items-center gap-4 md:flex">
            {isAdmin ? (
              <a href="/admin" className="font-semibold hover:text-purple-300">Admin dashboard</a>
            ) : (
              <a href={isCustomer ? '/my-orders' : '/login'} className="font-semibold hover:text-purple-300">
                {isCustomer ? 'My account' : 'Log in'}
              </a>
            )}

            {isCustomer || isAdmin ? (
              <CustomerLogout />
            ) : (
              <a href="/register" className="purple-button">
                Create account <ArrowUpRight size={17} />
              </a>
            )}
          </div>

          <button
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-white hover:bg-white/5 md:hidden"
            type="button"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X size={26} /> : <Menu size={26} />}
          </button>

        </div>

        {menuOpen && (
          <div className="border-t border-white/10 bg-[#20172f] px-6 py-6 md:hidden">
            <div className="flex flex-col gap-5">
              <a href="#festivals" onClick={closeMenu}>Festivals</a>
              <a href="#artists" onClick={closeMenu}>Artists</a>
              <a href="#about" onClick={closeMenu}>About</a>

              {isCustomer && (
                <>
                  <a href="/my-orders" onClick={closeMenu} className="font-bold text-purple-300">My Orders</a>
                  <a href="/refunds" onClick={closeMenu} className="font-bold text-purple-300">Refunds</a>
                  <a href="/my-tickets" onClick={closeMenu} className="font-bold text-purple-300">My Tickets</a>
                </>
              )}

              {isAdmin && <a href="/admin" onClick={closeMenu} className="font-bold text-purple-300">Admin dashboard</a>}

              {!isAdmin && <a href={isCustomer ? '/my-orders' : '/login'} onClick={closeMenu}>{isCustomer ? 'My account' : 'Log in'}</a>}

              {isCustomer || isAdmin ? (
                <CustomerLogout className="w-full" />
              ) : (
                <a href="/register" onClick={closeMenu} className="purple-button">Create account</a>
              )}
            </div>
          </div>
        )}

      </nav>

      {/* HERO */}

      <section className="hero-section relative flex min-h-[850px] items-center overflow-hidden pt-20">

        <div className="absolute inset-0">
          <img
            src="https://images.unsplash.com/photo-1459749411175-04bf5292ceea?auto=format&fit=crop&w=2000&q=90"
            alt="Music festival"
            className="hero-image h-full w-full object-cover"
          />

          <div className="absolute inset-0 bg-gradient-to-r from-[#151121]/90 via-[#151121]/55 to-[#151121]/20" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#151121] via-transparent to-[#151121]/30" />
        </div>

        <div className="purple-glow left-[-200px] top-20" />
        <div className="purple-glow right-[-200px] top-40" />

        <div className="relative z-10 mx-auto w-full max-w-7xl px-6 py-24">

          <div className="max-w-3xl">

            <p className="mb-6 text-sm font-bold tracking-[0.2em] text-purple-200/80">FREQUENCY MUSIC FESTIVALS</p>

            <h1 className="max-w-3xl text-5xl font-black leading-[1.02] tracking-tight sm:text-6xl md:text-7xl">
              Music festivals, from lineup to ticket.
            </h1>

            <p className="mt-8 max-w-xl text-lg leading-relaxed text-purple-100/80 md:text-xl">
              Browse festivals, check performance schedules and see ticket availability.
            </p>

            <div className="mt-10 flex flex-wrap gap-4">
              <a href="#festivals" className="purple-button">
                Explore Festivals <ArrowRight size={18} />
              </a>

              <a href="#artists" className="outline-button">
                <Play size={17} /> View the lineup
              </a>
            </div>

            <div className="mt-16 flex flex-wrap gap-12 border-t border-purple-200/20 pt-8">

              <div>
                <p className="text-3xl font-black text-purple-300">
                  {festivalsLoading ? '...' : festivals.length}
                </p>
                <p className="mt-1 text-xs tracking-widest text-purple-200/60">
                  FESTIVALS
                </p>
              </div>

              <div>
                <p className="text-3xl font-black text-purple-300">
                  {artistsLoading ? '...' : featuredArtists.length}
                </p>
                <p className="mt-1 text-xs tracking-widest text-purple-200/60">
                  FESTIVAL ARTISTS
                </p>
              </div>

            </div>

          </div>
        </div>

        <div className="absolute bottom-10 right-10 z-10 hidden items-center gap-3 text-xs tracking-widest text-purple-200/70 lg:flex">
          <span className="h-px w-12 bg-purple-400" />
          SCROLL TO EXPLORE
        </div>

      </section>

      {/* FESTIVALS */}

      <section
        id="festivals"
        className="relative mx-auto max-w-7xl px-6 py-28"
      >

        <div className="purple-glow left-[-300px] top-20" />

        <div className="relative z-10 mb-14 flex flex-wrap items-end justify-between gap-6">

          <div>
            <p className="mb-4 text-sm font-bold tracking-[0.3em] text-purple-300">
              BROWSE
            </p>

            <h2 className="text-4xl font-black tracking-tight md:text-6xl">
              FESTIVALS
            </h2>
          </div>

          <a
            href="/#festivals"
            className="group flex items-center gap-2 font-bold hover:text-purple-300"
          >
            View all festivals
            <ArrowUpRight size={18} />
          </a>

        </div>

        {festivalError && (
          <p className="mb-8 text-red-300">{festivalError}</p>
        )}

        {festivalsLoading ? (
          <p className="py-16 text-center text-purple-200/70">
            Loading festivals...
          </p>
        ) : festivals.length === 0 ? (
          festivalError ? null : <p className="py-16 text-center text-purple-200/70">No festivals have been added yet.</p>
        ) : (
          <div className="relative z-10 grid gap-8 md:grid-cols-2">

            {festivals.map((festival, index) => (
              <article
                key={getFestivalId(festival) || index}
                className="festival-card group overflow-hidden rounded-3xl border border-purple-300/15 bg-[#261d36]"
              >

                <div className="relative h-72 overflow-hidden">
                  <img
                    src={festivalImages[index % festivalImages.length]}
                    alt={getFestivalName(festival)}
                    className="h-full w-full object-cover transition duration-700 group-hover:scale-110"
                  />

                  <div className="absolute inset-0 bg-gradient-to-t from-[#20172f]/90 to-transparent" />

                </div>

                <div className="p-8">

                  <h3 className="text-3xl font-black">
                    {getFestivalName(festival)}
                  </h3>

                  {getFestivalDescription(festival) && <p className="mt-3 leading-relaxed text-purple-100/60">
                    {getFestivalDescription(festival)}
                  </p>}

                  <a
                    href={`/festivals/${getFestivalId(festival)}`}
                    className="mt-8 flex items-center justify-between border-t border-purple-200/10 pt-6 font-bold transition hover:text-purple-300"
                  >
                    Explore Festival

                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-purple-500/20 transition group-hover:bg-purple-500">
                      <ArrowUpRight size={20} />
                    </span>
                  </a>

                  {festivalEditionIds[String(getFestivalId(festival))] ? <a
                    href={`/tickets?festival=${getFestivalId(festival)}&edition=${festivalEditionIds[String(getFestivalId(festival))]}`}
                    className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-purple-300 hover:text-white"
                  >
                    <Music2 size={16} />
                    Explore Tickets
                  </a> : <button disabled className="mt-4 inline-flex cursor-not-allowed items-center gap-2 text-sm font-bold text-purple-100/35">
                    <Music2 size={16} />
                    No tickets on sale
                  </button>}

                </div>
              </article>
            ))}

          </div>
        )}

      </section>

      {/* ARTISTS */}

      <section
        id="artists"
        className="relative overflow-hidden bg-[#241933] py-28"
      >

        <div className="purple-glow right-[-200px] top-10" />
        <div className="purple-glow bottom-0 left-[-200px]" />

        <div className="relative z-10 mx-auto max-w-7xl px-6">

          <div className="mb-14 flex flex-wrap items-end justify-between gap-6">

            <div>
              <p className="mb-4 text-sm font-bold tracking-[0.3em] text-purple-300">
                THE LINEUP
              </p>

              <h2 className="text-4xl font-black tracking-tight md:text-6xl">
                MEET THE{' '}
                <span className="text-purple-300/50">
                  ARTISTS.
                </span>
              </h2>

              <p className="mt-5 text-purple-100/60">
              Artists on the schedule, with the festivals where they perform.
              </p>
            </div>

          </div>

          {artistError && (
            <p className="mb-8 text-red-300">{artistError}</p>
          )}

          {artistsLoading ? (
            <p className="py-16 text-center text-purple-200/70">
              Loading artists...
            </p>
          ) : featuredArtists.length === 0 ? (
            artistError ? null : <p className="py-16 text-center text-purple-200/70">No artists are on the schedule yet.</p>
          ) : (
            <div className="grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 sm:gap-x-8 lg:grid-cols-4 lg:gap-x-10">

              {featuredArtists.map(({ artist, festivals: artistFestivals }, index) => {
                const name = getArtistName(artist)
                const initials = getArtistInitials(name)
                const image = getArtistImage(artist)

                return (
                  <article
                    key={getArtistId(artist) || name}
                    className="artist-card group min-w-0"
                  >
                    {image ? (
                      <div className={`relative overflow-hidden bg-[#2c1e40] ${index % 3 === 1 ? 'aspect-[4/5]' : 'aspect-[3/4]'}`}>
                        <div className="absolute inset-0 flex items-center justify-center bg-[#2c1e40] text-5xl font-semibold text-purple-100/70" aria-hidden="true">{initials}</div>
                        <img
                          src={image}
                          alt={name}
                          loading="lazy"
                          className="relative h-full w-full object-cover transition duration-700 group-hover:scale-[1.03]"
                          onError={(event) => { event.currentTarget.parentElement?.style.setProperty('display', 'none') }}
                        />
                      </div>
                    ) : (
                      <div className="mb-3 flex items-center gap-3 border-b border-purple-200/15 py-4" aria-hidden="true">
                        <span className="text-sm font-bold tracking-[0.2em] text-purple-300/80">{initials}</span>
                        <span className="h-px flex-1 bg-purple-200/10" />
                      </div>
                    )}
                    <div className="pt-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                        <h3 className="min-w-0 break-words text-lg font-bold leading-tight">{name}</h3>
                        <span className="text-[10px] font-semibold tracking-wider text-purple-200/50">{getArtistType(artist)}</span>
                      </div>
                      {getArtistCountry(artist) && <p className="mt-1 text-sm text-purple-200/60">{getArtistCountry(artist)}</p>}
                      <p className="mt-2 text-xs leading-relaxed text-purple-300/80">{artistFestivals.join(' · ')}</p>
                    </div>
                  </article>
                )
              })}

            </div>
          )}

        </div>
      </section>

      {/* ABOUT */}

      <section
        id="about"
        className="relative mx-auto max-w-7xl px-6 py-32"
      >

        <div className="purple-glow left-[-250px] top-20" />

        <div className="relative z-10 grid items-center gap-16 md:grid-cols-2">

          <div className="relative">
            <img
              src="https://images.unsplash.com/photo-1506157786151-b8491531f063?auto=format&fit=crop&w=1200&q=85"
              alt="Festival experience"
              className="h-[500px] w-full rounded-3xl object-cover shadow-2xl shadow-purple-900/30"
            />

          </div>

          <div>
            <p className="mb-5 text-sm font-bold tracking-[0.3em] text-purple-300">
              ABOUT FREQUENCY
            </p>

            <h2 className="text-5xl font-black leading-tight tracking-tight md:text-6xl">
              Choose a festival with the details in front of you.
            </h2>

            <p className="mt-8 text-lg leading-relaxed text-purple-100/70">
              Check dates and venues, explore the lineup, and see which ticket
              types are available for each edition.
            </p>

            <a
              href="/#festivals"
              className="purple-button mt-9"
            >
              Browse festivals <ChevronRight size={18} />
            </a>
          </div>

        </div>
      </section>

      {/* CTA */}

      <section className="px-6 pb-28">

        <div className="cta-section relative mx-auto max-w-7xl overflow-hidden rounded-3xl px-8 py-24 text-center md:px-20">

          <div className="relative z-10">

            <p className="mb-5 text-sm font-black tracking-[0.3em] text-purple-100">
              YOUR FREQUENCY ACCOUNT
            </p>

            <h2 className="text-4xl font-black tracking-tight md:text-7xl">
              Keep your tickets and orders together.
            </h2>

            <a
              href="/register"
              className="purple-button mt-9"
            >
              Create an account <ArrowRight size={18} />
            </a>

          </div>
        </div>
      </section>

      {/* FOOTER */}

      <footer
        className="border-t border-purple-300/10 bg-[#120e1b]"
      >

        <div className="mx-auto max-w-7xl px-6 py-16">

          <div className="grid gap-12 md:grid-cols-4">

            <div className="md:col-span-2">

              <a href="/" className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-400 to-violet-700">
                  <Music2 size={23} />
                </div>

                <span className="text-xl font-black tracking-tight">
                  FREQUENCY<span className="text-purple-400">.</span>
                </span>
              </a>

              <p className="mt-6 max-w-sm leading-relaxed text-purple-100/50">
                Festival details, lineups and tickets in one place.
              </p>
            </div>

            <div>
              <h4 className="mb-6 font-black">
                EXPLORE
              </h4>

              <div className="flex flex-col gap-4 text-sm text-purple-100/50">
                <a href="#festivals" className="footer-link">Festivals</a>
                <a href="#artists" className="footer-link">Artists</a>
                <a href="/#festivals" className="footer-link">Tickets</a>
                <a href="#about" className="footer-link">About Us</a>
              </div>
            </div>

            <div>
              <h4 className="mb-6 font-black">
                ACCOUNT
              </h4>

              <div className="flex flex-col gap-4 text-sm text-purple-100/50">
                <a href="/login" className="footer-link">Log In</a>
                <a href="/register" className="footer-link">Create Account</a>
                <a href="/my-orders" className="footer-link">My Orders</a>
                <a href="/refunds" className="footer-link">Refunds</a>
                <a href="/my-tickets" className="footer-link">My Tickets</a>
              </div>
            </div>

          </div>

          <div className="mt-16 flex flex-col justify-between gap-4 border-t border-purple-200/10 pt-8 text-xs text-purple-200/40 md:flex-row">
            <p>© {new Date().getFullYear()} Frequency.</p>
          </div>

        </div>
      </footer>

    </div>
  )
}

// APP ROUTING

function AdminRoute() {
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [verificationError, setVerificationError] = useState(false)

  useEffect(() => {
    const token = getStoredToken()

    if (!token) {
      window.location.href = '/login'
      return
    }

    getAuthorizedUser(token)
      .then((user) => {
        if (user.role_id !== 1) {
          window.location.href = '/'
          return
        }

        setAuthorized(true)
      })
      .catch(() => setVerificationError(true))
      .finally(() => {
        setChecking(false)
      })
  }, [])

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#151121] text-white">
        Checking authorization...
      </div>
    )
  }

  if (verificationError) return <AuthorizationFailure />
  if (!authorized) return null
  return /^\/admin\/festivals\/\d+$/.test(window.location.pathname)
    ? <FestivalManagement />
    : <AdminDashboard />
}

function CustomerTicketsRoute() {
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [verificationError, setVerificationError] = useState(false)

  useEffect(() => {
    const token = getStoredToken()

    if (!token) {
      window.location.href = '/login'
      return
    }

    getAuthorizedUser(token)
      .then((user) => {
        if (user.role_id !== 2) {
          window.location.href =
            user.role_id === 1 ? '/admin' : '/'
          return
        }

        setAuthorized(true)
      })
      .catch(() => setVerificationError(true))
      .finally(() => {
        setChecking(false)
      })
  }, [])

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#151121] text-white">
        Checking authorization...
      </div>
    )
  }

  if (verificationError) return <AuthorizationFailure />
  return authorized ? <MyTickets /> : null
}

function CustomerAccountRoute({ view }: { view: 'orders' | 'refunds' }) {
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [verificationError, setVerificationError] = useState(false)

  useEffect(() => {
    const token = getStoredToken()
    if (!token) {
      window.location.href = '/login'
      return
    }

    getAuthorizedUser(token)
      .then((user) => {
        if (user.role_id !== 2) {
          window.location.href = user.role_id === 1 ? '/admin' : '/check-in'
          return
        }
        setAuthorized(true)
      })
      .catch(() => setVerificationError(true))
      .finally(() => setChecking(false))
  }, [])

  if (checking) {
    return <div className="flex min-h-screen items-center justify-center bg-[#151121] text-white">Checking authorization...</div>
  }
  if (verificationError) return <AuthorizationFailure />
  return authorized ? <CustomerAccount view={view} /> : null
}

function StaffCheckInRoute() {
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [verificationError, setVerificationError] = useState(false)

  useEffect(() => {
    const token = getStoredToken()

    if (!token) {
      window.location.href = '/login'
      return
    }

    getAuthorizedUser(token)
      .then((user) => {
        if (user.role_id !== 3) {
          window.location.href = user.role_id === 1 ? '/admin' : '/'
          return
        }

        setAuthorized(true)
      })
      .catch(() => setVerificationError(true))
      .finally(() => {
        setChecking(false)
      })
  }, [])

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#151121] text-white">
        Checking authorization...
      </div>
    )
  }

  if (verificationError) return <AuthorizationFailure />
  return authorized ? <TicketCheckIn /> : null
}

function App() {
  const currentPath = window.location.pathname

  if (currentPath === '/login') {
    return <Login />
  }

  if (currentPath === '/register') {
    return <Register />
  }

  if (currentPath === '/my-tickets') {
    return <CustomerTicketsRoute />
  }

  if (currentPath === '/my-orders') {
    return <CustomerAccountRoute view="orders" />
  }

  if (currentPath === '/refunds') {
    return <CustomerAccountRoute view="refunds" />
  }

  if (currentPath === '/check-in') {
    return <StaffCheckInRoute />
  }

  if (/^\/festivals\/\d+$/.test(currentPath)) {
    return <FestivalDetails />
  }

  if (currentPath === '/tickets') {
    return <TicketPurchase />
  }

  if (currentPath === '/admin') {
    return <AdminRoute />
  }

  if (/^\/admin\/festivals\/\d+$/.test(currentPath)) {
    return <AdminRoute />
  }

  return <HomePage />
}

export default App
