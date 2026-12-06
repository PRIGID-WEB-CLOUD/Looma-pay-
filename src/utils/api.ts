const SESSION_STORAGE_TOKEN_KEY = 'looma_auth_token';

function readStoredToken(): string | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(SESSION_STORAGE_TOKEN_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return null;
}

let inMemoryAuthToken: string | null = readStoredToken();

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (token) {
        window.sessionStorage.setItem(SESSION_STORAGE_TOKEN_KEY, token);
      } else {
        window.sessionStorage.removeItem(SESSION_STORAGE_TOKEN_KEY);
      }
    }
  } catch {
    // Ignore storage access errors
  }
}

export function getAuthToken(): string | null {
  if (!inMemoryAuthToken) {
    inMemoryAuthToken = readStoredToken();
  }
  return inMemoryAuthToken;
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  const isLoginOrRegister =
    input.startsWith('/v1/auth/login') ||
    input.startsWith('/v1/auth/register') ||
    input.startsWith('/v1/admin/auth/login') ||
    input.startsWith('/v1/admin/auth/bootstrap');
  if (!isLoginOrRegister && inMemoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }
  const response = await fetch(input, {
    credentials: 'same-origin',
    ...init,
    headers,
  });
  if (response.status === 401 && !isLoginOrRegister && !headers.has('X-Looma-Publishable-Key')) {
    setAuthToken(null);
  }
  return response;
}

export async function readApiJson<T = any>(res: Response): Promise<T> {
  const raw = await res.text();
  const trimmed = raw.trim();
  if (!trimmed) {
    if (!res.ok) {
      throw new Error(`Request failed with HTTP ${res.status}${res.statusText ? ` (${res.statusText})` : ''}.`);
    }
    return {} as T;
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('text/html') || trimmed.startsWith('<')) {
      throw new Error(
        `Server returned an HTML error page instead of JSON (HTTP ${res.status}). Please retry or verify the API endpoint.`
      );
    }
    throw new Error(`Server returned an invalid non-JSON response (HTTP ${res.status}).`);
  }
}

