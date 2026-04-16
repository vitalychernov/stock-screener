const KEY = 'auth_token';

export function getToken(): string {
  return localStorage.getItem(KEY) ?? '';
}

export function setToken(token: string) {
  localStorage.setItem(KEY, token);
}

export function clearToken() {
  localStorage.removeItem(KEY);
}

export function isLoggedIn(): boolean {
  return !!localStorage.getItem(KEY);
}

