import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import ArtistManagement from './ArtistManagement'
import StaffManagement from './StaffManagement'
import { clearAuthentication } from './authStorage'
import { API_URL as API } from './api'

type Festival = {
  festival_id: number
  festival_name: string
  description: string | null
  website: string | null
  organizer_name: string
  created_at?: string
}

type Order = {
  [key: string]: unknown
  order_id?: number
  OrderID?: number
  order_date?: string
  OrderDate?: string
  total_amount?: number
  TotalAmount?: number
  total?: number
  amount?: number
  order_status?: string
  OrderStatus?: string
  status?: string
  customer_name?: string
  CustomerName?: string
  email?: string
}

type Staff = {
  [key: string]: unknown
  staff_id?: number
  StaffID?: number
  full_name?: string
  FullName?: string
  staff_name?: string
  StaffName?: string
  first_name?: string
  FirstName?: string
  last_name?: string
  LastName?: string
  name?: string
  job_title?: string
  JobTitle?: string
  employment_status?: string
  EmploymentStatus?: string
}

type FestivalForm = {
  festival_name: string
  description: string
  website: string
  organizer_name: string
}

const emptyForm: FestivalForm = {
  festival_name: '',
  description: '',
  website: '',
  organizer_name: '',
}

function getToken() {
  return (
    localStorage.getItem('access_token') ||
    sessionStorage.getItem('access_token')
  )
}

async function apiRequest(path: string, method = 'GET', body?: object) {
  const token = getToken()

  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(
      typeof data?.detail === 'string'
        ? data.detail
        : `Request failed (${response.status})`
    )
  }

  return data
}

function getArray<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data

  if (!data || typeof data !== 'object') return []

  const record = data as Record<string, unknown>
  for (const key of ['items', 'data', 'orders', 'staff']) {
    if (Array.isArray(record[key])) return record[key]
  }

  return []
}

export default function AdminDashboard() {
  const [festivals, setFestivals] = useState<Festival[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [staff, setStaff] = useState<Staff[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [form, setForm] = useState<FestivalForm>(emptyForm)
  const [showArtistManagement, setShowArtistManagement] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const firstFieldRef = useRef<HTMLInputElement>(null)
  const initialFormRef = useRef<FestivalForm>({ ...emptyForm })

  useEffect(() => {
    if (!showForm) return
    window.requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      firstFieldRef.current?.focus({ preventScroll: true })
    })
  }, [showForm, editingId])

  const fetchDashboard = useCallback(() => {
    return Promise.allSettled([
      apiRequest('/festivals/'),
      apiRequest('/orders/'),
      apiRequest('/staff/'),
    ])
  }, [])

  const applyDashboardResults = useCallback((
    results: Awaited<ReturnType<typeof fetchDashboard>>
  ) => {
    if (results[0].status === 'fulfilled') {
      setFestivals(getArray<Festival>(results[0].value))
    } else {
      setError('Festival information could not be loaded.')
    }

    if (results[1].status === 'fulfilled') {
      setOrders(getArray<Order>(results[1].value))
    }

    if (results[2].status === 'fulfilled') {
      setStaff(getArray<Staff>(results[2].value))
    }

  }, [])

  async function loadDashboard() {
    setLoading(true)
    setError('')
    const results = await fetchDashboard()
    applyDashboardResults(results)
    setLoading(false)
  }

  useEffect(() => {
    let active = true

    void fetchDashboard().then((results) => {
      if (!active) return
      applyDashboardResults(results)
      setLoading(false)
    })

    return () => {
      active = false
    }
  }, [applyDashboardResults, fetchDashboard])

  function openAddForm() {
    setEditingId(null)
    setForm({ ...emptyForm })
    initialFormRef.current = { ...emptyForm }
    setShowForm(true)
    setError('')
    setSuccess('')
  }

  function openEditForm(festival: Festival) {
    setEditingId(festival.festival_id)
    const values = {
      festival_name: festival.festival_name ?? '',
      description: festival.description ?? '',
      website: festival.website ?? '',
      organizer_name: festival.organizer_name ?? '',
    }
    setForm(values)
    initialFormRef.current = { ...values }
    setShowForm(true)
    setError('')
    setSuccess('')
  }

  function closeForm() {
    if (JSON.stringify(form) !== JSON.stringify(initialFormRef.current) &&
      !window.confirm('Discard your unsaved festival changes?')) return
    setShowForm(false)
    setEditingId(null)
    setForm({ ...emptyForm })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const payload = {
        festival_name: form.festival_name.trim(),
        description: form.description.trim() || null,
        website: form.website.trim() || null,
        organizer_name: form.organizer_name.trim(),
      }

      if (editingId !== null) {
        await apiRequest(`/festivals/${editingId}`, 'PUT', payload)
        setSuccess('Festival successfully updated.')
      } else {
        await apiRequest('/festivals/', 'POST', payload)
        setSuccess('Festival successfully created.')
      }

      setShowForm(false)
      setEditingId(null)
      setForm({ ...emptyForm })
      initialFormRef.current = { ...emptyForm }
      await loadDashboard()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Festival could not be saved.'
      )
    } finally {
      setSaving(false)
    }
  }

  if (showArtistManagement) {
    return (
      <div>
        <div className="border-b border-white/10 bg-[#1a1927] px-6 py-4">
          <button
            onClick={() => setShowArtistManagement(false)}
            className="rounded-lg border border-white/20 px-5 py-2 text-sm font-semibold hover:bg-white/10"
          >
            ← Back to Admin Dashboard
          </button>
        </div>

        <ArtistManagement />
      </div>
    )
  }

  const totalRevenue = orders.reduce((total, order) => {
    const amount = Number(
      order.total_amount ??
      order.TotalAmount ??
      order.total ??
      order.amount ??
      0
    )
    return total + (Number.isFinite(amount) ? amount : 0)
  }, 0)

  const statistics = [
    { title: 'Festivals', value: festivals.length },
    { title: 'Orders', value: orders.length },
    { title: 'Staff members', value: staff.length },
    {
      title: 'Total Order Value',
      value: `${totalRevenue.toLocaleString('tr-TR')} ₺`,
    },
  ]

  return (
    <div className="min-h-screen bg-[#13121b] text-white">
      <header className="border-b border-white/10 bg-[#1a1927]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-5">
          <a href="/" className="text-2xl font-bold tracking-wider">
            FREQUENCY<span className="text-purple-400">.</span>
          </a>

          <div className="flex flex-wrap items-center gap-3 sm:gap-5">
            <a href="/" className="min-h-10 inline-flex items-center rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-purple-100 hover:bg-white/5">
              Back Home
            </a>
            <span className="hidden text-sm text-gray-400 sm:inline">Administrator</span>
            <button
              onClick={() => {
                clearAuthentication()
                window.location.href = '/'
              }}
              className="rounded-lg border border-white/20 px-4 py-2 text-sm hover:bg-white/10"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-10">
        <div className="mb-10">
          <p className="mb-2 text-sm uppercase tracking-[0.3em] text-purple-400">
            Frequency admin
          </p>
          <h1 className="text-4xl font-bold">Dashboard</h1>
          <p className="mt-3 text-gray-400">
            Festivals, artists, orders and staff.
          </p>
        </div>

        {error && (
          <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-300">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-6 rounded-xl border border-green-500/30 bg-green-500/10 p-4 text-green-300">
            {success}
          </div>
        )}

        {loading ? (
          <div className="py-20 text-center text-gray-400">
            Loading dashboard...
          </div>
        ) : (
          <>
            <div className="mb-12 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
              {statistics.map((item) => (
                <div
                  key={item.title}
                  className="rounded-2xl border border-white/10 bg-[#211f2d] p-6"
                >
                  <div className="mb-5 flex items-center justify-between">
                    <span className="text-sm text-gray-400">{item.title}</span>
                  </div>
                  <h2 className="text-3xl font-bold">{item.value}</h2>
                </div>
              ))}
            </div>

            <section className="mb-12">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold">Festival Management</h2>
                  <p className="mt-1 text-sm text-gray-400">
                    Create and update festival information.
                  </p>
                </div>

                <button
                  onClick={openAddForm}
                  className="rounded-xl bg-purple-600 px-5 py-3 font-semibold hover:bg-purple-500"
                >
                  Add festival
                </button>
                <button
                  type="button"
                  onClick={() => setShowArtistManagement(true)}
                  className="rounded-xl border border-white/20 px-5 py-3 font-semibold hover:bg-white/10"
                >
                  Manage artists
                </button>
              </div>

              {showForm && (
                <form
                  ref={formRef}
                  onSubmit={handleSubmit}
                  className="mb-8 rounded-2xl border border-purple-500/30 bg-[#211f2d] p-6"
                >
                  <h3 className="mb-6 text-xl font-bold">
                    {editingId !== null ? 'Edit Festival' : 'Create New Festival'}
                  </h3>

                  <div className="grid gap-5 md:grid-cols-2">
                    <label className="text-sm text-gray-300">
                      Festival Name <span className="text-purple-300">(required)</span>
                      <input
                        ref={firstFieldRef}
                        required
                        minLength={2}
                        maxLength={150}
                        value={form.festival_name}
                        onChange={(e) =>
                          setForm({ ...form, festival_name: e.target.value })
                        }
                        placeholder="Festival name"
                        className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500"
                      />
                    </label>

                    <label className="text-sm text-gray-300">
                      Organizer Name <span className="text-purple-300">(required)</span>
                      <input
                        required
                        minLength={2}
                        maxLength={150}
                        value={form.organizer_name}
                        onChange={(e) =>
                          setForm({ ...form, organizer_name: e.target.value })
                        }
                        placeholder="Organizer name"
                        className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500"
                      />
                    </label>

                    <label className="text-sm text-gray-300 md:col-span-2">
                      Description <span className="text-purple-200/50">(optional)</span>
                      <textarea
                        rows={3}
                        value={form.description}
                        onChange={(e) =>
                          setForm({ ...form, description: e.target.value })
                        }
                        placeholder="Describe your festival"
                        className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500"
                      />
                    </label>

                    <label className="text-sm text-gray-300 md:col-span-2">
                      Website <span className="text-purple-200/50">(optional)</span>
                      <input
                        type="url"
                        value={form.website}
                        onChange={(e) =>
                          setForm({ ...form, website: e.target.value })
                        }
                        placeholder="https://example.com"
                        className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500"
                      />
                    </label>
                  </div>

                  <div className="mt-6 flex flex-wrap gap-3">
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-lg bg-purple-600 px-6 py-3 font-semibold hover:bg-purple-500 disabled:opacity-50"
                    >
                      {saving
                        ? 'Saving...'
                        : editingId !== null
                          ? 'Update Festival'
                          : 'Create Festival'}
                    </button>

                    <button
                      type="button"
                      onClick={closeForm}
                      className="rounded-lg border border-white/20 px-6 py-3 hover:bg-white/10"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#211f2d]">
                {festivals.length === 0 ? (
                  <p className="p-6 text-gray-400">No festivals found.</p>
                ) : (
                  festivals.map((festival) => (
                    <div
                      key={festival.festival_id}
                      className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 p-6 last:border-0"
                    >
                      <div>
                        <h3 className="font-semibold">{festival.festival_name}</h3>
                        <p className="mt-1 text-sm text-gray-400">
                          {festival.description || 'No description added.'}
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          Organizer: {festival.organizer_name}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-3">
                        <a
                          href={`/admin/festivals/${festival.festival_id}`}
                          className="rounded-lg bg-purple-600 px-4 py-2 text-sm font-semibold hover:bg-purple-500"
                        >
                          Manage
                        </a>
                        <a
                          href={`/festivals/${festival.festival_id}`}
                          className="rounded-lg border border-white/20 px-4 py-2 text-sm hover:bg-white/10"
                        >
                          View
                        </a>
                        <button
                          onClick={() => openEditForm(festival)}
                          className="rounded-lg border border-purple-400/40 px-4 py-2 text-sm text-purple-300 hover:bg-purple-500/10"
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="mb-12">
              <h2 className="mb-5 text-2xl font-bold">Recent Orders</h2>

              <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#211f2d]">
                {orders.length === 0 ? (
                  <p className="p-6 text-gray-400">No orders found.</p>
                ) : (
                  <table className="w-full min-w-[680px] text-left text-sm">
                    <thead className="border-b border-white/10 text-gray-400">
                      <tr>
                        <th className="p-5">Order ID</th>
                        <th className="p-5">Customer</th>
                        <th className="p-5">Date</th>
                        <th className="p-5">Status</th>
                        <th className="p-5">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.slice(0, 10).map((order, index) => (
                        <tr
                          key={order.order_id ?? order.OrderID ?? index}
                          className="border-b border-white/5 last:border-0"
                        >
                          <td className="p-5">
                            #{order.order_id ?? order.OrderID ?? '-'}
                          </td>
                          <td className="p-5">
                            {order.customer_name ??
                              order.CustomerName ??
                              order.email ??
                              '-'}
                          </td>
                          <td className="p-5">
                            {order.order_date
                              ? new Date(order.order_date).toLocaleDateString()
                              : order.OrderDate
                                ? new Date(order.OrderDate).toLocaleDateString()
                                : '-'}
                          </td>
                          <td className="p-5">
                            {order.order_status ??
                              order.OrderStatus ??
                              order.status ??
                              '-'}
                          </td>
                          <td className="p-5">
                            {Number(
                              order.total_amount ??
                              order.TotalAmount ??
                              order.total ??
                              order.amount ??
                              0
                            ).toLocaleString('tr-TR')} ₺
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>

            <StaffManagement />
          </>
        )}
      </main>
    </div>
  )
}
