import { useState, type FormEvent } from 'react'
import { API_URL as API } from './api'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const response = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Login failed.')
      }

      localStorage.setItem('access_token', data.access_token)
      localStorage.setItem('user_id', String(data.user_id))
      localStorage.setItem('role_id', String(data.role_id))

      window.location.href =
        data.role_id === 1 ? '/admin' : data.role_id === 3 ? '/check-in' : '/'
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#151121] px-4 py-10 text-white sm:px-6">
      <div className="w-full max-w-md rounded-3xl border border-purple-300/15 bg-[#261d36] p-6 shadow-2xl shadow-purple-950/40 sm:p-8">
        <a href="/" className="block text-center text-3xl font-black tracking-wider">
          FREQUENCY<span className="text-purple-400">.</span>
        </a>

        <h1 className="mt-10 text-center text-3xl font-black">Welcome Back</h1>
        <p className="mt-3 text-center text-sm text-purple-200/60">
          Sign in to manage your tickets and orders.
        </p>

        {error && (
          <div role="alert" className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div>
            <label htmlFor="login_email" className="mb-2 block text-sm text-purple-100">Email <span className="text-purple-300">(required)</span></label>
            <input
              type="email"
              id="login_email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="your@email.com"
              className="w-full rounded-xl border border-purple-300/15 bg-[#151121] px-4 py-3 outline-none focus:border-purple-400"
            />
          </div>

          <div>
            <label htmlFor="login_password" className="mb-2 block text-sm text-purple-100">Password <span className="text-purple-300">(required)</span></label>
            <input
              type="password"
              id="login_password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full rounded-xl border border-purple-300/15 bg-[#151121] px-4 py-3 outline-none focus:border-purple-400"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-purple-600 py-3 font-bold transition hover:bg-purple-500 disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Log In'}
          </button>
        </form>

        <p className="mt-7 text-center text-sm text-purple-200/60">
          Don't have an account?{' '}
          <a href="/register" className="font-bold text-purple-300 hover:text-white">
            Register
          </a>
        </p>

        <a href="/" className="mt-6 block text-center text-sm text-purple-200/50 hover:text-white">
          ← Back to Home
        </a>
      </div>
    </div>
  )
}
