import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Loader2,
  Minus,
  Music2,
  Plus,
  ShoppingCart,
  Ticket,
  Trash2,
  AlertCircle,
} from 'lucide-react'
import CustomerLogout from './CustomerLogout'
import { API_URL } from './api'

// TYPES

type TicketType = {
  edition_ticket_type_id: number
  edition_id: number
  ticket_type_id: number
  type_name: string
  description: string
  price: number
  total_quantity: number
  reserved_quantity: number
  sold_quantity: number
  available_quantity: number
  is_available: boolean
  sales_open: boolean
  edition_status?: string
  edition_start_date?: string
  edition_end_date?: string
  sales_start_date?: string
  sales_end_date?: string
}

type CartItem = {
  ticket: TicketType
  quantity: number
}

type PurchasedTicket = {
  ticket_id: number
  ticket_code: string
  status: string
  issued_at?: string
  order_id?: number
  ticket_type?: string
}

// HELPERS

function getToken(): string | null {
  return (
    localStorage.getItem('access_token') ||
    sessionStorage.getItem('access_token')
  )
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function getTicketList(data: unknown): TicketType[] {
  if (Array.isArray(data)) return data as TicketType[]
  const record = asRecord(data)
  if (!record) return []

  for (const key of ['tickets', 'items', 'data']) {
    if (Array.isArray(record[key])) return record[key] as TicketType[]
  }

  return []
}

function getPurchasedTicketList(data: unknown): PurchasedTicket[] {
  if (Array.isArray(data)) return data as PurchasedTicket[]
  const record = asRecord(data)
  return Array.isArray(record?.tickets)
    ? record.tickets as PurchasedTicket[]
    : []
}

function findReservationId(data: unknown): number | null {
  const record = asRecord(data)
  const reservation = asRecord(record?.reservation)
  const rows = Array.isArray(record?.reservation) ? record.reservation : []
  const firstRow = asRecord(rows[0])
  const candidates = [
    firstRow?.ReservationID,
    firstRow?.reservation_id,
    reservation?.ReservationID,
    reservation?.reservation_id,
    record?.reservation_id,
    record?.ReservationID,
  ]
  const found = candidates.find(
    (value) =>
      (typeof value === 'number' || typeof value === 'string') &&
      String(value).trim() !== ''
  )
  if (found === undefined) return null
  const reservationId = Number(found)
  return Number.isInteger(reservationId) && reservationId > 0
    ? reservationId
    : null
}

function getErrorMessage(data: unknown): string {
  const record = asRecord(data)
  if (typeof record?.detail === 'string') return record.detail
  if (typeof record?.message === 'string') return record.message
  return 'Something went wrong. Please try again.'
}

function money(value: number): string {
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    maximumFractionDigits: 2,
  }).format(value)
}

function findOrderId(data: unknown): number | null {
  const record = asRecord(data)
  if (!record) return null

  const order = asRecord(record.order)
  const result = asRecord(record.result)
  const resultRows = Array.isArray(record.result) ? record.result : []
  const firstResult = asRecord(resultRows[0])
  const candidates = [
    order?.OrderID,
    order?.order_id,
    result?.OrderID,
    result?.order_id,
    firstResult?.OrderID,
    firstResult?.order_id,
    record.OrderID,
    record.order_id,
  ]

  const found = candidates.find(
    (value) =>
      (typeof value === 'number' || typeof value === 'string') &&
      String(value).trim() !== ''
  )

  if (found === undefined) return null
  const orderId = Number(found)
  return Number.isInteger(orderId) && orderId > 0 ? orderId : null
}

async function apiRequest(
  endpoint: string,
  method = 'GET',
  body?: unknown
): Promise<unknown> {
  const token = getToken()

  if (!token) {
    throw new Error('Please log in before purchasing tickets.')
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })

  const data: unknown = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new Error(getErrorMessage(data))
  }

  return data
}

async function publicRequest(endpoint: string): Promise<unknown> {
  const response = await fetch(`${API_URL}${endpoint}`)
  const data: unknown = await response.json().catch(() => ({}))

  if (!response.ok) throw new Error(getErrorMessage(data))
  return data
}

// COMPONENT

export default function TicketPurchase() {
  const params = new URLSearchParams(window.location.search)

  const initialFestivalId = Number(params.get('festival')) || 0

  const [editionId, setEditionId] = useState(0)
  const [festivalName, setFestivalName] = useState('')
  const [editionYear, setEditionYear] = useState<number | null>(null)
  const [editionDateRange, setEditionDateRange] = useState('')

  const [tickets, setTickets] = useState<TicketType[]>([])
  const [cart, setCart] = useState<CartItem[]>([])

  const [loading, setLoading] = useState(initialFestivalId > 0)
  const [processing, setProcessing] = useState(false)

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [paymentMethod, setPaymentMethod] = useState('CREDIT_CARD')

  const [purchasedTickets, setPurchasedTickets] = useState<
    PurchasedTicket[]
  >([])

  const [orderId, setOrderId] = useState<number | null>(null)

  // LOAD THE EDITION THAT BELONGS TO THE FESTIVAL LINKED FROM THE PREVIOUS PAGE
  useEffect(() => {
    let active = true
    async function loadFestivalTickets() {
      try {
        setLoading(true)
        setError('')

        let selectedEditionId = 0
        if (initialFestivalId > 0) {
          const festivalData = asRecord(await publicRequest(`/festivals/${initialFestivalId}`))
          if (!festivalData) throw new Error('Festival could not be found.')
          const name = festivalData.festival_name ?? festivalData.FestivalName
          if (typeof name === 'string') setFestivalName(name)

          const editionsData = await publicRequest(`/festivals/${initialFestivalId}/editions`)
          const editions = Array.isArray(editionsData)
            ? editionsData.map(asRecord).filter((edition): edition is Record<string, unknown> => edition !== null)
            : []
          const selectedEdition = editions.find((edition) => edition.is_open === true)
          if (!selectedEdition) throw new Error('This festival does not have an active edition on sale.')

          selectedEditionId = Number(selectedEdition.edition_id ?? selectedEdition.EditionID)
          if (!Number.isInteger(selectedEditionId) || selectedEditionId <= 0) {
            throw new Error('The festival edition could not be identified.')
          }
          if (active) {
            setEditionId(selectedEditionId)
            const year = Number(selectedEdition.edition_year ?? selectedEdition.EditionYear)
            setEditionYear(Number.isFinite(year) ? year : null)
            const startDate = selectedEdition.start_date ?? selectedEdition.StartDate
            const endDate = selectedEdition.end_date ?? selectedEdition.EndDate
            if (typeof startDate === 'string') {
              setEditionDateRange(typeof endDate === 'string' && endDate !== startDate
                ? `${startDate} – ${endDate}`
                : startDate)
            }
          }
        }

        if (selectedEditionId <= 0) {
          setTickets([])
          return
        }

        const ticketData = await publicRequest(`/tickets/editions/${selectedEditionId}`)
        if (active) setTickets(getTicketList(ticketData))
      } catch (err) {
        if (!active) return
        setTickets([])
        setError(err instanceof Error ? err.message : 'Could not load tickets.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadFestivalTickets()
    return () => { active = false }
  }, [initialFestivalId])

  // CART FUNCTIONS

  function addToCart(ticket: TicketType) {
    setError('')
    setSuccess('')

    const available = Number(ticket.available_quantity ?? 0)

    if (!ticket.sales_open || !ticket.is_available || available <= 0) {
      const start = ticket.sales_start_date ? new Date(ticket.sales_start_date).getTime() : Number.NaN
      const end = ticket.sales_end_date ? new Date(ticket.sales_end_date).getTime() : Number.NaN
      setError(available <= 0 ? 'This ticket is sold out.'
        : Number.isFinite(start) && Date.now() < start ? 'Ticket sales have not started yet.'
          : Number.isFinite(end) && Date.now() > end ? 'Ticket sales have ended.'
            : 'Ticket sales are closed.')
      return
    }

    const existing = cart.find(
      (item) => item.ticket.edition_ticket_type_id === ticket.edition_ticket_type_id
    )
    if (existing) {
      if (existing.quantity >= available) {
        setError('No more tickets of this type are available.')
        return
      }
      setCart(cart.map((item) => item.ticket.edition_ticket_type_id === ticket.edition_ticket_type_id
        ? { ...item, quantity: item.quantity + 1 }
        : item))
      return
    }
    setCart([...cart, { ticket, quantity: 1 }])
  }

  function changeQuantity(
    ticketId: number,
    amount: number
  ) {
    setCart((current) =>
      current
        .map((item) => {
          if (
            item.ticket.edition_ticket_type_id !== ticketId
          ) {
            return item
          }

          const nextQuantity = item.quantity + amount

          if (nextQuantity <= 0) return null

          if (
            nextQuantity >
            Number(item.ticket.available_quantity)
          ) {
            return item
          }

          return {
            ...item,
            quantity: nextQuantity,
          }
        })
        .filter((item): item is CartItem => item !== null)
    )
  }

  function removeFromCart(ticketId: number) {
    setCart((current) =>
      current.filter(
        (item) =>
          item.ticket.edition_ticket_type_id !== ticketId
      )
    )
  }

  const cartQuantity = cart.reduce(
    (total, item) => total + item.quantity,
    0
  )

  const cartTotal = cart.reduce(
    (total, item) =>
      total + Number(item.ticket.price) * item.quantity,
    0
  )

  // COMPLETE PURCHASE FLOW

  async function purchaseTickets() {
    if (cart.length === 0) {
      setError('Your cart is empty.')
      return
    }

    if (!getToken()) {
      setError('Please log in before purchasing tickets.')
      return
    }

    try {
      setProcessing(true)
      setError('')
      setSuccess('')
      setPurchasedTickets([])
      setOrderId(null)

      // STEP 1: CREATE RESERVATION

      const reservationData = await apiRequest(
        '/orders/reservations',
        'POST',
        {
          items: cart.map((item) => ({
            edition_ticket_type_id:
              item.ticket.edition_ticket_type_id,
            quantity: item.quantity,
          })),
        }
      )

      const reservationId = findReservationId(reservationData)

      if (!reservationId) {
        throw new Error(
          'Reservation was created, but its ID could not be retrieved.'
        )
      }

      // STEP 2: CREATE ORDER

      const orderData = await apiRequest(
        '/orders/',
        'POST',
        {
          reservation_id: Number(reservationId),
        }
      )

      const createdOrderId = findOrderId(orderData)

      if (!createdOrderId) {
        throw new Error(
          'Order was created, but its ID could not be retrieved.'
        )
      }

      setOrderId(createdOrderId)

      // STEP 3: PROCESS PAYMENT

      await apiRequest(
        '/payments/',
        'POST',
        {
          order_id: createdOrderId,
          payment_method: paymentMethod,
        }
      )

      // STEP 4: GENERATE TICKETS

      await apiRequest(
        `/tickets/generate/${createdOrderId}`,
        'POST'
      )

      // STEP 5: GET PURCHASED TICKETS

      const myTicketsData = await apiRequest('/tickets/my')

      const myTickets = getPurchasedTicketList(myTicketsData)

      const orderTickets = myTickets.filter(
        (ticket) => Number(ticket.order_id) === createdOrderId
      )

      setPurchasedTickets(orderTickets)

      setCart([])
      const updatedTicketData = await publicRequest(`/tickets/editions/${editionId}`)
      setTickets(getTicketList(updatedTicketData))
      setSuccess('Your order is confirmed.')

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Purchase failed.'
      )
    } finally {
      setProcessing(false)
    }
  }

  // PAGE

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

      <section className="border-b border-purple-200/10 bg-gradient-to-r from-purple-900/40 to-[#151121]">

        <div className="mx-auto max-w-7xl px-6 py-16">

          <p className="text-xs font-black tracking-[0.3em] text-purple-300">
            YOUR FESTIVAL EXPERIENCE
          </p>

          <h1 className="mt-4 text-5xl font-black tracking-tight md:text-6xl">
            GET YOUR <span className="text-purple-300">TICKETS.</span>
          </h1>

          <p className="mt-5 max-w-xl leading-relaxed text-purple-100/60">
            {festivalName
              ? `Available tickets for ${festivalName}${editionYear ? ` ${editionYear}` : ''}.`
              : 'Open tickets from a festival page to see the correct festival edition.'}
          </p>

        </div>

      </section>

      <main className="mx-auto max-w-7xl px-6 py-14">

        {festivalName && (
          <section aria-label="Selected festival" className="mb-12 flex flex-wrap items-center gap-4 rounded-2xl border border-purple-200/10 bg-[#261d36] p-6">
            <CalendarDays className="shrink-0 text-purple-300" size={22} />
            <div>
              <h2 className="text-xl font-black">
                {festivalName}{editionYear ? ` · ${editionYear}` : ''}
              </h2>
              {editionDateRange && <p className="mt-1 text-sm text-purple-100/60">{editionDateRange}</p>}
            </div>
          </section>
        )}

        {/* MESSAGES */}

        {error && (

          <div role="alert" className="mb-8 flex items-start gap-3 rounded-xl border border-red-400/20 bg-red-500/10 p-5 text-red-200">

            <AlertCircle size={20} className="mt-0.5 shrink-0" />

            <p>{error}</p>

          </div>

        )}

        {success && (

          <div role="status" className="mb-8 rounded-2xl border border-green-400/20 bg-green-500/10 p-6">

            <div className="flex items-center gap-3 text-green-300">

              <CheckCircle2 size={24} />

              <h3 className="text-xl font-black">
                Purchase confirmed
              </h3>

            </div>

            <p className="mt-3 text-green-100/70">
              {success}
            </p>

            {orderId && (
              <p className="mt-2 text-sm text-green-100/60">
                Order ID: {orderId}
              </p>
            )}

            {purchasedTickets.length > 0 && (

              <div className="mt-6 grid gap-3 sm:grid-cols-2">

                {purchasedTickets.map((ticket) => (

                  <div
                    key={ticket.ticket_id}
                    className="rounded-xl border border-green-300/20 bg-green-500/5 p-4"
                  >

                    <p className="text-xs text-green-200/60">
                      {ticket.ticket_type ?? 'FESTIVAL TICKET'}
                    </p>

                    <p className="mt-2 text-lg font-black tracking-wider">
                      {ticket.ticket_code}
                    </p>

                    <p className="mt-2 text-xs text-green-200/60">
                      Status: {ticket.status}
                    </p>

                  </div>

                ))}

              </div>

            )}

            <a
              href="/my-tickets"
              className="mt-6 inline-flex items-center gap-2 font-bold text-green-300 hover:text-white"
            >
              View My Tickets <ArrowRight size={17} />
            </a>

          </div>

        )}

        <div className="grid items-start gap-10 lg:grid-cols-[1fr_380px]">

          {/* TICKET LIST */}

          <section>

            <div className="mb-8 flex items-center justify-between">

              <div>

                <p className="text-xs font-black tracking-[0.3em] text-purple-300">
                  AVAILABLE OPTIONS
                </p>

                <h2 className="mt-3 text-3xl font-black">
                  Choose Your Ticket
                </h2>

              </div>

              <div className="flex items-center gap-2 text-purple-300">
                <Ticket size={20} />
                <span className="text-sm font-bold">
                  {tickets.length} Types
                </span>
              </div>

            </div>

            {loading ? (

              <div className="flex items-center justify-center py-20 text-purple-200">
                <Loader2 className="mr-3 animate-spin" />
                Loading tickets...
              </div>

            ) : tickets.length === 0 ? (

              <div className="rounded-2xl border border-purple-200/10 bg-[#261d36] px-6 py-16 text-center">

                <Ticket
                  size={42}
                  className="mx-auto text-purple-300"
                />

                <h3 className="mt-5 text-xl font-black">
                  No tickets found
                </h3>

                <p className="mt-2 text-sm text-purple-100/50">
                  {editionId > 0
                    ? 'This edition is not on sale.'
                    : 'Choose a festival from the festival list to see its tickets.'}
                </p>
                {editionId <= 0 && <a href="/#festivals" className="purple-button mt-6">Browse festivals</a>}

              </div>

            ) : (

              <div className="space-y-5">

                {tickets.map((ticket) => {

                  const available = Number(
                    ticket.available_quantity ?? 0
                  )

                  const unavailable =
                    !ticket.sales_open || !ticket.is_available || available <= 0
                  const closedReason = available <= 0 ? 'SOLD OUT'
                    : ticket.sales_start_date && Date.now() < new Date(ticket.sales_start_date).getTime() ? 'SALES NOT STARTED'
                      : ticket.sales_end_date && Date.now() > new Date(ticket.sales_end_date).getTime() ? 'SALES ENDED'
                        : unavailable ? 'SALES CLOSED' : 'AVAILABLE'

                  const inCart = cart.find(
                    (item) =>
                      item.ticket.edition_ticket_type_id ===
                      ticket.edition_ticket_type_id
                  )

                  return (

                    <article
                      key={ticket.edition_ticket_type_id}
                      className="rounded-2xl border border-purple-200/10 bg-[#261d36] p-6 transition hover:border-purple-400/40"
                    >

                      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">

                        <div className="flex-1">

                          <div className="flex flex-wrap items-center gap-3">

                            <h3 className="text-2xl font-black">
                              {ticket.type_name}
                            </h3>

                            <span
                              className={`rounded-full px-3 py-1 text-[10px] font-black tracking-wider ${
                                unavailable
                                  ? 'bg-red-500/15 text-red-300'
                                  : 'bg-green-500/15 text-green-300'
                              }`}
                            >
                              {closedReason}
                            </span>

                          </div>

                          <p className="mt-3 text-sm leading-relaxed text-purple-100/50">
                            {ticket.description ||
                              'No description provided.'}
                          </p>

                          <p className="mt-4 text-xs text-purple-200/50">
                            {available} tickets available
                          </p>

                        </div>

                        <div className="flex min-w-[150px] flex-col items-start gap-4 sm:items-end">

                          <p className="text-2xl font-black text-purple-300">
                            {money(Number(ticket.price))}
                          </p>

                          <button
                            onClick={() => addToCart(ticket)}
                            disabled={unavailable}
                            className="purple-button disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Plus size={17} />
                            Add to Cart
                          </button>

                          {unavailable && <span className="text-xs text-red-200/70">
                            {closedReason === 'SOLD OUT' ? 'Sold out'
                              : closedReason === 'SALES NOT STARTED' ? 'Sales have not started yet'
                                : closedReason === 'SALES ENDED' ? 'Sales have ended'
                                  : 'Sales are closed'}
                          </span>}

                          {inCart && (
                            <span className="text-xs text-purple-200/60">
                              {inCart.quantity} in cart
                            </span>
                          )}

                        </div>

                      </div>

                    </article>

                  )
                })}

              </div>

            )}

          </section>

          {/* CART */}

          <aside className="min-w-0 rounded-2xl border border-purple-300/15 bg-[#261d36] p-5 lg:sticky lg:top-6 lg:p-6">

            <div className="flex items-center justify-between">

              <h2 className="text-2xl font-black">
                Your Cart
              </h2>

              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-purple-500/20 text-purple-300">
                <ShoppingCart size={20} />
              </div>

            </div>

            <p className="mt-2 text-sm text-purple-100/50">
              {cartQuantity} ticket(s) selected
            </p>

            <div className="my-6 border-t border-purple-200/10" />

            {cart.length === 0 ? (

              <div className="py-10 text-center">

                <ShoppingCart
                  className="mx-auto text-purple-300/40"
                  size={38}
                />

                <p className="mt-4 text-sm text-purple-100/50">
                  Your cart is empty.
                </p>

                <p className="mt-2 text-xs text-purple-100/30">
                  Add tickets to get started.
                </p>

              </div>

            ) : (

              <div className="space-y-6">

                {cart.map((item) => (

                  <div
                    key={item.ticket.edition_ticket_type_id}
                    className="border-b border-purple-200/10 pb-5"
                  >

                    <div className="flex items-start justify-between gap-3">

                      <div>

                        <h3 className="font-bold">
                          {item.ticket.type_name}
                        </h3>

                        <p className="mt-1 text-sm text-purple-200/50">
                          {money(Number(item.ticket.price))}
                        </p>

                      </div>

                      <button
                        onClick={() =>
                          removeFromCart(
                            item.ticket.edition_ticket_type_id
                          )
                        }
                        className="text-red-300 hover:text-red-200"
                        aria-label="Remove ticket"
                      >
                        <Trash2 size={17} />
                      </button>

                    </div>

                    <div className="mt-4 flex items-center justify-between">

                      <div className="flex items-center gap-3">

                        <button
                          onClick={() =>
                            changeQuantity(
                              item.ticket.edition_ticket_type_id,
                              -1
                            )
                          }
                          className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-500/20 hover:bg-purple-500/40"
                          aria-label="Decrease quantity"
                        >
                          <Minus size={15} />
                        </button>

                        <span className="font-bold">
                          {item.quantity}
                        </span>

                        <button
                          onClick={() =>
                            changeQuantity(
                              item.ticket.edition_ticket_type_id,
                              1
                            )
                          }
                          disabled={
                            item.quantity >=
                            Number(item.ticket.available_quantity)
                          }
                          className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-500/20 hover:bg-purple-500/40 disabled:opacity-30"
                          aria-label="Increase quantity"
                        >
                          <Plus size={15} />
                        </button>

                      </div>

                      <span className="font-bold text-purple-200">
                        {money(
                          Number(item.ticket.price) *
                            item.quantity
                        )}
                      </span>

                    </div>

                  </div>

                ))}

              </div>

            )}

            {/* PAYMENT */}

            {cart.length > 0 && (

              <div className="mt-6">

                <label htmlFor="payment_method" className="mb-3 block text-sm font-bold">
                  Payment Method
                </label>

                <div className="relative">

                  <CreditCard
                    size={18}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-purple-300"
                  />

                  <select
                    id="payment_method"
                    value={paymentMethod}
                    onChange={(event) =>
                      setPaymentMethod(event.target.value)
                    }
                    className="w-full appearance-none rounded-xl border border-purple-200/15 bg-[#151121] py-3 pl-11 pr-4 text-sm text-white outline-none focus:border-purple-400"
                  >
                    <option value="CREDIT_CARD">
                      Credit Card
                    </option>

                    <option value="DEBIT_CARD">
                      Debit Card
                    </option>

                  </select>

                </div>

                <div className="my-6 border-t border-purple-200/10" />

                <div className="flex items-center justify-between">

                  <span className="text-sm text-purple-100/60">
                    Total
                  </span>

                  <span className="text-2xl font-black text-purple-300">
                    {money(cartTotal)}
                  </span>

                </div>

                <button
                  onClick={purchaseTickets}
                  disabled={processing || cart.length === 0}
                  className="purple-button mt-6 w-full justify-center py-4 disabled:cursor-not-allowed disabled:opacity-50"
                >

                  {processing ? (
                    <>
                      <Loader2
                        size={19}
                        className="animate-spin"
                      />
                      Processing...
                    </>
                  ) : (
                    <>
                      <Ticket size={19} />
                      Complete Purchase
                    </>
                  )}

                </button>

                <p className="mt-4 text-center text-[11px] leading-relaxed text-purple-100/40">
                  Checkout uses the festival's demo payment service.
                </p>

              </div>

            )}

          </aside>

        </div>

      </main>

      {/* FOOTER */}

      <footer className="border-t border-purple-200/10 bg-[#120e1b] px-6 py-10 text-center text-sm text-purple-200/40">
        © {new Date().getFullYear()} Frequency.
      </footer>

    </div>
  )
}
