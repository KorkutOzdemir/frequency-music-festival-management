import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react'
import CustomerLogout from './CustomerLogout'
import { API_URL as API } from './api'

type View = 'orders' | 'refunds'
type Row = Record<string, unknown>
type Order = Row & { order_id: number; status: string; total_amount: number }
type Payment = Row & {
  payment_id: number
  order_id: number
  amount: number
  payment_status: string
  refundable_amount: number
  refund_eligible: boolean
  has_used_tickets: boolean
}
type Refund = Row & { refund_id: number; order_id: number; amount: number; status: string }
type Ticket = Row & { status: string }
type RefundableTicket = Row & {
  ticket_id: number
  ticket_code: string
  ticket_type: string
  refundable: boolean
  refund_value: number
  reason_if_not: string | null
}
type OrderDetail = Row & { items?: Row[] }

function token() {
  return localStorage.getItem('access_token') || sessionStorage.getItem('access_token')
}

function field<T>(item: Row, ...names: string[]): T | undefined {
  const key = Object.keys(item).find((candidate) =>
    names.some((name) => candidate.toLowerCase().replace(/_/g, '') === name.toLowerCase().replace(/_/g, '')),
  )
  return key ? item[key] as T : undefined
}

function toOrder(row: Row): Order {
  return {
    ...row,
    order_id: Number(field(row, 'order_id')),
    status: String(field(row, 'order_status', 'status') ?? 'UNKNOWN'),
    total_amount: Number(field(row, 'total_amount') ?? 0),
  }
}

function toPayment(row: Row): Payment {
  return {
    ...row,
    payment_id: Number(field(row, 'payment_id')),
    order_id: Number(field(row, 'order_id')),
    amount: Number(field(row, 'amount') ?? 0),
    payment_status: String(field(row, 'payment_status') ?? 'UNKNOWN'),
    refundable_amount: Number(field(row, 'refundable_amount') ?? 0),
    refund_eligible: Boolean(field(row, 'refund_eligible')),
    has_used_tickets: Boolean(field(row, 'has_used_tickets')),
  }
}

async function request(path: string, method = 'GET', body?: object): Promise<unknown> {
  const accessToken = token()
  if (!accessToken) throw new Error('Please log in to continue.')
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = data && typeof data === 'object' ? (data as Row).detail : undefined
    throw new Error(typeof detail === 'string' ? detail : `Request failed (${response.status}).`)
  }
  return data
}

function list<T extends Row>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : []
}

function money(value: number) {
  return `${value.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`
}

export default function CustomerAccount({ view }: { view: View }) {
  const [orders, setOrders] = useState<Order[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [refunds, setRefunds] = useState<Refund[]>([])
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [details, setDetails] = useState<Record<number, OrderDetail>>({})
  const [expanded, setExpanded] = useState<number | null>(null)
  const [refundableTickets, setRefundableTickets] = useState<Record<number, RefundableTicket[]>>({})
  const [reasons, setReasons] = useState<Record<number, string>>({})
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadingDetails, setLoadingDetails] = useState<number | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const loadData = useCallback(async () => {
    setError('')
    const results = await Promise.allSettled([
      request('/orders/'),
      request('/payments/'),
      request('/payments/refunds'),
      request('/tickets/my'),
    ])
    if (results[0].status === 'rejected') throw results[0].reason
    setOrders(list<Row>(results[0].value).map(toOrder))
    const paymentList = results[1].status === 'fulfilled' ? list<Row>(results[1].value).map(toPayment) : []
    setPayments(paymentList)
    setRefunds(results[2].status === 'fulfilled' ? list<Row>(results[2].value) as Refund[] : [])
    setTickets(results[3].status === 'fulfilled' ? list<Row>(results[3].value) as Ticket[] : [])
    const ticketResults = await Promise.allSettled(paymentList
      .filter((payment) => payment.refund_eligible)
      .map(async (payment) => [payment.order_id, list<Row>(await request(`/payments/orders/${payment.order_id}/refundable-tickets`)) as RefundableTicket[]] as const))
    const ticketMap: Record<number, RefundableTicket[]> = {}
    ticketResults.forEach((result) => {
      if (result.status === 'fulfilled') ticketMap[result.value[0]] = result.value[1]
    })
    setRefundableTickets(ticketMap)
    const secondaryErrors = results.slice(1).filter((result) => result.status === 'rejected')
    if (secondaryErrors.length || ticketResults.some((result) => result.status === 'rejected')) {
      setError('Some payment, refund, or ticket information could not be refreshed.')
    }
  }, [])

  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      void loadData()
        .catch((reason: unknown) => {
          if (active) setError(reason instanceof Error ? reason.message : 'Account information could not be loaded.')
        })
        .finally(() => { if (active) setLoading(false) })
    }, 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [loadData])

  async function toggleDetails(orderId: number) {
    setError('')
    if (expanded === orderId) {
      setExpanded(null)
      return
    }
    setExpanded(orderId)
    if (details[orderId]) return
    setLoadingDetails(orderId)
    try {
      const detail = await request(`/orders/${orderId}`) as OrderDetail
      setDetails((existing) => ({ ...existing, [orderId]: detail }))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Order details could not be loaded.')
    } finally {
      setLoadingDetails(null)
    }
  }

  async function refreshData() {
    setRefreshing(true)
    try {
      await loadData()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Account information could not be refreshed.')
    } finally {
      setRefreshing(false)
    }
  }

  async function cancelOrder(order: Order) {
    if (!window.confirm(`Cancel pending order #${order.order_id}?`)) return
    setBusy(order.order_id)
    setError('')
    setSuccess('')
    try {
      const result = await request(`/orders/${order.order_id}`, 'DELETE') as Row
      setSuccess(typeof result.message === 'string' ? result.message : `Order #${order.order_id} was cancelled.`)
      await loadData()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Order could not be cancelled.')
    } finally {
      setBusy(null)
    }
  }

  async function submitRefund(event: FormEvent<HTMLFormElement>, payment: Payment) {
    event.preventDefault()
    const orderTickets = refundableTickets[payment.order_id] ?? []
    const selectedTickets = orderTickets.filter((ticket) => ticket.refundable)
    if (selectedTickets.length === 0) {
      setError('There are no refundable tickets in this order.')
      return
    }
    const total = selectedTickets.reduce((sum, ticket) => sum + ticket.refund_value, 0)
    const reason = (reasons[payment.payment_id] ?? '').trim()
    if (reason.length < 3 || reason.length > 250) {
      setError('Refund reason must be between 3 and 250 characters.')
      return
    }
    if (!window.confirm(`Refund all ${selectedTickets.length} refundable ticket${selectedTickets.length === 1 ? '' : 's'} for ${money(total)} on order #${payment.order_id}? This action cannot be undone.`)) return
    setBusy(payment.payment_id)
    setError('')
    setSuccess('')
    try {
      const result = await request('/payments/refunds', 'POST', {
        order_id: payment.order_id,
        ticket_ids: selectedTickets.map((ticket) => ticket.ticket_id),
        refund_reason: reason,
      }) as Row
      setSuccess(typeof result.message === 'string' ? result.message : 'Refund processed successfully.')
      await loadData()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Refund could not be processed.')
    } finally {
      setBusy(null)
    }
  }

  const activeTickets = tickets.filter((ticket) => String(field(ticket, 'status', 'ticket_status')).toUpperCase() === 'VALID').length

  return (
    <div className="min-h-screen bg-[#151121] text-white">
      <header className="border-b border-purple-300/10 bg-[#20172f]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-5">
          <a href="/" className="text-xl font-black tracking-wider sm:text-2xl">FREQUENCY<span className="text-purple-400">.</span></a>
          <div className="flex flex-wrap items-center justify-end gap-3">
            <a href="/" className="inline-flex min-h-10 items-center gap-2 text-sm text-purple-200/70 hover:text-white"><ArrowLeft size={17} /> Back to festivals</a>
            <CustomerLogout />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-10">
        <p className="mb-2 text-sm uppercase tracking-[0.3em] text-purple-400">Your account</p>
        <h1 className="text-4xl font-black">{view === 'orders' ? 'Order History' : 'Refunds'}</h1>
        <nav className="mt-7 flex flex-wrap gap-3">
          <a href="/my-orders" className={`rounded-xl px-5 py-3 font-semibold ${view === 'orders' ? 'bg-purple-600' : 'border border-white/15 hover:bg-white/5'}`}>Orders</a>
          <a href="/refunds" className={`rounded-xl px-5 py-3 font-semibold ${view === 'refunds' ? 'bg-purple-600' : 'border border-white/15 hover:bg-white/5'}`}>Refunds</a>
          <a href="/my-tickets" className="rounded-xl border border-white/15 px-5 py-3 font-semibold hover:bg-white/5">My Tickets</a>
        </nav>

        {error && <div role="alert" className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-200">{error}</div>}
        {success && <div role="status" className="mt-6 rounded-xl border border-green-500/30 bg-green-500/10 p-4 text-green-200">{success}</div>}
        {loading ? <p className="py-16 text-center text-purple-100/60">Loading your account...</p> : view === 'orders' ? (
          <section className="mt-8 space-y-4">
            <div className="flex items-center justify-between text-sm text-purple-100/60">
              <span>{orders.length} orders · {activeTickets} valid tickets</span>
              <button disabled={refreshing} onClick={() => void refreshData()} className="inline-flex min-h-10 items-center gap-2 hover:text-white disabled:cursor-wait disabled:opacity-60"><RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /> {refreshing ? 'Refreshing…' : 'Refresh'}</button>
            </div>
            {orders.length === 0 ? <div className="rounded-2xl border border-white/10 bg-[#261d36] p-8 text-purple-100/60">You do not have any orders yet.</div> : orders.map((order) => {
              const date = field<string>(order, 'order_date')
              const detail = details[order.order_id]
              const items = detail?.items ?? (Array.isArray(order.items) ? order.items as Row[] : [])
              const orderPayments = payments.filter((payment) => payment.order_id === order.order_id)
              return (
                <article key={order.order_id} className="rounded-2xl border border-white/10 bg-[#261d36] p-6">
                  <div className="flex flex-wrap items-start justify-between gap-5">
                    <div>
                      <p className="text-sm text-purple-200/50">Order #{order.order_id} · {date ? new Date(date).toLocaleString() : 'Date unavailable'}</p>
                      <p className="mt-2 text-xl font-bold">{order.status.replaceAll('_', ' ')}</p>
                      <p className="mt-2 text-sm text-purple-100/60">{items.reduce((sum, item) => sum + Number(field(item, 'quantity') ?? 0), 0)} tickets · {money(order.total_amount)}</p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <button disabled={loadingDetails === order.order_id} onClick={() => void toggleDetails(order.order_id)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-sm hover:bg-white/5 disabled:opacity-60">
                        {loadingDetails === order.order_id ? 'Loading…' : 'Details'} {expanded === order.order_id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                      {order.status.toUpperCase() === 'PENDING' && <button disabled={busy === order.order_id} onClick={() => void cancelOrder(order)} className="min-h-10 rounded-lg border border-red-400/40 px-4 py-2 text-sm text-red-200 hover:bg-red-500/10 disabled:opacity-50">{busy === order.order_id ? 'Cancelling…' : 'Cancel order'}</button>}
                    </div>
                  </div>
                  {expanded === order.order_id && <div className="mt-5 border-t border-white/10 pt-5">
                    {loadingDetails === order.order_id ? <p className="text-sm text-purple-100/50">Loading order details…</p> : items.length === 0 ? <p className="text-sm text-purple-100/50">No ticket items found for this order.</p> : <div className="space-y-3">{items.map((item, index) => <div key={Number(field(item, 'order_item_id') ?? index)} className="flex flex-wrap justify-between gap-3 text-sm">
                      <span>{String(field(item, 'festival_name') ?? 'Festival')} {field(item, 'edition_year') ? `· ${String(field(item, 'edition_year'))}` : ''} — {String(field(item, 'ticket_type') ?? 'Ticket')} × {String(field(item, 'quantity') ?? 0)}</span>
                      <span>{money(Number(field(item, 'line_total') ?? 0))}</span>
                    </div>)}</div>}
                    <p className="mt-5 text-sm text-purple-100/60">Subtotal {money(Number(field(detail ?? order, 'subtotal') ?? 0))} · Discount {money(Number(field(detail ?? order, 'discount_amount') ?? 0))}</p>
                    {orderPayments.length > 0 && <div className="mt-3 space-y-1 text-sm text-purple-100/60">{orderPayments.map((payment) => <p key={payment.payment_id}>Payment #{payment.payment_id}: {money(payment.amount)} · {payment.payment_status.replaceAll('_', ' ')}</p>)}</div>}
                    {order.status.toUpperCase() !== 'PENDING' && <a href="/refunds" className="mt-4 inline-block text-sm font-semibold text-purple-300 hover:text-white">View refund options →</a>}
                  </div>}
                </article>
              )
            })}
          </section>
        ) : (
          <section className="mt-8 space-y-8">
            <div className="rounded-2xl border border-white/10 bg-[#261d36] p-6">
              <h2 className="text-xl font-bold">Payments eligible for refund</h2>
              <p className="mt-2 text-sm text-purple-100/60">All refundable tickets are included. The refund amount is fixed to their order value.</p>
              {payments.length === 0 ? <p className="mt-6 text-purple-100/50">No payments found.</p> : <div className="mt-5 space-y-5">{payments.map((payment) => {
                const paymentDate = field<string>(payment, 'payment_date')
                const paymentTickets = refundableTickets[payment.order_id] ?? []
                const eligibleTickets = paymentTickets.filter((ticket) => ticket.refundable)
                const selectedTotal = eligibleTickets.reduce((sum, ticket) => sum + ticket.refund_value, 0)
                return <article key={payment.payment_id} className="rounded-xl border border-white/10 bg-[#151121] p-5">
                  <div className="flex flex-wrap justify-between gap-3">
                    <div><p className="font-semibold">Order #{payment.order_id} · Payment #{payment.payment_id}</p><p className="mt-1 text-sm text-purple-100/50">{paymentDate ? new Date(paymentDate).toLocaleString() : ''} · {payment.payment_status.replaceAll('_', ' ')}</p></div>
                    <div className="text-right text-sm"><p>Paid {money(payment.amount)}</p><p className="mt-1 text-purple-200/60">Refunded {money(Math.max(0, payment.amount - payment.refundable_amount))}</p><p className="mt-1 text-purple-200/60">Remaining refundable {money(payment.refundable_amount)}</p></div>
                  </div>
                  {payment.refund_eligible && payment.refundable_amount > 0 ? <form onSubmit={(event) => void submitRefund(event, payment)} className="mt-5 space-y-4 border-t border-white/10 pt-5">
                    <fieldset className="space-y-3">
                      <legend className="mb-2 text-sm font-semibold text-purple-100/80">Tickets in this order</legend>
                      {paymentTickets.map((ticket) => <div key={ticket.ticket_id} className={`flex items-start gap-3 rounded-lg border border-white/10 p-3 text-sm ${ticket.refundable ? '' : 'opacity-60'}`}>
                        <span className="min-w-0 flex-1"><span className="block font-medium">{ticket.ticket_code} · {ticket.ticket_type}</span>{ticket.reason_if_not && <span className="mt-1 block text-xs text-purple-100/50">{ticket.reason_if_not}</span>}</span>
                        <span className="whitespace-nowrap">{ticket.refundable ? money(ticket.refund_value) : 'Not refundable'}</span>
                      </div>)}
                    </fieldset>
                    <p className="text-sm font-semibold text-purple-100/80">Fixed refund total: {money(selectedTotal)}</p>
                    <label className="text-sm text-purple-100/70">Reason <span className="text-purple-300">(required)</span>
                      <input minLength={3} maxLength={250} required value={reasons[payment.payment_id] ?? ''} onChange={(event) => setReasons((current) => ({ ...current, [payment.payment_id]: event.target.value }))} placeholder="Tell us why you are requesting a refund" className="mt-2 w-full rounded-lg border border-white/10 bg-[#261d36] px-3 py-2 text-white outline-none focus:border-purple-400" />
                    </label>
                    <button disabled={busy === payment.payment_id || eligibleTickets.length === 0} className="rounded-lg bg-purple-600 px-5 py-2.5 font-semibold hover:bg-purple-500 disabled:opacity-50">{busy === payment.payment_id ? 'Processing...' : 'Request full refund'}</button>
                  </form> : <p className="mt-5 border-t border-white/10 pt-4 text-sm text-purple-100/50">This payment is not currently eligible for another refund.</p>}
                </article>
              })}</div>}
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#261d36] p-6">
              <h2 className="text-xl font-bold">Refund history</h2>
              {refunds.length === 0 ? <p className="mt-5 text-sm text-purple-100/50">No refunds have been recorded.</p> : <div className="mt-5 divide-y divide-white/10">{refunds.map((refund) => <div key={refund.refund_id} className="flex flex-wrap justify-between gap-3 py-4 first:pt-0 last:pb-0">
                <div><p className="font-semibold">Order #{refund.order_id} · {refund.status.replaceAll('_', ' ')}</p><p className="mt-1 text-sm text-purple-100/50">{String(field(refund, 'refund_reference') ?? '')} · {String(field(refund, 'reason') ?? '')}</p></div>
                <p className="font-semibold">{money(refund.amount)}</p>
              </div>)}</div>}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
