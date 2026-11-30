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
    input.startsWith('/v1/auth/login') || input.startsWith('/v1/auth/register');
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

