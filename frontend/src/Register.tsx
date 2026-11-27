import { useState, type FormEvent } from 'react'
import { API_URL as API } from './api'

export default function Register() {
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    password: '',
    phone: '',
    date_of_birth: '',
  })

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const value = ['first_name', 'last_name'].includes(e.target.name)
      ? e.target.value.replace(/[^\p{L}\p{M} '\u2019-]/gu, '')
      : e.target.value
    setForm({ ...form, [e.target.name]: value })
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setSuccess('')
    setLoading(true)

    try {
      const payload = {
        ...form,
        phone: form.phone || null,
        date_of_birth: form.date_of_birth || null,
      }

      const response = await fetch(`${API}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Registration failed.')
      }

      setSuccess('Account created. Taking you to sign in...')

      setTimeout(() => {
        window.location.href = '/login'
      }, 1800)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#151121] px-4 py-10 text-white sm:px-6 sm:py-12">
      <div className="w-full max-w-lg rounded-3xl border border-purple-300/15 bg-[#261d36] p-6 shadow-2xl shadow-purple-950/40 sm:p-8">
        <a href="/" className="block text-center text-3xl font-black tracking-wider">
          FREQUENCY<span className="text-purple-400">.</span>
        </a>

        <h1 className="mt-8 text-center text-3xl font-black">Create Account</h1>
        <p className="mt-3 text-center text-sm text-purple-200/60">
          Create an account to keep your tickets and orders together.
        </p>

        {error && (
          <div role="alert" className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        {success && (
          <div role="status" className="mt-6 rounded-xl border border-green-500/30 bg-green-500/10 p-4 text-sm text-green-300">
            {success}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-8 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="first_name" className="mb-2 block text-sm text-purple-100">First name <span className="text-purple-300">(required)</span></label>
              <input
                name="first_name"
                id="first_name"
                required
                maxLength={100}
                value={form.first_name}
                onChange={handleChange}
                className="w-full rounded-xl border border-purple-300/15 bg-[#151121] px-4 py-3 outline-none focus:border-purple-400"
              />
            </div>

            <div>
              <label htmlFor="last_name" className="mb-2 block text-sm text-purple-100">Last name <span className="text-purple-300">(required)</span></label>
              <input
                name="last_name"
                id="last_name"
                required
                maxLength={100}
                value={form.last_name}
                onChange={handleChange}
                className="w-full rounded-xl border border-purple-300/15 bg-[#151121] px-4 py-3 outline-none focus:border-purple-400"
              />
            </div>
          </div>

          <div>
            <label htmlFor="register_email" className="mb-2 block text-sm text-purple-100">Email <span className="text-purple-300">(required)</span></label>
            <input
              name="email"
              id="register_email"
              type="email"
              required
              value={form.email}
              onChange={handleChange}
              className="w-full rounded-xl border border-purple-300/15 bg-[#151121] px-4 py-3 outline-none focus:border-purple-400"
            />
          </div>

          <div>
            <label htmlFor="register_password" className="mb-2 block text-sm text-purple-100">Password <span className="text-purple-300">(required)</span></label>
            <input
              name="password"
              id="register_password"
              type="password"
              required
              minLength={8}
              value={form.password}
              onChange={handleChange}
              placeholder="At least 8 characters"
              className="w-full rounded-xl border border-purple-300/15 bg-[#151121] px-4 py-3 outline-none focus:border-purple-400"
            />
          </div>

          <div>
            <label htmlFor="phone" className="mb-2 block text-sm text-purple-100">Phone <span className="text-purple-200/50">(optional)</span></label>
            <input
              name="phone"
              id="phone"
              type="tel"
              value={form.phone}
              onChange={handleChange}
              className="w-full rounded-xl border border-purple-300/15 bg-[#151121] px-4 py-3 outline-none focus:border-purple-400"
            />
          </div>

          <div>
            <label htmlFor="date_of_birth" className="mb-2 block text-sm text-purple-100">Date of birth <span className="text-purple-200/50">(optional)</span></label>
            <input
              name="date_of_birth"
              id="date_of_birth"
              type="date"
              value={form.date_of_birth}
              onChange={handleChange}
              className="w-full rounded-xl border border-purple-300/15 bg-[#151121] px-4 py-3 outline-none focus:border-purple-400"
            />
          </div>

          <button
            type="submit"
            disabled={loading || Boolean(success)}
            className="w-full rounded-xl bg-purple-600 py-3 font-bold transition hover:bg-purple-500 disabled:opacity-50"
          >
            {loading ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <p className="mt-7 text-center text-sm text-purple-200/60">
          Already have an account?{' '}
          <a href="/login" className="font-bold text-purple-300 hover:text-white">
            Log In
          </a>
        </p>

        <a href="/" className="mt-5 block text-center text-sm text-purple-200/50 hover:text-white">
          ← Back to Home
        </a>
      </div>
    </div>
  )
}
