import axios, { AxiosError, type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';

const ACCESS_TOKEN_KEY = 'clinic.accessToken';

const baseURL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';

let accessToken: string | null = safeReadToken();
let onUnauthorized: (() => void) | null = null;
let refreshPromise: Promise<string | null> | null = null;

function safeReadToken(): string | null {
  try {
    return window.localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

function safeWriteToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(ACCESS_TOKEN_KEY, token);
    else window.localStorage.removeItem(ACCESS_TOKEN_KEY);
  } catch {
    /* storage unavailable — keep in-memory only */
  }
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
  safeWriteToken(token);
}

export function getAccessToken(): string | null {
  return accessToken;
}

/** Registered by AuthContext so a failed refresh can force a logout. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

export const api = axios.create({
  baseURL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (accessToken) {
    config.headers.set('Authorization', `Bearer ${accessToken}`);
  }
  return config;
});

interface RetriableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

/** Attempts a token refresh using the httpOnly refresh cookie (deduplicated). */
async function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post<{ data: { accessToken: string } }>(`${baseURL}/auth/refresh`, {}, { withCredentials: true })
      .then((response) => {
        setAccessToken(response.data.data.accessToken);
        return response.data.data.accessToken;
      })
      .catch(() => {
        setAccessToken(null);
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as RetriableConfig | undefined;
    const status = error.response?.status;
    const isAuthEndpoint = config?.url ? /\/auth\/(login|refresh|logout)/.test(config.url) : false;

    if (status === 401 && config && !config._retry && !isAuthEndpoint) {
      config._retry = true;
      const token = await refreshAccessToken();
      if (token) {
        config.headers.set('Authorization', `Bearer ${token}`);
        return api.request(config);
      }
      onUnauthorized?.();
    }

    return Promise.reject(error);
  },
);

export interface ApiErrorShape {
  code: string;
  message: string;
  details?: unknown;
}

export function extractApiError(error: unknown): ApiErrorShape {
  if (axios.isAxiosError(error)) {
    const body = error.response?.data as { error?: Partial<ApiErrorShape> } | undefined;
    if (body?.error?.message) {
      return {
        code: body.error.code ?? 'ERROR',
        message: body.error.message,
        details: body.error.details,
      };
    }
    return { code: 'NETWORK', message: error.message || 'Connection error' };
  }
  if (error instanceof Error) return { code: 'ERROR', message: error.message };
  return { code: 'ERROR', message: 'Unexpected error' };
}

export function getErrorMessage(error: unknown): string {
  return extractApiError(error).message;
}

/** Typed helpers unwrapping the `{ data }` success envelope. */
export async function apiGet<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const response = await api.get<{ data: T }>(url, config);
  return response.data.data;
}

export async function apiPost<T>(url: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
  const response = await api.post<{ data: T }>(url, body, config);
  return response.data.data;
}

export async function apiPatch<T>(url: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
  const response = await api.patch<{ data: T }>(url, body, config);
  return response.data.data;
}

export async function apiPut<T>(url: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
  const response = await api.put<{ data: T }>(url, body, config);
  return response.data.data;
}

export async function apiDelete<T = void>(url: string, config?: AxiosRequestConfig): Promise<T | undefined> {
  const response = await api.delete<{ data: T }>(url, config);
  return response.data?.data;
}
