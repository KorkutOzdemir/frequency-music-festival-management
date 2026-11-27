import { useState } from 'react'
import {
  Ticket,
  CheckCircle,
  XCircle,
  ScanLine,
  LogOut,
} from 'lucide-react'
import { API_URL } from './api'

type CheckInResult = {
  message?: string
}

function TicketCheckIn() {
  const [ticketCode, setTicketCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<CheckInResult | null>(null)
  const [error, setError] = useState('')

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!ticketCode.trim()) {
      setError('Please enter a ticket code.')
      return
    }

    setLoading(true)
    setResult(null)
    setError('')

    try {
      const token = localStorage.getItem('access_token')

      if (!token) {
        window.location.href = '/login'
        return
      }

      const response = await fetch(
        `${API_URL}/tickets/check-in/${encodeURIComponent(ticketCode.trim())}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      )

      const data = (await response.json()) as CheckInResult & {
        detail?: unknown
      }

      if (!response.ok) {
        throw new Error(
          (typeof data.detail === 'string' && data.detail) ||
          data.message ||
          'Ticket check-in failed.'
        )
      }

      setResult(data)
      setTicketCode('')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setLoading(false)
    }
  }

  const logout = () => {
    localStorage.removeItem('access_token')
    localStorage.removeItem('user_id')
    localStorage.removeItem('role_id')
    window.location.href = '/login'
  }

  return (
    <div className="min-h-screen bg-[#151121] px-6 py-10 text-white">

      <header className="mx-auto flex max-w-5xl items-center justify-between">
        <a href="/" className="text-2xl font-black tracking-tight">
          FREQUENCY<span className="text-purple-400">.</span>
        </a>

        <button
          onClick={logout}
          className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm hover:bg-white/10"
        >
          <LogOut size={17} />
          Log Out
        </button>
      </header>

      <main className="mx-auto mt-16 max-w-xl md:mt-24">

        <div className="mb-10 text-center">
          <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-2xl bg-purple-500/20">
            <ScanLine size={38} className="text-purple-300" />
          </div>

          <p className="mb-3 text-sm font-bold tracking-[0.3em] text-purple-300">
            EVENT STAFF
          </p>

          <h1 className="text-4xl font-black">
            TICKET CHECK-IN
          </h1>

          <p className="mt-4 text-purple-100/60">
              Enter the attendee's ticket code to check them in.
          </p>
        </div>

        <div className="rounded-3xl border border-purple-300/15 bg-[#261d36] p-8">

          <form onSubmit={handleCheckIn}>

            <label className="mb-3 block text-sm font-bold text-purple-100">
              Ticket Code
            </label>

            <div className="relative">
              <Ticket
                size={20}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-purple-300"
              />

              <input
                type="text"
                value={ticketCode}
                onChange={(e) => setTicketCode(e.target.value)}
                autoFocus
                autoComplete="off"
                aria-label="Ticket code"
                placeholder="Enter ticket code"
                className="w-full rounded-xl border border-purple-300/20 bg-[#151121] py-4 pl-12 pr-4 text-white outline-none transition focus:border-purple-400"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-500 to-violet-700 py-4 font-bold transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ScanLine size={19} />
              {loading ? 'Checking...' : 'Verify & Check In'}
            </button>

          </form>

          {error && (
            <div role="alert" className="mt-6 flex items-start gap-3 rounded-xl border border-red-400/20 bg-red-500/10 p-4 text-red-300">
              <XCircle size={22} className="shrink-0" />
              <p>{error}</p>
            </div>
          )}

          {result && (
            <div role="status" className="mt-6 rounded-xl border border-green-400/20 bg-green-500/10 p-5">

              <div className="mb-3 flex items-center gap-3 text-green-300">
                <CheckCircle size={25} />
                <h3 className="font-bold">Ticket checked in</h3>
              </div>

              <p className="text-sm text-green-100/80">
                {result.message || 'Ticket checked in successfully.'}
              </p>

            </div>
          )}

        </div>

        <p className="mt-8 text-center text-xs text-purple-200/40">
          FREQUENCY FESTIVAL MANAGEMENT SYSTEM
        </p>

      </main>
    </div>
  )
}

export default TicketCheckIn
