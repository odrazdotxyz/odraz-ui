import createClient, { type Middleware } from 'openapi-fetch'
import type { paths } from './schema'

/** An error answered by the gateway: {"error": "...", "code": "..."} with an HTTP status. */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

let authLost: () => void = () => {}
/** Called when any request answers 401: the session ended, so the shell goes back to the sign-in. */
export function onAuthLost(fn: () => void): void {
  authLost = fn
}

/** Reads the gateway's error shape from any non-OK response. */
export async function toApiError(res: Response): Promise<ApiError> {
  if (res.status === 401) authLost()
  let body: { error?: string; code?: string } = {}
  try {
    body = await res.clone().json()
  } catch {
    /* not JSON */
  }
  return new ApiError(body.error ?? (res.statusText || `HTTP ${res.status}`), res.status, body.code)
}

/** Every request that changes something must carry this header (the gateway's CSRF guard). */
export const CSRF_HEADER = { 'X-Requested-With': 'odraz' } as const

const csrf: Middleware = {
  onRequest({ request }) {
    if (request.method !== 'GET' && request.method !== 'HEAD') request.headers.set('X-Requested-With', 'odraz')
    return request
  },
}

/** The typed client: its paths and shapes come from api/openapi.yaml (see `pnpm api:generate`), never hand-written. */
export const api = createClient<paths>({ baseUrl: '', credentials: 'same-origin' })
api.use(csrf)

/** Unwraps a typed result: the data, or an ApiError. */
export async function unwrap<T>(p: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const r = await p
  if (!r.response.ok || r.data === undefined) throw await toApiError(r.response)
  return r.data
}

/** A plain POST/PUT/DELETE where the answer does not matter (the gateway answers {"ok":true}). */
export async function send(method: string, url: string, init: { body?: BodyInit; headers?: HeadersInit } = {}): Promise<Response> {
  const res = await fetch(url, { method, credentials: 'same-origin', ...init, headers: { ...CSRF_HEADER, ...init.headers } })
  if (!res.ok) throw await toApiError(res)
  return res
}
