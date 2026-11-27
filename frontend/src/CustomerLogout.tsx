import { LogOut } from 'lucide-react'
import { clearAuthentication, getStoredRole, getStoredToken } from './authStorage'

export default function CustomerLogout({ className = '' }: { className?: string }) {
  const role = getStoredRole()
  if ((role !== '2' && role !== '1') || !getStoredToken()) return null

  return (
    <button
      type="button"
      onClick={() => {
        clearAuthentication()
        window.location.href = '/'
      }}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-purple-200/25 px-4 py-2 text-sm font-semibold text-purple-100 transition hover:border-purple-300/60 hover:bg-purple-300/10 hover:text-white ${className}`}
    >
      <LogOut size={16} aria-hidden="true" />
      Logout
    </button>
  )
}
