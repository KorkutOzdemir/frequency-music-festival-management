export function getStoredToken() {
  return localStorage.getItem('access_token') || sessionStorage.getItem('access_token')
}

export function getStoredRole() {
  return localStorage.getItem('role_id') || sessionStorage.getItem('role_id')
}

export function clearAuthentication() {
  for (const storage of [localStorage, sessionStorage]) {
    storage.removeItem('access_token')
    storage.removeItem('user_id')
    storage.removeItem('role_id')
  }
}
