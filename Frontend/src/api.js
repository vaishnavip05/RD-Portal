const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

export function getStoredUser() {
  try {
    const raw = localStorage.getItem('srm_rd_current_user');
    const token = localStorage.getItem('srm_rd_token');
    if (!raw || !token) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function getStoredToken() {
  return localStorage.getItem('srm_rd_token');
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

async function authFetch(path, options = {}) {
  const token = getStoredToken();
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 401) {
    clearStoredUser();
    window.dispatchEvent(new Event('srm-auth-expired'));
  }
  return res;
}

async function parseJsonOrThrow(res, fallbackMsg) {
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new Error((data && data.detail) || fallbackMsg);
  }
  return data;
}

export async function apiLogin(identifier, password, selectedGroup) {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password, selected_group: selectedGroup }),
  });
  return parseJsonOrThrow(res, 'Login failed');
}

export async function apiChangePassword(currentPassword, newPassword) {
  const res = await authFetch('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
  return parseJsonOrThrow(res, 'Failed to update password');
}

export async function apiFetchDashboardAll() {
  const res = await authFetch('/api/dashboard/all');
  return parseJsonOrThrow(res, 'Failed to load dashboard data');
}

export async function apiFetchReports() {
  const res = await authFetch('/api/reports');
  return parseJsonOrThrow(res, 'Failed to load reports');
}

export async function apiSaveReport(report) {
  const res = await authFetch('/api/reports', {
    method: 'POST',
    body: JSON.stringify(report),
  });
  return parseJsonOrThrow(res, 'Failed to save report');
}

export async function apiUpdateScholarStatus(payload) {
  const res = await authFetch('/api/scholar-status', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Failed to update scholar status');
}

export async function apiSupCreateScholar(payload) {
  const res = await authFetch('/api/supervisor/scholars', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Failed to add scholar');
}

export async function apiSupUpdateScholar(scholarId, payload) {
  const res = await authFetch(`/api/supervisor/scholars/${scholarId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Failed to update scholar');
}

export async function apiSupDeleteScholar(scholarId) {
  const res = await authFetch(`/api/supervisor/scholars/${scholarId}`, { method: 'DELETE' });
  return parseJsonOrThrow(res, 'Failed to delete scholar');
}

export async function apiAdminListUsers() {
  const res = await authFetch('/api/admin/users');
  return parseJsonOrThrow(res, 'Failed to load users');
}

export async function apiAdminCreateUser(payload) {
  const res = await authFetch('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Failed to save user');
}

export async function apiAdminUpdateUser(userId, payload) {
  const res = await authFetch(`/api/admin/users/${userId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Failed to update user');
}

export async function apiAdminDeleteUser(userId) {
  const res = await authFetch(`/api/admin/users/${userId}`, { method: 'DELETE' });
  return parseJsonOrThrow(res, 'Failed to delete user');
}

export async function apiCreatePublication(payload) {
  const res = await authFetch('/api/data/publications', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Failed to add publication');
}

export async function apiCreatePatent(payload) {
  const res = await authFetch('/api/data/patents', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Failed to add patent');
}

export async function apiCreateFunded(payload) {
  const res = await authFetch('/api/data/funded', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Failed to add funded project');
}

export async function apiCreateSupervisor(payload) {
  const res = await authFetch('/api/data/supervisors', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Failed to add supervisor');
}

export async function apiCreateScholar(payload) {
  const res = await authFetch('/api/data/scholars', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Failed to add scholar');
}

export async function apiCreateAward(payload) {
  const res = await authFetch('/api/data/awards', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Failed to add award');
}

export async function apiCreateConsultancy(payload) {
  const res = await authFetch('/api/data/consultancy', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Failed to add consultancy project');
}
