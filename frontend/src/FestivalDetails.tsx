import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  MapPin,
  Clock,
  Music2,
  Ticket,
  Mic2,
  Loader2,
} from 'lucide-react'
import CustomerLogout from './CustomerLogout'
import { API_URL } from './api'

// TYPES

type Festival = {
  FestivalID?: number
  FestivalName?: string
  FestivalDescription?: string
  festival_id?: number
  festival_name?: string
  description?: string
  [key: string]: unknown
}

type Edition = {
  edition_id?: number
  EditionID?: number
  edition_year?: number
  EditionYear?: number
  start_date?: string
  StartDate?: string
  end_date?: string
  EndDate?: string
  is_open?: boolean
  venue_name?: string
  VenueName?: string
  [key: string]: unknown
}

type Performance = {
  performance_id: number
  performance_name: string
  start_time: string
  end_time: string
  status: string
  stage_name: string
  artist_name: string
}

// HELPERS

function field(item: object | null, ...names: string[]): unknown {
  if (!item || typeof item !== 'object') return undefined

  const record = item as Record<string, unknown>

  for (const name of names) {
    const key = Object.keys(record).find(
      (k) =>
        k.toLowerCase().replace(/_/g, '') ===
        name.toLowerCase().replace(/_/g, '')
    )

    if (key && record[key] !== null && record[key] !== undefined) {
      return record[key]
    }
  }

  return undefined
}

function stringField(item: object | null, ...names: string[]): string | undefined {
  const value = field(item, ...names)
  return typeof value === 'string' ? value : undefined
}

function getEditionId(edition: Edition | null): number | undefined {
  if (!edition) return undefined

  const value = field(edition, 'EditionID', 'edition_id')
  const id = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(id) ? id : undefined
}

function formatDate(value?: string): string {
  if (!value) return 'Date to be announced'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return value

  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function formatTime(value?: string): string {
  if (!value) return '--:--'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return value

  return date.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

// COMPONENT

export default function FestivalDetails() {
  const festivalId = window.location.pathname
    .split('/')
    .filter(Boolean)
    .pop()

  const [festival, setFestival] = useState<Festival | null>(null)
  const [editions, setEditions] = useState<Edition[]>([])
  const [selectedEdition, setSelectedEdition] =
    useState<Edition | null>(null)

  const [schedule, setSchedule] = useState<Performance[]>([])

  const [loading, setLoading] = useState(true)
  const [scheduleLoading, setScheduleLoading] = useState(false)
  const [error, setError] = useState('')

  // LOAD FESTIVAL

  useEffect(() => {
    let cancelled = false

    async function loadFestival() {
      try {
        setLoading(true)
        setError('')

        if (!festivalId || !/^\d+$/.test(festivalId)) {
          throw new Error('Invalid festival ID.')
        }

        // Get festival details

        const festivalResponse = await fetch(
          `${API_URL}/festivals/${festivalId}`
        )

        if (!festivalResponse.ok) {
          throw new Error('Festival could not be found.')
        }

        const festivalData = await festivalResponse.json()

        // Get festival editions

        const editionsResponse = await fetch(
          `${API_URL}/festivals/${festivalId}/editions`
        )

        if (!editionsResponse.ok) {
          throw new Error('Festival editions could not be loaded.')
        }

        const editionsData = await editionsResponse.json()

        const editionList: Edition[] = Array.isArray(editionsData)
          ? editionsData
          : []

        if (cancelled) return

        setFestival(festivalData)
        setEditions(editionList)

        // Load first edition schedule

        const firstEdition = editionList.find((edition) => edition.is_open === true) ?? null
        if (firstEdition) {

          setSelectedEdition(firstEdition)

          const editionId = getEditionId(firstEdition)

          if (editionId !== undefined) {
            setScheduleLoading(true)

            const scheduleResponse = await fetch(
              `${API_URL}/artists/schedule/edition/${editionId}`
            )

            if (!scheduleResponse.ok) {
              throw new Error('Schedule could not be loaded.')
            }

            const scheduleData = await scheduleResponse.json()

            if (!cancelled) {
              setSchedule(
                Array.isArray(scheduleData) ? scheduleData : []
              )
            }
          }
        }
      } catch (err) {
        console.error(err)

        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Something went wrong.'
          )
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
          setScheduleLoading(false)
        }
      }
    }

    loadFestival()

    return () => {
      cancelled = true
    }
  }, [festivalId])

  // FESTIVAL INFORMATION

  const festivalName =
    stringField(festival, 'FestivalName', 'festival_name', 'name') ??
    'Festival'

  const description =
    stringField(
      festival,
      'FestivalDescription',
      'description',
      'Description'
    ) ?? ''

  const venue =
    stringField(selectedEdition, 'VenueName', 'venue_name') ??
    'Venue to be announced'

  const startDate = stringField(
    selectedEdition,
    'StartDate',
    'start_date'
  )

  const endDate = stringField(
    selectedEdition,
    'EndDate',
    'end_date'
  )

  // GROUP PERFORMANCES BY DATE

  const groupedSchedule = schedule.reduce(
    (groups: Record<string, Performance[]>, performance) => {
      const day = performance.start_time
        ? performance.start_time.substring(0, 10)
        : 'Other performances'

      if (!groups[day]) {
        groups[day] = []
      }

      groups[day].push(performance)

      return groups
    },
    {}
  )

  // LOADING SCREEN

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#151121] text-purple-200">
        <Loader2 className="mr-3 animate-spin" />
        Loading festival...
      </div>
    )
  }

  // ERROR SCREEN

  if (error && !festival) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#151121] px-6 text-center text-white">
        <h1 className="text-4xl font-black">
          Festival Not Found
        </h1>

        <p className="mt-4 text-purple-200/60">
          {error}
        </p>

        <a href="/" className="purple-button mt-8">
          <ArrowLeft size={18} />
          Back to Home
        </a>
      </div>
    )
  }

  if (!festival) return null

  // MAIN PAGE

  return (
    <div className="min-h-screen bg-[#151121] text-white">

      {/* NAVBAR */}

      <nav className="border-b border-purple-300/10 bg-[#151121]">
        <div className="mx-auto flex min-h-20 max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-4">

          <a href="/" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-400 to-violet-700">
              <Music2 size={23} />
            </div>

            <span className="text-xl font-black">
              FREQUENCY<span className="text-purple-400">.</span>
            </span>
          </a>

          <div className="flex flex-wrap items-center justify-end gap-3">
            <a href="/" className="flex min-h-10 items-center gap-2 text-sm font-bold text-purple-200 hover:text-white">
              <ArrowLeft size={17} /> Back to Home
            </a>
            <CustomerLogout />
          </div>

        </div>
      </nav>

      {/* HERO */}

      <section className="relative flex min-h-[480px] items-end overflow-hidden">

        <img
          src="https://images.unsplash.com/photo-1501386761578-eac5c94b800a?auto=format&fit=crop&w=2000&q=90"
          alt={festivalName}
          className="absolute inset-0 h-full w-full object-cover"
        />

        <div className="absolute inset-0 bg-gradient-to-t from-[#151121] via-[#151121]/50 to-[#151121]/20" />

        <div className="relative z-10 mx-auto w-full max-w-7xl px-6 pb-16 pt-28">

          <span className="rounded-full border border-purple-200/30 bg-purple-600/30 px-4 py-2 text-xs font-black tracking-widest">
            FREQUENCY FESTIVAL
          </span>

          <h1 className="mt-7 max-w-4xl text-5xl font-black tracking-tight md:text-7xl">
            {festivalName}
          </h1>

          {description && <p className="mt-6 max-w-2xl text-lg leading-relaxed text-purple-100/80">{description}</p>}

          <div className="mt-8 flex flex-wrap gap-7 text-sm text-purple-100">

            <span className="flex items-center gap-2">
              <CalendarDays className="text-purple-300" size={19} />

              {formatDate(startDate)}

              {endDate ? ` – ${formatDate(endDate)}` : ''}
            </span>

            <span className="flex items-center gap-2">
              <MapPin className="text-purple-300" size={19} />
              {venue}
            </span>

          </div>

        </div>

      </section>

      {/* PERFORMANCE SCHEDULE */}

      <section className="bg-[#241933] py-20">

        <div className="mx-auto max-w-7xl px-6">

          <div className="mb-12">

            <p className="text-xs font-black tracking-[0.3em] text-purple-300">
              THE LINEUP
            </p>

            <h2 className="mt-3 text-4xl font-black md:text-5xl">
              PERFORMANCE SCHEDULE
            </h2>

            <p className="mt-4 text-purple-100/60">
              Explore the artists and their performance times.
            </p>

          </div>

          {scheduleLoading ? (

            <div className="flex items-center justify-center py-16 text-purple-200">
              <Loader2 className="mr-3 animate-spin" />
              Loading schedule...
            </div>

          ) : schedule.length === 0 ? (

            <div className="rounded-2xl border border-purple-200/10 bg-[#291f38] px-6 py-16 text-center">

              <Music2 className="mx-auto text-purple-300" size={40} />

              <h3 className="mt-5 text-xl font-bold">
                Schedule not posted yet
              </h3>

              <p className="mt-2 text-sm text-purple-100/50">
                Performance details will appear here.
              </p>

            </div>

          ) : (

            <div className="space-y-12">

              {Object.entries(groupedSchedule)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([day, performances]) => (

                  <div key={day}>

                    <div className="mb-6 flex items-center gap-3">
                      <CalendarDays className="text-purple-300" />

                      <h3 className="text-2xl font-black">
                        {formatDate(day)}
                      </h3>
                    </div>

                    <div className="space-y-4">

                      {performances
                        .sort((a, b) =>
                          a.start_time.localeCompare(b.start_time)
                        )
                        .map((performance) => (

                          <article
                            key={performance.performance_id}
                            className="flex flex-col gap-5 rounded-2xl border border-purple-200/10 bg-[#291f38] p-6 transition hover:border-purple-400/40 md:flex-row md:items-center"
                          >

                            <div className="flex min-w-[110px] items-center gap-2 text-purple-300">
                              <Clock size={18} />

                              <span className="font-bold">
                                {formatTime(performance.start_time)}
                              </span>
                            </div>

                            <div className="flex-1">

                              <h4 className="text-xl font-black">
                                {performance.artist_name}
                              </h4>

                              <p className="mt-1 text-sm text-purple-100/50">
                                {performance.performance_name}
                              </p>

                            </div>

                            <div className="flex items-center gap-2 text-sm text-purple-200/70">
                              <Mic2 size={17} />
                              {performance.stage_name}
                            </div>

                            <div className="rounded-full bg-purple-500/15 px-4 py-2 text-xs font-bold text-purple-300">
                              {performance.status}
                            </div>

                          </article>

                        ))}

                    </div>

                  </div>

                ))}

            </div>

          )}

        </div>

      </section>

      {/* TICKETS */}

      <section className="mx-auto max-w-7xl px-6 py-24">

        <div className="rounded-3xl border border-purple-300/20 bg-[#261d36] px-8 py-16 text-center">

          <Ticket className="mx-auto text-purple-200" size={42} />

          <h2 className="mt-6 text-3xl font-black md:text-5xl">
            Tickets for this festival
          </h2>

          <p className="mx-auto mt-5 max-w-xl text-purple-100/70">
            Tickets for the currently active edition are shown automatically.
          </p>

          {editions.find((edition) => edition.is_open === true) ? (
            <a
              href={`/tickets?festival=${festivalId}`}
              className="purple-button mt-8"
            >
              View tickets
              <ArrowRight size={18} />
            </a>
          ) : editions.length > 0 ? (
            <p className="mt-6 text-sm text-purple-100/50">Sales closed</p>
          ) : (
            <p className="mt-6 text-sm text-purple-100/50">No edition is available yet.</p>
          )}

        </div>

      </section>

      {/* FOOTER */}

      <footer className="border-t border-purple-200/10 bg-[#120e1b] px-6 py-10 text-center text-sm text-purple-200/40">
        © {new Date().getFullYear()} Frequency.
      </footer>

    </div>
  )
}
