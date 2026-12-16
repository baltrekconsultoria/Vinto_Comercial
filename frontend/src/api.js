export class ApiError extends Error {
  constructor(status) { super(`HTTP ${status}`); this.status = status; }
}

async function request(path, options = {}) {
  const response = await fetch(`/api/v1${path}`, {
    ...options,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json', ...options.headers },
  });
  if (!response.ok) throw new ApiError(response.status);
  return response.json();
}

export const auth = {
  me: () => request('/auth/me'),
  login: (login, password) => request('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login, password }),
  }),
  logout: () => request('/auth/logout', { method: 'POST' }),
};
