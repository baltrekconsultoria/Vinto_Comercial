export class ApiError extends Error {
  constructor(status, code, rows) { super(`HTTP ${status}`); this.status = status; this.code = code; this.rows = rows; }
}

async function request(path, options = {}) {
  const response = await fetch(`/api/v1${path}`, {
    ...options,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json', ...options.headers },
  });
  if (!response.ok) { let body; try { body = await response.json(); } catch {} throw new ApiError(response.status, body?.error, body?.rows); }
  return response.json();
}

// La clave identifica la fotografía elegida: reintentar con ella no la duplica.
const uploadOptions = (version, file, key, type = file.type) => ({ method: 'POST', headers: { 'If-Match': String(version), 'Content-Type': type, ...(key ? { 'Idempotency-Key': key } : {}) }, body: file });

const json = (method, body, headers = {}) => ({ method, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

export const auth = {
  me: () => request('/auth/me'),
  login: (login, password) => request('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login, password }),
  }),
  logout: () => request('/auth/logout', { method: 'POST' }),
};

export const market = {
  catalogs: () => request('/modules/mercado/catalogs'),
  list: (cursor = null, filters = {}) => { const query = new URLSearchParams(Object.entries({ ...filters, cursor }).filter(([, v]) => v)).toString(); return request(`/modules/mercado/audits${query ? `?${query}` : ''}`); },
  get: id => request(`/modules/mercado/audits/${id}`),
  create: data => request('/modules/mercado/audits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
  update: (id, version, data) => request(`/modules/mercado/audits/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': String(version) }, body: JSON.stringify(data) }),
  submit: (id, version, key) => request(`/modules/mercado/audits/${id}/submit`, { method: 'POST', headers: { 'If-Match': String(version), 'Idempotency-Key': key } }),
  attachments: id => request(`/modules/mercado/audits/${id}/attachments`),
  upload: (id, version, file, key, type) => request(`/modules/mercado/audits/${id}/attachments`, uploadOptions(version, file, key, type)),
  attachmentUrl: (id, fileId) => `/api/v1/modules/mercado/audits/${id}/attachments/${fileId}`,
  removeAttachment: (id, version, fileId) => request(`/modules/mercado/audits/${id}/attachments/${fileId}`, { method: 'DELETE', headers: { 'If-Match': String(version) } }),
  annul: (id, version, reason) => request(`/modules/mercado/audits/${id}/annul`, json('POST', { reason }, { 'If-Match': String(version) })),
  adminList: (type,cursor=null) => request(`/admin/catalogs/${type}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),
  adminSave: (type, id, data) => request(`/admin/catalogs/${type}${id ? `/${id}` : ''}`, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
};

// Canal Moderno usa las mismas rutas que Mercado bajo su propio módulo.
const base = '/modules/canal_moderno';
export const canal = {
  catalogs: () => request(`${base}/catalogs`),
  list: (cursor = null, filters = {}) => { const query = new URLSearchParams(Object.entries({ ...filters, cursor }).filter(([, v]) => v)).toString(); return request(`${base}/audits${query ? `?${query}` : ''}`); },
  get: id => request(`${base}/audits/${id}`),
  create: data => request(`${base}/audits`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
  update: (id, version, data) => request(`${base}/audits/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': String(version) }, body: JSON.stringify(data) }),
  submit: (id, version, key) => request(`${base}/audits/${id}/submit`, { method: 'POST', headers: { 'If-Match': String(version), 'Idempotency-Key': key } }),
  attachments: id => request(`${base}/audits/${id}/attachments`),
  upload: (id, version, file, key, type) => request(`${base}/audits/${id}/attachments`, uploadOptions(version, file, key, type)),
  removeAttachment: (id, version, fileId) => request(`${base}/audits/${id}/attachments/${fileId}`, { method: 'DELETE', headers: { 'If-Match': String(version) } }),
  annul: (id, version, reason) => request(`${base}/audits/${id}/annul`, json('POST', { reason }, { 'If-Match': String(version) })),
  attachmentUrl: (id, fileId) => `/api/v1${base}/audits/${id}/attachments/${fileId}`,
};

// Reposición Canal Moderno: mismas rutas de registro, más gestión por línea y parámetros de inventario.
const rbase = '/modules/reposicion';
export const reposicion = {
  catalogs: () => request(`${rbase}/catalogs`),
  list: (cursor = null, filters = {}) => { const query = new URLSearchParams(Object.entries({ ...filters, cursor }).filter(([, v]) => v)).toString(); return request(`${rbase}/audits${query ? `?${query}` : ''}`); },
  get: id => request(`${rbase}/audits/${id}`),
  create: data => request(`${rbase}/audits`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
  update: (id, version, data) => request(`${rbase}/audits/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': String(version) }, body: JSON.stringify(data) }),
  submit: (id, version, key) => request(`${rbase}/audits/${id}/submit`, { method: 'POST', headers: { 'If-Match': String(version), 'Idempotency-Key': key } }),
  attachments: id => request(`${rbase}/audits/${id}/attachments`),
  upload: (id, version, file, key, type) => request(`${rbase}/audits/${id}/attachments`, uploadOptions(version, file, key, type)),
  removeAttachment: (id, version, fileId) => request(`${rbase}/audits/${id}/attachments/${fileId}`, { method: 'DELETE', headers: { 'If-Match': String(version) } }),
  annul: (id, version, reason) => request(`${rbase}/audits/${id}/annul`, json('POST', { reason }, { 'If-Match': String(version) })),
  attachmentUrl: (id, fileId) => `/api/v1${rbase}/audits/${id}/attachments/${fileId}`,
  history: id => request(`${rbase}/audits/${id}/management`),
  changeManagement: (data, key) => request(`${rbase}/management`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify(data) }),
  params: () => request('/admin/reposicion/params'),
  saveProduct: (productId, data) => request(`/admin/reposicion/products/${productId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
  saveParam: (productId, departmentId, data) => request(`/admin/reposicion/products/${productId}/params/${departmentId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
};

export const importCatalog = (type, rows, key) => request(`/admin/catalogs/${type}/import`, {method:'POST', headers:{'Content-Type':'application/json','Idempotency-Key':key}, body:JSON.stringify({rows})});

export const account = {
  changePassword: (currentPassword, newPassword) => request('/auth/password', json('POST', { currentPassword, newPassword })),
};
export const users = {
  list: (cursor = null) => request(`/admin/users${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),
  create: data => request('/admin/users', json('POST', data)),
  update: (id, version, data) => request(`/admin/users/${id}`, json('PATCH', data, { 'If-Match': String(version) })),
  resetPassword: (id, password) => request(`/admin/users/${id}/password`, json('POST', { password })),
};
