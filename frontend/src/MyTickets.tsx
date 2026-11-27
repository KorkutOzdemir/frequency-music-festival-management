import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Ticket,
  CalendarDays,
  CheckCircle2,
  Clock,
  XCircle,
  Loader2,
  Music2,
  Copy,
  RefreshCw,
  QrCode,
} from 'lucide-react'
import CustomerLogout from './CustomerLogout'
import { API_URL } from './api'

type TicketItem = {
  ticket_id?: number
  TicketID?: number

  ticket_code?: string
  TicketCode?: string

  ticket_status?: string
  TicketStatus?: string
  status?: string
  Status?: string

  order_id?: number
  OrderID?: number

  ticket_type?: string
  TicketType?: string
  type_name?: string
  TypeName?: string

  issued_at?: string
  IssuedAt?: string

  checked_in_at?: string
  CheckedInAt?: string

  festival_name?: string
  FestivalName?: string

  festival_date?: string
  FestivalDate?: string

  [key: string]: unknown
}

function getToken(): string | null {
  return (
    localStorage.getItem('access_token') ||
    sessionStorage.getItem('access_token')
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function getTicketList(data: unknown): TicketItem[] {
  if (Array.isArray(data)) return data as TicketItem[]
  if (!isRecord(data)) return []

  for (const key of ['tickets', 'items', 'data']) {
    if (Array.isArray(data[key])) return data[key] as TicketItem[]
  }

  return []
}

async function fetchTickets(): Promise<TicketItem[]> {
  const token = getToken()

  if (!token) {
    throw new Error('Please log in to view your tickets.')
  }

  const response = await fetch(`${API_URL}/tickets/my`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  })
  const data: unknown = await response.json().catch(() => ({}))

  if (!response.ok) {
    const detail = isRecord(data) ? data.detail : undefined
    throw new Error(
      typeof detail === 'string' ? detail : 'Could not load your tickets.'
    )
  }

  return getTicketList(data)
}

function getField(item: TicketItem, ...names: string[]): unknown {
  if (!item || typeof item !== 'object') return undefined

  const record = item as Record<string, unknown>

  for (const name of names) {
    const key = Object.keys(record).find(
      (itemKey) =>
        itemKey.toLowerCase().replace(/_/g, '') ===
        name.toLowerCase().replace(/_/g, '')
    )

    if (key && record[key] !== null && record[key] !== undefined) {
      return record[key]
    }
  }

  return undefined
}

function stringField(item: TicketItem, ...names: string[]): string | undefined {
  const value = getField(item, ...names)
  return typeof value === 'string' ? value : undefined
}

function getTicketCode(ticket: TicketItem): string {
  return stringField(ticket, 'TicketCode', 'ticket_code', 'Code') ??
    'Code unavailable'
}

function getTicketId(ticket: TicketItem): number {
  const value = getField(ticket, 'TicketID', 'ticket_id', 'id')
  const id = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(id) ? id : 0
}

function getTicketStatus(ticket: TicketItem): string {
  return (
    stringField(
      ticket,
      'TicketStatus',
      'ticket_status',
      'Status',
      'status'
    ) ?? 'UNKNOWN'
  )
}

function isExpiredTicket(ticket: TicketItem): boolean {
  const value = ticket.is_expired ?? ticket.IsExpired
  return value === true || value === 1 || value === 'true'
}

function getTicketType(ticket: TicketItem): string {
  return (
    stringField(
      ticket,
      'TicketType',
      'ticket_type',
      'TypeName',
      'type_name'
    ) ?? 'Festival Ticket'
  )
}

function getOrderId(ticket: TicketItem): string | number {
  const value = getField(ticket, 'OrderID', 'order_id')
  return typeof value === 'number' || typeof value === 'string' ? value : '-'
}

function formatDate(value?: string): string {
  if (!value) return 'Not available'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return value

  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function getStatusStyle(status: string) {
  const normalized = status.toUpperCase()

  if (
    normalized.includes('CHECKED') ||
    normalized.includes('USED')
  ) {
    return 'bg-blue-500/15 text-blue-300 border-blue-400/20'
  }

  if (
    normalized.includes('VALID') ||
    normalized.includes('ACTIVE') ||
    normalized.includes('ISSUED')
  ) {
    return 'bg-green-500/15 text-green-300 border-green-400/20'
  }

  if (
    normalized.includes('CANCEL') ||
    normalized.includes('REFUND') ||
    normalized.includes('INVALID')
  ) {
    return 'bg-red-500/15 text-red-300 border-red-400/20'
  }

  return 'bg-purple-500/15 text-purple-300 border-purple-400/20'
}

export default function MyTickets() {
  const [tickets, setTickets] = useState<TicketItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [copiedCode, setCopiedCode] = useState('')

  async function loadTickets() {
    setLoading(true)
    setError('')
    try {
      setTickets(await fetchTickets())
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Something went wrong.'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    void fetchTickets()
      .then((ticketList) => {
        if (active) setTickets(ticketList)
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(
          err instanceof Error
            ? err.message
            : 'Something went wrong.'
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedCode(code)

      setTimeout(() => {
        setCopiedCode('')
      }, 2000)
    } catch {
      setError('Could not copy ticket code.')
    }
  }

  const activeTickets = tickets.filter((ticket) => {
    const status = getTicketStatus(ticket).toUpperCase()
    return status === 'VALID' && !isExpiredTicket(ticket)
  })

  const expiredTickets = tickets.filter((ticket) =>
    getTicketStatus(ticket).toUpperCase() === 'VALID' && isExpiredTicket(ticket),
  )

  const checkedInTickets = tickets.filter((ticket) => {
    const status = getTicketStatus(ticket).toUpperCase()

    return (
      status.includes('CHECKED') ||
      status.includes('USED')
    )
  })

  const cancelledTickets = tickets.filter((ticket) => {
    const status = getTicketStatus(ticket).toUpperCase()

    return (
      status.includes('CANCEL') ||
      status.includes('REFUND') ||
      status.includes('INVALID')
    )
  })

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

      {/* HEADER */}

      <section className="border-b border-purple-200/10 bg-gradient-to-r from-purple-900/40 to-[#151121]">
        <div className="mx-auto max-w-7xl px-6 py-16">

          <p className="text-xs font-black tracking-[0.3em] text-purple-300">
            YOUR FREQUENCY ACCOUNT
          </p>

          <h1 className="mt-4 text-5xl font-black tracking-tight md:text-6xl">
            MY <span className="text-purple-300">TICKETS.</span>
          </h1>

          <p className="mt-5 max-w-xl leading-relaxed text-purple-100/60">
            View ticket details and copy a code when you need it.
          </p>

        </div>
      </section>

      <main className="mx-auto max-w-7xl px-6 py-14">

        {/* STATISTICS */}

        <div className="mb-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">

          <div className="rounded-2xl border border-purple-200/10 bg-[#261d36] p-6">
            <Ticket className="text-purple-300" size={25} />
            <p className="mt-5 text-3xl font-black">
              {tickets.length}
            </p>
            <p className="mt-1 text-sm text-purple-100/50">
              Total Tickets
            </p>
          </div>

          <div className="rounded-2xl border border-green-400/10 bg-[#261d36] p-6">
            <CheckCircle2 className="text-green-300" size={25} />
            <p className="mt-5 text-3xl font-black">
              {activeTickets.length}
            </p>
            <p className="mt-1 text-sm text-purple-100/50">
              Active Tickets
            </p>
          </div>

          <div className="rounded-2xl border border-blue-400/10 bg-[#261d36] p-6">
            <QrCode className="text-blue-300" size={25} />
            <p className="mt-5 text-3xl font-black">
              {checkedInTickets.length}
            </p>
            <p className="mt-1 text-sm text-purple-100/50">
              Checked In
            </p>
          </div>

          <div className="rounded-2xl border border-red-400/10 bg-[#261d36] p-6">
            <XCircle className="text-red-300" size={25} />
            <p className="mt-5 text-3xl font-black">
              {cancelledTickets.length}
            </p>
            <p className="mt-1 text-sm text-purple-100/50">
              Cancelled / Refunded
            </p>
          </div>

        </div>

        {/* TICKET LIST HEADER */}

        <div className="mb-8 flex flex-wrap items-center justify-between gap-5">

          <div>
            <p className="text-xs font-black tracking-[0.3em] text-purple-300">
              YOUR COLLECTION
            </p>

            <h2 className="mt-3 text-3xl font-black">
              Your Festival Tickets
            </h2>
          </div>

          <button
            onClick={loadTickets}
            disabled={loading}
            className="outline-button"
          >
            <RefreshCw
              size={17}
              className={loading ? 'animate-spin' : ''}
            />
            Refresh
          </button>

        </div>

        {/* ERROR */}

        {error && (
          <div className="mb-8 rounded-xl border border-red-400/20 bg-red-500/10 p-5 text-red-200">
            {error}

            {!getToken() && (
              <a
                href="/login"
                className="ml-2 font-bold underline"
              >
                Log in
              </a>
            )}
          </div>
        )}

        {/* LOADING */}

        {loading ? (

          <div className="flex items-center justify-center py-24 text-purple-200">
            <Loader2 className="mr-3 animate-spin" />
            Loading your tickets...
          </div>

        ) : tickets.length === 0 ? (

          <div className="rounded-3xl border border-purple-200/10 bg-[#261d36] px-6 py-20 text-center">

            <Ticket
              size={55}
              className="mx-auto text-purple-300/50"
            />

            <h3 className="mt-6 text-2xl font-black">
              No Tickets Yet
            </h3>

            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-purple-100/50">
              Tickets you purchase will appear here.
            </p>

            <a href="/#festivals" className="purple-button mt-8">
              Explore Festivals
            </a>

          </div>

        ) : (

          <div className="grid gap-6 md:grid-cols-2">

            {tickets.filter((ticket) => !(
              getTicketStatus(ticket).toUpperCase() === 'VALID' && isExpiredTicket(ticket)
            )).map((ticket, index) => {
              const code = getTicketCode(ticket)
              const status = getTicketStatus(ticket)

      const issuedAt = stringField(
                ticket,
                'IssuedAt',
                'issued_at'
              )

      const festivalName = stringField(
                ticket,
                'FestivalName',
                'festival_name'
              )

              return (

                <article
                  key={getTicketId(ticket) || index}
                  className="overflow-hidden rounded-3xl border border-purple-300/15 bg-[#261d36]"
                >

                  {/* TICKET TOP */}

                  <div className="relative overflow-hidden bg-gradient-to-r from-purple-800/70 to-violet-900/70 p-7">

                    <div className="absolute -right-8 -top-12 h-40 w-40 rounded-full border-[25px] border-white/5" />

                    <div className="relative z-10 flex items-start justify-between gap-4">

                      <div>
                        <p className="text-xs font-black tracking-[0.25em] text-purple-100/60">
                          FREQUENCY FESTIVAL PASS
                        </p>

                        <h3 className="mt-4 text-2xl font-black">
                          {festivalName ?? 'Festival Ticket'}
                        </h3>

                        <p className="mt-2 text-sm text-purple-100/70">
                          {getTicketType(ticket)}
                        </p>
                      </div>

                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10">
                        <Ticket size={25} />
                      </div>

                    </div>

                  </div>

                  {/* TICKET DETAILS */}

                  <div className="p-7">

                    <div className="flex flex-wrap items-center justify-between gap-3">

                      <span
                        className={`rounded-full border px-4 py-2 text-xs font-black tracking-wider ${getStatusStyle(status)}`}
                      >
                        {status.replace(/_/g, ' ')}
                      </span>

                      <span className="text-xs text-purple-100/40">
                        Order #{getOrderId(ticket)}
                      </span>

                    </div>

                    <div className="mt-7">

                      <p className="text-xs font-bold tracking-widest text-purple-200/50">
                        TICKET CODE
                      </p>

                      <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-dashed border-purple-300/30 bg-[#151121] p-4">

                        <span className="break-all font-mono text-lg font-black tracking-wider text-purple-200">
                          {code}
                        </span>

                        <button
                          onClick={() => copyCode(code)}
                          className="shrink-0 rounded-lg bg-purple-500/20 p-3 text-purple-300 transition hover:bg-purple-500/40"
                          title="Copy ticket code"
                        >
                          {copiedCode === code ? (
                            <CheckCircle2 size={18} />
                          ) : (
                            <Copy size={18} />
                          )}
                        </button>

                      </div>

                      {copiedCode === code && (
                        <p className="mt-2 text-xs text-green-300">
                          Ticket code copied!
                        </p>
                      )}

                    </div>

                    <div className="mt-7 grid grid-cols-2 gap-5 border-t border-purple-200/10 pt-6">

                      <div>
                        <p className="text-xs text-purple-100/40">
                          Ticket ID
                        </p>

                        <p className="mt-2 font-bold">
                          #{getTicketId(ticket) || '-'}
                        </p>
                      </div>

                      <div>
                        <p className="text-xs text-purple-100/40">
                          Order ID
                        </p>

                        <p className="mt-2 font-bold">
                          #{getOrderId(ticket)}
                        </p>
                      </div>

                      <div className="col-span-2">
                        <p className="flex items-center gap-2 text-xs text-purple-100/40">
                          <CalendarDays size={14} />
                          Issued Date
                        </p>

                        <p className="mt-2 font-bold">
                          {formatDate(issuedAt)}
                        </p>
                      </div>

                    </div>

                    <div className="mt-6 flex items-center gap-2 border-t border-purple-200/10 pt-5 text-xs text-purple-100/40">

                      <Clock size={15} />

                      Present your ticket code at the festival entrance.

                    </div>

                  </div>

                </article>

              )
            })}

            {expiredTickets.length > 0 && <details className="md:col-span-2 rounded-2xl border border-white/10 bg-[#211b2c] p-5">
              <summary className="cursor-pointer font-semibold text-purple-100/70">Expired / past ({expiredTickets.length})</summary>
              <div className="mt-4 divide-y divide-white/10">
                {expiredTickets.map((ticket) => <div key={getTicketId(ticket)} className="flex flex-wrap justify-between gap-3 py-3 text-sm text-purple-100/60">
                  <span>{stringField(ticket, 'festival_name', 'FestivalName') ?? 'Festival'} · {stringField(ticket, 'ticket_type', 'TicketType', 'TypeName') ?? 'Ticket'}</span>
                  <span>{formatDate(stringField(ticket, 'edition_start_date', 'EditionStartDate'))} – {formatDate(stringField(ticket, 'edition_end_date', 'EditionEndDate'))}</span>
                </div>)}
              </div>
            </details>}

          </div>

        )}

      </main>

      {/* FOOTER */}

      <footer className="border-t border-purple-200/10 bg-[#120e1b] px-6 py-10 text-center text-sm text-purple-200/40">
        © {new Date().getFullYear()} Frequency.
      </footer>

    </div>
  )
}
