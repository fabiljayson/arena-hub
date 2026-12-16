import type { ApiError } from '../types';

const BASE = '/api/v1';
const TOKEN_KEY = 'ah_access_token';

export function getAccessToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setAccessToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiRequestError extends Error {
  constructor(public status: number, public apiError: ApiError) {
    super(apiError.message);
  }
}

let refreshPromise: Promise<boolean> | null = null;

async function tryRefresh(): Promise<boolean> {
  refreshPromise ??= fetch(`${BASE}/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
  })
    .then(async (r) => {
      if (!r.ok) return false;
      const body = await r.json();
      setAccessToken(body.data.accessToken);
      return true;
    })
    .catch(() => false)
    .finally(() => { refreshPromise = null; });
  return refreshPromise;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  auth?: boolean;
  signal?: AbortSignal;
}

export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, signal } = opts;
  const doFetch = () => fetch(`${BASE}${path}`, {
    method,
    credentials: 'include',
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(auth && getAccessToken() ? { Authorization: `Bearer ${getAccessToken()}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal,
  });

  let res = await doFetch();
  if (res.status === 401 && auth && getAccessToken()) {
    if (await tryRefresh()) res = await doFetch();
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (json as { error?: ApiError }).error ?? { code: 'UNKNOWN', message: `Erreur ${res.status}` };
    throw new ApiRequestError(res.status, err);
  }
  return (json as { data: T }).data;
}

export async function uploadImage(file: File): Promise<string> {
  const doFetch = () => {
    const fd = new FormData();
    fd.append('image', file);
    return fetch(`${BASE}/uploads/image`, {
      method: 'POST',
      credentials: 'include',
      headers: { ...(getAccessToken() ? { Authorization: `Bearer ${getAccessToken()}` } : {}) },
      body: fd,
    });
  };
  let res = await doFetch();
  if (res.status === 401 && getAccessToken()) {
    if (await tryRefresh()) res = await doFetch();
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (json as { error?: ApiError }).error ?? { code: 'UNKNOWN', message: `Erreur ${res.status}` };
    throw new ApiRequestError(res.status, err);
  }
  return (json as { data: { url: string } }).data.url;
}
