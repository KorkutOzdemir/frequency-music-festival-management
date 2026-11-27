import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { API_URL as API } from './api'

type Staff = {
  staff_id: number
  user_id: number
  first_name: string
  last_name: string
  email: string
  job_title: string
  hire_date: string
  employment_status: 'ACTIVE' | 'INACTIVE' | 'TERMINATED'
}
type AssignmentOption = {
  edition_id: number
  festival_name: string
  edition_year: number
  festival_day_id: number
  festival_date: string
}
type Assignment = {
  assignment_id: number
  staff_id: number
  edition_id: number
  festival_day_id: number
  assignment_role: string
  start_time: string
  end_time: string
  assignment_status: 'ASSIGNED' | 'COMPLETED' | 'CANCELLED'
  festival_name: string
  edition_year: number
  festival_date: string
}
type StaffForm = {
  email: string
  password: string
  first_name: string
  last_name: string
  job_title: string
  hire_date: string
  employment_status: Staff['employment_status']
}
type AssignmentForm = {
  festival_day_id: string
  assignment_role: string
  start_time: string
  end_time: string
  assignment_status: Assignment['assignment_status']
}

const emptyStaff: StaffForm = {
  email: '', password: '', first_name: '', last_name: '', job_title: '',
  hire_date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), employment_status: 'ACTIVE',
}
const emptyAssignment: AssignmentForm = {
  festival_day_id: '', assignment_role: '', start_time: '', end_time: '', assignment_status: 'ASSIGNED',
}

function getToken() {
  return localStorage.getItem('access_token') || sessionStorage.getItem('access_token')
}

async function api(path: string, method = 'GET', body?: object): Promise<unknown> {
  const accessToken = getToken()
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const result: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = result && typeof result === 'object' ? (result as Record<string, unknown>).detail : undefined
    throw new Error(typeof detail === 'string' ? detail : `Request failed (${response.status}).`)
  }
  return result
}

function localTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(11, 16)
}

function sanitizeName(value: string) {
  return value.replace(/[^\p{L}\p{M} '\u2019-]/gu, '')
}

function timeOnFestivalDay(festivalDate: string, value: string, fallbackTime: string) {
  const time = /^\d{2}:\d{2}$/.test(value) ? value : fallbackTime
  return `${festivalDate.slice(0, 10)}T${time}`
}

export default function StaffManagement() {
  const [staff, setStaff] = useState<Staff[]>([])
  const [options, setOptions] = useState<AssignmentOption[]>([])
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [selected, setSelected] = useState<Staff | null>(null)
  const [staffForm, setStaffForm] = useState<StaffForm>(emptyStaff)
  const [editStaffForm, setEditStaffForm] = useState({ first_name: '', last_name: '', job_title: '', employment_status: 'ACTIVE' as Staff['employment_status'] })
  const [assignmentForm, setAssignmentForm] = useState<AssignmentForm>(emptyAssignment)
  const [editingAssignmentId, setEditingAssignmentId] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingStaffId, setLoadingStaffId] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const profileFormRef = useRef<HTMLFormElement>(null)
  const profileFirstNameRef = useRef<HTMLInputElement>(null)
  const assignmentFormRef = useRef<HTMLFormElement>(null)
  const assignmentDayRef = useRef<HTMLSelectElement>(null)
  const profileSnapshotRef = useRef({ first_name: '', last_name: '', job_title: '', employment_status: 'ACTIVE' as Staff['employment_status'] })
  const assignmentSnapshotRef = useRef<AssignmentForm>({ ...emptyAssignment })

  useEffect(() => {
    if (!profileFirstNameRef.current) return
    window.requestAnimationFrame(() => {
      profileFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      profileFirstNameRef.current?.focus({ preventScroll: true })
    })
  }, [selected?.staff_id])

  useEffect(() => {
    if (editingAssignmentId === null) return
    window.requestAnimationFrame(() => {
      assignmentFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      assignmentDayRef.current?.focus({ preventScroll: true })
    })
  }, [editingAssignmentId])

  const loadStaff = useCallback(async (): Promise<Staff[]> => {
    const [staffResult, optionsResult] = await Promise.all([
      api('/staff/'), api('/staff/assignment-options'),
    ])
    const staffList = Array.isArray(staffResult) ? staffResult as Staff[] : []
    setStaff(staffList)
    setOptions(Array.isArray(optionsResult) ? optionsResult as AssignmentOption[] : [])
    return staffList
  }, [])

  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      void loadStaff().catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Staff information could not be loaded.')
      }).finally(() => { if (active) setLoading(false) })
    }, 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [loadStaff])

  async function selectStaff(member: Staff): Promise<boolean> {
    if (selected?.staff_id === member.staff_id || loadingStaffId !== null) return false
    if (editingAssignmentId !== null &&
      JSON.stringify(assignmentForm) !== JSON.stringify(assignmentSnapshotRef.current) &&
      !window.confirm('Discard unsaved assignment changes?')) return false
    if (selected?.staff_id !== member.staff_id && selected &&
      JSON.stringify(editStaffForm) !== JSON.stringify(profileSnapshotRef.current) &&
      !window.confirm('Discard unsaved staff profile changes?')) return false
    setSelected(member)
    setLoadingStaffId(member.staff_id)
    setError('')
    setSuccess('')
    setAssignments([])
    setEditingAssignmentId(null)
    setAssignmentForm({ ...emptyAssignment })
    const profileValues = {
      first_name: member.first_name,
      last_name: member.last_name,
      job_title: member.job_title,
      employment_status: member.employment_status,
    }
    setEditStaffForm(profileValues)
    profileSnapshotRef.current = { ...profileValues }
    let loaded = false
    try {
      const [detail, assignmentResult] = await Promise.all([
        api(`/staff/${member.staff_id}`), api(`/staff/${member.staff_id}/assignments`),
      ])
      setSelected(detail as Staff)
      const currentProfile = {
        first_name: (detail as Staff).first_name,
        last_name: (detail as Staff).last_name,
        job_title: (detail as Staff).job_title,
        employment_status: (detail as Staff).employment_status,
      }
      setEditStaffForm(currentProfile)
      profileSnapshotRef.current = { ...currentProfile }
      setAssignments(Array.isArray(assignmentResult) ? assignmentResult as Assignment[] : [])
      loaded = true
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Staff details could not be loaded.')
    } finally {
      setLoadingStaffId(null)
    }
    return loaded
  }

  async function createStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true); setError(''); setSuccess('')
    try {
      const created = await api('/staff/accounts', 'POST', {
        ...staffForm,
        email: staffForm.email.trim(),
        first_name: staffForm.first_name.trim(),
        last_name: staffForm.last_name.trim(),
        job_title: staffForm.job_title.trim(),
      })
      setStaffForm({ ...emptyStaff, hire_date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) })
      let refreshedStaff: Staff[]
      try {
        refreshedStaff = await loadStaff()
      } catch (reason) {
        setSuccess('Staff account created, but the staff list could not be refreshed. Reload the page to continue.')
        setError(reason instanceof Error ? reason.message : 'Staff list could not be refreshed.')
        return
      }
      const createdId = created && typeof created === 'object' ? (created as { staff_id?: number }).staff_id : undefined
      const newMember = refreshedStaff.find((member) => member.staff_id === createdId)
      if (newMember) {
        const selectedCreatedMember = await selectStaff(newMember)
        setSuccess(selectedCreatedMember
          ? `Staff account created. Assignments below are for ${newMember.first_name} ${newMember.last_name}.`
          : `Staff account created. Select ${newMember.first_name} ${newMember.last_name} from the list to assign duties.`)
      } else {
        setSuccess('Staff account created. Select the new staff member from the list to assign duties.')
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Staff account could not be created or refreshed.')
    } finally { setSaving(false) }
  }

  async function updateStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    if (editStaffForm.employment_status === 'TERMINATED' &&
      selected.employment_status !== 'TERMINATED' &&
      !window.confirm(`Mark ${selected.first_name} ${selected.last_name} as terminated?`)) return
    setSaving(true); setError(''); setSuccess('')
    try {
      const updateResult = await api(`/staff/${selected.staff_id}`, 'PUT', {
        ...editStaffForm,
        first_name: editStaffForm.first_name.trim(),
        last_name: editStaffForm.last_name.trim(),
        job_title: editStaffForm.job_title.trim(),
      })
      const cancelledCount = updateResult && typeof updateResult === 'object'
        ? Number((updateResult as Record<string, unknown>).cancelled_assignments ?? 0)
        : 0
      setSuccess(cancelledCount > 0
        ? `Staff information updated. ${cancelledCount} future assignment${cancelledCount === 1 ? ' was' : 's were'} cancelled.`
        : 'Staff information updated successfully.')
      await loadStaff()
      const refreshed = (await api(`/staff/${selected.staff_id}`)) as Staff
      setSelected(refreshed)
      setEditStaffForm({ first_name: refreshed.first_name, last_name: refreshed.last_name, job_title: refreshed.job_title, employment_status: refreshed.employment_status })
      profileSnapshotRef.current = { first_name: refreshed.first_name, last_name: refreshed.last_name, job_title: refreshed.job_title, employment_status: refreshed.employment_status }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Staff information could not be updated.')
    } finally { setSaving(false) }
  }

  function editAssignment(assignment: Assignment) {
    if (editingAssignmentId !== null &&
      JSON.stringify(assignmentForm) !== JSON.stringify(assignmentSnapshotRef.current) &&
      !window.confirm('Discard your unsaved assignment changes?')) return
    setError('')
    setSuccess('')
    setOptions((current) => current.some((option) => option.festival_day_id === assignment.festival_day_id)
      ? current
      : [...current, {
        edition_id: assignment.edition_id,
        festival_name: assignment.festival_name,
        edition_year: assignment.edition_year,
        festival_day_id: assignment.festival_day_id,
        festival_date: assignment.festival_date,
      }])
    setEditingAssignmentId(assignment.assignment_id)
    setAssignmentForm({
      festival_day_id: String(assignment.festival_day_id),
      assignment_role: assignment.assignment_role,
      start_time: localTime(assignment.start_time),
      end_time: localTime(assignment.end_time),
      assignment_status: assignment.assignment_status,
    })
    assignmentSnapshotRef.current = {
      festival_day_id: String(assignment.festival_day_id),
      assignment_role: assignment.assignment_role,
      start_time: localTime(assignment.start_time),
      end_time: localTime(assignment.end_time),
      assignment_status: assignment.assignment_status,
    }
  }

  function cancelAssignmentEdit() {
    if (editingAssignmentId !== null &&
      JSON.stringify(assignmentForm) !== JSON.stringify(assignmentSnapshotRef.current) &&
      !window.confirm('Discard your unsaved assignment changes?')) return
    setError('')
    setEditingAssignmentId(null)
    setAssignmentForm({ ...emptyAssignment })
  }

  async function saveAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    const option = options.find((item) => item.festival_day_id === Number(assignmentForm.festival_day_id))
    if (!option) { setError('Choose a valid festival day.'); return }
    if (!/^\d{2}:\d{2}$/.test(assignmentForm.start_time) ||
      !/^\d{2}:\d{2}$/.test(assignmentForm.end_time)) {
      setError('Enter both duty times.')
      return
    }
    if (assignmentForm.end_time <= assignmentForm.start_time) {
      setError('Assignment end time must be after its start time.'); return
    }
    setSaving(true); setError(''); setSuccess('')
    const payload = {
      staff_id: selected.staff_id,
      edition_id: option.edition_id,
      festival_day_id: option.festival_day_id,
      assignment_role: assignmentForm.assignment_role.trim(),
      start_time: timeOnFestivalDay(option.festival_date, assignmentForm.start_time, '09:00'),
      end_time: timeOnFestivalDay(option.festival_date, assignmentForm.end_time, '10:00'),
      assignment_status: assignmentForm.assignment_status,
    }
    try {
      if (editingAssignmentId === null) {
        await api('/staff/assignments', 'POST', payload)
        setSuccess('Staff assignment created successfully.')
      } else {
        await api(`/staff/assignments/${editingAssignmentId}`, 'PUT', payload)
        setSuccess('Staff assignment updated successfully.')
      }
      setAssignmentForm({ ...emptyAssignment })
      setEditingAssignmentId(null)
      assignmentSnapshotRef.current = { ...emptyAssignment }
      const updated = await api(`/staff/${selected.staff_id}/assignments`)
      setAssignments(Array.isArray(updated) ? updated as Assignment[] : [])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Staff assignment could not be saved.')
    } finally { setSaving(false) }
  }

  const selectedAssignmentDay = options.find((option) => option.festival_day_id === Number(assignmentForm.festival_day_id))
  const localNow = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  const localToday = localNow.slice(0, 10)
  const minimumAssignmentTime = selectedAssignmentDay?.festival_date === localToday ? localNow.slice(11, 16) : undefined
  const lockPastAssignmentTimes = editingAssignmentId !== null && minimumAssignmentTime !== undefined && (
    assignmentForm.start_time < minimumAssignmentTime || assignmentForm.end_time < minimumAssignmentTime
  )

  return (
    <section className="mb-12">
      <div className="mb-6">
        <h2 className="text-2xl font-bold">Staff Management</h2>
        <p className="mt-1 text-sm text-gray-400">Create staff accounts, update profiles, and manage festival duties.</p>
      </div>
      {error && <div role="alert" className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-300">{error}</div>}
      {success && <div role="status" className="mb-5 rounded-xl border border-green-500/30 bg-green-500/10 p-4 text-green-300">{success}</div>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="space-y-6">
          <form onSubmit={(event) => void createStaff(event)} className="rounded-2xl border border-purple-500/25 bg-[#211f2d] p-6">
            <h3 className="mb-5 text-lg font-bold">Create staff account</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm text-gray-300 sm:col-span-2">Email <span className="text-purple-300">(required)</span>
                <input type="email" required maxLength={150} value={staffForm.email} onChange={(event) => setStaffForm({ ...staffForm, email: event.target.value })} className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500" />
              </label>
              <label className="text-sm text-gray-300 sm:col-span-2">Temporary password <span className="text-purple-300">(required, at least 12 characters)</span>
                <input type="password" required minLength={12} maxLength={128} autoComplete="new-password" value={staffForm.password} onChange={(event) => setStaffForm({ ...staffForm, password: event.target.value })} className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500" />
              </label>
              <label className="text-sm text-gray-300">First name <span className="text-purple-300">(required)</span>
                <input required maxLength={60} value={staffForm.first_name} onChange={(event) => setStaffForm({ ...staffForm, first_name: sanitizeName(event.target.value) })} className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500" />
              </label>
              <label className="text-sm text-gray-300">Last name <span className="text-purple-300">(required)</span>
                <input required maxLength={60} value={staffForm.last_name} onChange={(event) => setStaffForm({ ...staffForm, last_name: sanitizeName(event.target.value) })} className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500" />
              </label>
              <label className="text-sm text-gray-300">Job title <span className="text-purple-300">(required)</span>
                <input required minLength={2} maxLength={80} value={staffForm.job_title} onChange={(event) => setStaffForm({ ...staffForm, job_title: event.target.value })} className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500" />
              </label>
              <label className="text-sm text-gray-300">Hire date <span className="text-purple-300">(required)</span>
                <input type="date" required value={staffForm.hire_date} onChange={(event) => setStaffForm({ ...staffForm, hire_date: event.target.value })} className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500" />
              </label>
            </div>
            <button disabled={saving} className="mt-5 rounded-lg bg-purple-600 px-5 py-3 font-semibold hover:bg-purple-500 disabled:opacity-50">{saving ? 'Saving...' : 'Create staff account'}</button>
          </form>

          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#211f2d]">
            <div className="border-b border-white/10 px-6 py-4"><h3 className="font-bold">Staff members</h3></div>
            {loading ? <p className="p-6 text-sm text-gray-400">Loading staff...</p> : staff.length === 0 ? <p className="p-6 text-sm text-gray-400">No staff members found.</p> : staff.map((member) => (
              <button key={member.staff_id} disabled={loadingStaffId !== null} onClick={() => void selectStaff(member)} className={`block w-full break-words border-b border-white/5 p-5 text-left last:border-0 hover:bg-white/5 disabled:cursor-wait disabled:opacity-70 ${selected?.staff_id === member.staff_id ? 'bg-purple-500/10' : ''}`}>
                <span className="block font-semibold">{member.first_name} {member.last_name}</span>
                <span className="mt-1 block break-all text-sm text-gray-400">{member.email} · {member.job_title} · {member.employment_status}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          {!selected ? <div className="rounded-2xl border border-white/10 bg-[#211f2d] p-8 text-gray-400">Select a staff member to view and manage their profile and assignments.</div> : <>
            <form ref={profileFormRef} onSubmit={(event) => void updateStaff(event)} className="rounded-2xl border border-white/10 bg-[#211f2d] p-6">
              <h3 className="mb-5 text-lg font-bold">Staff details · {selected.email}</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm text-gray-300">First name <span className="text-purple-300">(required)</span><input ref={profileFirstNameRef} required maxLength={60} value={editStaffForm.first_name} onChange={(event) => setEditStaffForm({ ...editStaffForm, first_name: sanitizeName(event.target.value) })} className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500" /></label>
                <label className="text-sm text-gray-300">Last name <span className="text-purple-300">(required)</span><input required maxLength={60} value={editStaffForm.last_name} onChange={(event) => setEditStaffForm({ ...editStaffForm, last_name: sanitizeName(event.target.value) })} className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500" /></label>
                <label className="text-sm text-gray-300">Job title <span className="text-purple-300">(required)</span><input required minLength={2} maxLength={80} value={editStaffForm.job_title} onChange={(event) => setEditStaffForm({ ...editStaffForm, job_title: event.target.value })} className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500" /></label>
                <label className="text-sm text-gray-300">Employment status <span className="text-purple-300">(required)</span><select required value={editStaffForm.employment_status} onChange={(event) => setEditStaffForm({ ...editStaffForm, employment_status: event.target.value as Staff['employment_status'] })} className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500"><option>ACTIVE</option><option>INACTIVE</option><option>TERMINATED</option></select></label>
              </div>
              <p className="mt-4 text-xs text-gray-500">Hire date: {selected.hire_date}</p>
              <button disabled={saving} className="mt-5 rounded-lg border border-purple-400/40 px-5 py-2.5 font-semibold text-purple-200 hover:bg-purple-500/10 disabled:opacity-50">Save profile</button>
            </form>

            <div className="rounded-2xl border border-white/10 bg-[#211f2d] p-6">
              <h3 className="mb-1 text-lg font-bold">Festival assignments for {selected.first_name} {selected.last_name}</h3>
              <p className="mb-4 break-all text-sm text-gray-400">{selected.email}</p>
              {assignments.length === 0 ? <p className="mb-5 text-sm text-gray-400">No assignments yet.</p> : <div className="mb-5 space-y-3">{assignments.map((assignment) => <div key={assignment.assignment_id} className="rounded-xl border border-white/10 bg-[#13121b] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><p className="font-semibold">{assignment.festival_name} · {assignment.edition_year}</p><p className="mt-1 text-sm text-gray-400">{assignment.assignment_role} · {new Date(assignment.start_time).toLocaleString()}–{new Date(assignment.end_time).toLocaleTimeString()}</p><p className="mt-1 text-xs text-purple-200/50">{assignment.assignment_status}</p></div>
                  <button onClick={() => editAssignment(assignment)} className="rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5">Edit</button>
                </div>
              </div>)}</div>}

              <form ref={assignmentFormRef} onSubmit={(event) => void saveAssignment(event)} className="border-t border-white/10 pt-5">
                <h4 className="mb-4 font-semibold">{editingAssignmentId === null ? 'Assign to a festival duty' : `Edit assignment #${editingAssignmentId}`}</h4>
                {selected.employment_status !== 'ACTIVE' && <p className="mb-4 text-sm text-amber-200/80">Assignments are disabled because this staff member is {selected.employment_status.toLowerCase()}.</p>}
                <fieldset disabled={selected.employment_status !== 'ACTIVE'}>
                {selectedAssignmentDay && <p className="mb-4 text-sm text-purple-200/70">Duty date: {new Date(`${selectedAssignmentDay.festival_date}T00:00:00`).toLocaleDateString()}</p>}
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-sm text-gray-300 sm:col-span-2">Festival day <span className="text-purple-300">(required)</span>
                    <select ref={assignmentDayRef} required value={assignmentForm.festival_day_id} onChange={(event) => {
                      const festivalDayId = event.target.value
                      const selectedOption = options.find((option) => option.festival_day_id === Number(festivalDayId))
                      setAssignmentForm((current) => ({
                        ...current,
                        festival_day_id: festivalDayId,
                        start_time: selectedOption ? (/^\d{2}:\d{2}$/.test(current.start_time) ? current.start_time : '09:00') : '',
                        end_time: selectedOption ? (/^\d{2}:\d{2}$/.test(current.end_time) ? current.end_time : '10:00') : '',
                      }))
                    }} className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500"><option value="">Select a day</option>{options.map((option) => <option key={option.festival_day_id} value={option.festival_day_id}>{option.festival_name} · {option.edition_year} · {new Date(`${option.festival_date}T00:00:00`).toLocaleDateString()}</option>)}</select>
                  </label>
                  <label className="text-sm text-gray-300">Duty <span className="text-purple-300">(required)</span>
                    <input required minLength={1} maxLength={80} value={assignmentForm.assignment_role} onChange={(event) => setAssignmentForm({ ...assignmentForm, assignment_role: event.target.value })} placeholder="Entrance, support, security..." className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500" />
                  </label>
                  <label className="text-sm text-gray-300">Status <span className="text-purple-300">(required)</span><select required value={assignmentForm.assignment_status} onChange={(event) => setAssignmentForm({ ...assignmentForm, assignment_status: event.target.value as Assignment['assignment_status'] })} className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500"><option>ASSIGNED</option><option>COMPLETED</option><option>CANCELLED</option></select></label>
                  <label className="text-sm text-gray-300">Start time <span className="text-purple-300">(required)</span><input type="time" min={minimumAssignmentTime} disabled={lockPastAssignmentTimes} required value={assignmentForm.start_time} onChange={(event) => setAssignmentForm({ ...assignmentForm, start_time: event.target.value })} className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500" /></label>
                  <label className="text-sm text-gray-300">End time <span className="text-purple-300">(required)</span><input type="time" min={assignmentForm.start_time || minimumAssignmentTime} disabled={lockPastAssignmentTimes} required value={assignmentForm.end_time} onChange={(event) => setAssignmentForm({ ...assignmentForm, end_time: event.target.value })} className="mt-2 w-full rounded-lg border border-white/10 bg-[#13121b] p-3 text-white outline-none focus:border-purple-500" /></label>
                </div>
                <div className="mt-5 flex flex-wrap gap-3">
                  <button disabled={saving || options.length === 0} className="rounded-lg bg-purple-600 px-5 py-2.5 font-semibold hover:bg-purple-500 disabled:opacity-50">{saving ? 'Saving...' : editingAssignmentId === null ? 'Create assignment' : 'Save assignment'}</button>
                  {editingAssignmentId !== null && <button type="button" onClick={cancelAssignmentEdit} className="rounded-lg border border-white/15 px-5 py-2.5 hover:bg-white/5">Cancel edit</button>}
                </div>
                {options.length === 0 && <p className="mt-3 text-xs text-amber-200/70">No upcoming festival days available for assignment.</p>}
                </fieldset>
              </form>
            </div>
          </>}
        </div>
      </div>
    </section>
  )
}
