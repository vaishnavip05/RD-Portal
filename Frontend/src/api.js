const API_BASE = 'http://localhost:8000';

export function getStoredUser() {
  try {
    const raw = localStorage.getItem('srm_rd_current_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user, token) {
  localStorage.setItem('srm_rd_current_user', JSON.stringify(user));
  if (token) localStorage.setItem('srm_rd_token', token);
}

export function clearStoredUser() {
  localStorage.removeItem('srm_rd_current_user');
  localStorage.removeItem('srm_rd_token');
}

export function switchStoredRole(targetRole) {
  const user = getStoredUser();
  if (!user || !user.roles) return null;
  const found = user.roles.find((r) => r.role === targetRole);
  if (!found) return null;
  const scope =
    found.role === 'chairman' || found.role === 'super_admin'
      ? 'ALL'
      : ['dean', 'deputy_dean', 'rd_coordinator'].includes(found.role)
      ? 'GROUP_ALL_DEPARTMENTS'
      : 'DEPARTMENT_ONLY';
  const updated = {
    ...user,
    role: found.role,
    group: found.group || user.group,
    department: found.department || user.department,
    scope,
  };
  setStoredUser(updated);
  return updated;
}

export async function apiLogin(identifier, password, selectedGroup) {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password, selected_group: selectedGroup }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Login failed');
  return data;
}

export async function apiFetchDashboardAll() {
  const res = await fetch(`${API_BASE}/api/dashboard/all`);
  if (!res.ok) throw new Error('Failed to load dashboard data');
  return res.json();
}

export async function apiFetchReports() {
  const res = await fetch(`${API_BASE}/api/reports`);
  if (!res.ok) throw new Error('Failed to load reports');
  return res.json();
}

export async function apiSaveReport(report) {
  const res = await fetch(`${API_BASE}/api/reports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
  });
  if (!res.ok) throw new Error('Failed to save report');
  return res.json();
}

export async function apiUpdateScholarStatus(payload) {
  const res = await fetch(`${API_BASE}/api/scholar-status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to update scholar status');
  return res.json();
}

export async function apiSupCreateScholar(payload) {
  const res = await fetch(`${API_BASE}/api/supervisor/scholars`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to add scholar');
  return res.json();
}

export async function apiSupUpdateScholar(scholarId, payload) {
  const res = await fetch(`${API_BASE}/api/supervisor/scholars/${scholarId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to update scholar');
  return res.json();
}

export async function apiSupDeleteScholar(scholarId) {
  const res = await fetch(`${API_BASE}/api/supervisor/scholars/${scholarId}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete scholar');
  return res.json();
}

export async function apiAdminListUsers() {
  const res = await fetch(`${API_BASE}/api/admin/users`);
  if (!res.ok) throw new Error('Failed to load users');
  return res.json();
}

export async function apiAdminCreateUser(payload) {
  const res = await fetch(`${API_BASE}/api/admin/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to save user');
  return data;
}

export async function apiAdminUpdateUser(userId, payload) {
  const res = await fetch(`${API_BASE}/api/admin/users/${userId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to update user');
  return data;
}

export async function apiAdminDeleteUser(userId) {
  const res = await fetch(`${API_BASE}/api/admin/users/${userId}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete user');
  return res.json();
}

export async function apiCreatePublication(payload) {
  const res = await fetch(`${API_BASE}/api/data/publications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to add publication');
  return data;
}

export async function apiCreatePatent(payload) {
  const res = await fetch(`${API_BASE}/api/data/patents`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to add patent');
  return data;
}

export async function apiCreateFunded(payload) {
  const res = await fetch(`${API_BASE}/api/data/funded`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to add funded project');
  return data;
}

export async function apiCreateSupervisor(payload) {
  const res = await fetch(`${API_BASE}/api/data/supervisors`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to add supervisor');
  return data;
}

export async function apiCreateScholar(payload) {
  const res = await fetch(`${API_BASE}/api/data/scholars`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to add scholar');
  return data;
}

export async function apiCreateAward(payload) {
  const res = await fetch(`${API_BASE}/api/data/awards`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to add award');
  return data;
}

export async function apiCreateConsultancy(payload) {
  const res = await fetch(`${API_BASE}/api/data/consultancy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to add consultancy project');
  return data;
}
