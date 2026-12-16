import { idbGet, idbSet } from './offline';

const BASE = '/api';

const token = () => localStorage.getItem('ndt_token');

const CACHEABLE = /^\/(jobs|clients|library|reports|timesheets|dashboard|equipment|credentials|users\/directory|settings\/company|public\/company|auth\/me|auth\/signature|auth\/config)(\/|\?|$)/;
const cacheKey = (path: string) => {
  let uid = '';
  try { uid = JSON.parse(localStorage.getItem('ndt-auth') || '{}')?.state?.user?.id || ''; } catch { /* ignore */ }
  return `${uid}:${path}`;
};

async function request<T = any>(method: string, path: string, body?: unknown, opts: { auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (opts.auth !== false && token()) headers['Authorization'] = `Bearer ${token()}`;
  const cacheable = method === 'GET' && opts.auth !== false && CACHEABLE.test(path) && !path.includes('next-number');

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body) });
  } catch {
    // No connection: reads fall back to the last copy kept on this device
    if (cacheable) { const hit = await idbGet('cache', cacheKey(path)); if (hit) return hit.value as T; }
    const err: any = new Error('You are offline. This will work again when you have a connection.'); err.network = true; throw err;
  }
  if (!res.ok) {
    let msg = `Something went wrong (${res.status})`;
    try { const e = await res.json(); msg = e.error || e.message || msg; } catch { /* keep default */ }
    // Session ended: send the person back to sign in
    if (res.status === 401 && opts.auth !== false && token() && !path.startsWith('/auth/login')) {
      localStorage.removeItem('ndt_token'); localStorage.removeItem('ndt-auth');
      if (!location.pathname.startsWith('/login')) location.href = '/login?expired=1';
    }
    if (res.status === 503 || res.status === 502 || res.status === 504) {
      if (cacheable) { const hit = await idbGet('cache', cacheKey(path)); if (hit) return hit.value as T; }
      const err: any = new Error(msg); err.network = true; throw err;
    }
    throw new Error(msg);
  }
  const json = await res.json();
  if (cacheable) idbSet('cache', cacheKey(path), { value: json, at: Date.now() });
  return json as T;
}

const get = <T = any>(p: string, auth = true) => request<T>('GET', p, undefined, { auth });
const post = <T = any>(p: string, b?: unknown, auth = true) => request<T>('POST', p, b ?? {}, { auth });
const put = <T = any>(p: string, b?: unknown) => request<T>('PUT', p, b ?? {});
const del = <T = any>(p: string) => request<T>('DELETE', p);
const qs = (params?: Record<string, string | undefined>) => {
  const p = new URLSearchParams(Object.entries(params || {}).filter(([, v]) => v) as [string, string][]).toString();
  return p ? `?${p}` : '';
};
const form = (fields: Record<string, unknown>, fileKey?: string, file?: File | null) => {
  const f = new FormData();
  Object.entries(fields).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') f.append(k, String(v)); });
  if (fileKey && file) f.append(fileKey, file);
  return f;
};

export const api = {
  // Auth
  config: () => get('/auth/config', false),
  login: (email: string, password: string) => post<{ token: string; user: any }>('/auth/login', { email, password }, false),
  signup: (data: any) => post<any>('/auth/signup', data, false),
  getInvite: (t: string) => get<any>(`/auth/invite/${t}`, false),
  forgotPassword: (email: string) => post('/auth/forgot-password', { email }, false),
  resetPassword: (token: string, password: string) => post('/auth/reset-password', { token, password }, false),
  me: () => get('/auth/me'),
  getSignature: () => get<{ signature: string | null }>('/auth/signature'),
  saveSignature: (signature: string | null) => put('/auth/signature', { signature }),
  updateProfile: (data: any) => put('/auth/me', data),
  changePassword: (data: { currentPassword: string; newPassword: string }) => post('/auth/change-password', data),
  publicCompany: () => get('/public/company', false),

  // Team
  getUsers: () => get<any[]>('/users'),
  getDirectory: () => get<any[]>('/users/directory'),
  createUser: (d: any) => post('/users', d),
  updateUser: (id: string, d: any) => put(`/users/${id}`, d),
  deleteUser: (id: string) => del(`/users/${id}`),
  approveUser: (id: string, role: string) => post(`/users/${id}/approve`, { role }),
  rejectUser: (id: string) => post(`/users/${id}/reject`),
  reactivateUser: (id: string) => post(`/users/${id}/reactivate`),
  userResetLink: (id: string) => post<{ link: string; emailSent: boolean }>(`/users/${id}/reset-link`),
  getInvitations: () => get<{ invitations: any[]; mailConfigured: boolean }>('/invitations'),
  invite: (d: any) => post<{ results: any[]; mailConfigured: boolean }>('/invitations', d),
  resendInvite: (id: string) => post<{ link: string; emailSent: boolean }>(`/invitations/${id}/resend`),
  revokeInvite: (id: string) => del(`/invitations/${id}`),

  // Clients
  getClients: () => get<any[]>('/clients'),
  getClient: (id: string) => get(`/clients/${id}`),
  createClient: (d: any) => post('/clients', d),
  updateClient: (id: string, d: any) => put(`/clients/${id}`, d),
  deleteClient: (id: string) => del(`/clients/${id}`),
  addContact: (cid: string, d: any) => post(`/clients/${cid}/contacts`, d),
  updateContact: (cid: string, id: string, d: any) => put(`/clients/${cid}/contacts/${id}`, d),
  deleteContact: (cid: string, id: string) => del(`/clients/${cid}/contacts/${id}`),

  // Jobs
  getJobs: (params?: Record<string, string>) => get<any[]>(`/jobs${qs(params)}`),
  getJob: (id: string) => get(`/jobs/${id}`),
  createJob: (d: any) => post('/jobs', d),
  updateJob: (id: string, d: any) => put(`/jobs/${id}`, d),
  deleteJob: (id: string) => del(`/jobs/${id}`),
  respondAssignment: (jobId: string, userId: string, status: string, notes?: string) => request('PATCH', `/jobs/${jobId}/assignments/${userId}`, { status, notes }),

  // Reports
  getReports: (params?: Record<string, string>) => get<any[]>(`/reports${qs(params)}`),
  getReport: (id: string) => get(`/reports/${id}`),
  getReportByShare: (t: string) => get(`/reports/share/${t}`, false),
  createReport: (d: any) => post('/reports', d),
  updateReport: (id: string, d: any) => put(`/reports/${id}`, d),
  deleteReport: (id: string) => del(`/reports/${id}`),
  submitReport: (id: string, data: any, technicianSignature?: string) => put(`/reports/${id}`, { status: 'pending_review', data, technicianSignature }),
  duplicateReport: (id: string) => post<any>(`/reports/${id}/duplicate`),
  approveReport: (id: string, d: { supervisorSignature?: string; useSaved?: boolean; saveSignature?: boolean }) => post(`/reports/${id}/approve`, d),
  rejectReport: (id: string, comment?: string) => post(`/reports/${id}/reject`, { comment }),
  shareReport: (id: string) => post<{ token: string; url: string }>(`/reports/${id}/share`),
  uploadAttachments: (reportId: string, files: File[], clientRefs?: string[], captions?: string[]) => {
    const f = new FormData();
    if (clientRefs) f.append('clientRefs', JSON.stringify(clientRefs));
    if (captions) f.append('captions', JSON.stringify(captions));
    files.forEach(x => f.append('files', x));
    return request<any[]>('POST', `/reports/${reportId}/attachments`, f);
  },
  updateCaption: (r: string, a: string, caption: string) => request('PATCH', `/reports/${r}/attachments/${a}`, { caption }),
  deleteAttachment: (r: string, a: string) => del(`/reports/${r}/attachments/${a}`),

  // Timesheets
  getTimesheets: (params?: Record<string, string | undefined>) => get<any[]>(`/timesheets${qs(params)}`),
  getTimesheet: (id: string) => get<any>(`/timesheets/${id}`),
  createTimesheet: (jobId: string, workDate: string) => post<{ id: string }>('/timesheets', { jobId, workDate }),
  updateTimesheet: (id: string, d: any) => put(`/timesheets/${id}`, d),
  activeShift: () => get<{ active: any | null; now: string }>('/timesheets/active'),
  clockIn: (d: { jobId: string; startedAt: string; workDate: string; clientRef: string; entryType?: string }) => post<{ entry: any; sheetId: string }>('/timesheets/clock-in', d),
  clockOut: (d: { clientRef?: string; endedAt: string; breakMinutes: number; note?: string }) => post<{ entry: any; sheetId: string }>('/timesheets/clock-out', d),
  addTimeEntry: (sheetId: string, d: any) => post<any>(`/timesheets/${sheetId}/entries`, d),
  updateTimeEntry: (sheetId: string, entryId: string, d: any) => put<any>(`/timesheets/${sheetId}/entries/${entryId}`, d),
  deleteTimeEntry: (sheetId: string, entryId: string) => del(`/timesheets/${sheetId}/entries/${entryId}`),
  submitTimesheet: (id: string) => post(`/timesheets/${id}/submit`),
  approveTimesheet: (id: string) => post(`/timesheets/${id}/approve`),
  rejectTimesheet: (id: string, comment?: string) => post(`/timesheets/${id}/reject`, { comment }),
  deleteTimesheet: (id: string) => del(`/timesheets/${id}`),

  // Dashboard & notifications
  getDashboard: () => get('/dashboard'),
  getNotifications: () => get<{ items: any[]; unread: number }>('/notifications'),
  readNotification: (id: string) => post(`/notifications/${id}/read`),
  readAllNotifications: () => post('/notifications/read-all'),
  runReminders: () => post<{ sent: number }>('/notifications/run-reminders'),

  // Equipment & certificates
  getEquipment: (scope?: string) => get<any[]>(`/equipment${qs({ scope })}`),
  createEquipment: (d: any) => post('/equipment', d),
  updateEquipment: (id: string, d: any) => put(`/equipment/${id}`, d),
  retireEquipment: (id: string) => del(`/equipment/${id}`),
  getCalibrations: (id: string) => get<any[]>(`/equipment/${id}/calibrations`),
  addCalibration: (id: string, fields: Record<string, unknown>, file?: File | null) =>
    request(`POST`, `/equipment/${id}/calibrations`, form(fields, 'certificate', file)),
  getCredentials: (userId?: string) => get<any[]>(`/credentials${qs({ userId })}`),
  saveCredential: (id: string | null, fields: Record<string, unknown>, file?: File | null) =>
    request(id ? 'PUT' : 'POST', id ? `/credentials/${id}` : '/credentials', form(fields, 'file', file)),
  deleteCredential: (id: string) => del(`/credentials/${id}`),
  /** Opens a private file (certificate) in a new tab using the signed-in session. */
  openFile: async (fileId: string) => {
    const res = await fetch(`${BASE}/files/${fileId}`, { headers: { Authorization: `Bearer ${token()}` } });
    if (!res.ok) throw new Error('Could not open the file');
    const url = URL.createObjectURL(await res.blob());
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },

  // Library (procedures, standards, client specs)
  getLibrary: (kind?: string) => get<any[]>(`/library${qs({ kind })}`),
  addLibrary: (d: any) => post<any>('/library', d),
  bulkLibrary: (d: any) => post<{ added: number }>('/library/bulk', d),
  updateLibrary: (id: string, d: any) => put(`/library/${id}`, d),
  deleteLibrary: (id: string) => del(`/library/${id}`),
  nextReportNumber: (type: string, date?: string) => get<{ reportNumber: string }>(`/reports/prefill/next-number${qs({ type, date })}`),

  // Settings & AI
  getCompany: () => get('/settings/company'),
  saveCompany: (d: any) => put('/settings/company', d),
  getSystem: () => get('/settings/system'),
  saveAccess: (signupMode: string) => put('/settings/access', { signupMode }),
  aiAvailable: () => get<{ providers: { id: string; label: string; model: string }[]; default: string | null }>('/ai/available'),
  aiSettings: () => get('/ai/settings'),
  saveAiSettings: (d: any) => put('/ai/settings', d),
  testAi: (provider: string) => request<{ ok: boolean; model?: string; error?: string }>('POST', '/ai/test', { provider }),
  aiEnhance: (d: { text: string; kind: string; provider?: string; context?: Record<string, unknown> }) => post<{ text: string; provider: string; model: string }>('/ai/enhance', d),
  aiReview: (reportId: string, data?: unknown, provider?: string) => post<any>(`/ai/review/${reportId}`, { data, provider }),
  aiFix: (reportId: string, finding: unknown, data?: unknown, provider?: string) => post<{ field: string; value: string; previous: string; explanation: string }>(`/ai/fix/${reportId}`, { finding, data, provider }),
  prefill: (type: string, jobId?: string, variant?: string) => get<{ data: Record<string, any>; source: 'own' | 'team' | null; equipmentWarnings: string[]; jobTitle: string | null }>(`/reports/prefill${qs({ type, jobId, variant })}`),
};
