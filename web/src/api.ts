// API client: Neon Auth session -> short-lived JWT -> Bearer on every call to our
// own backend, plus the SSE reader for agent turns. Mirrors the auth flow the
// original single-file UI used, so both frontends share one session.

export interface Project {
  id: number
  name: string
  emoji?: string | null
  description?: string | null
  own_username?: string | null
  outcome_mode?: string
}

export interface SessionSummary {
  signed_in: boolean
  status: 'pending' | 'two_factor' | 'checkpoint' | 'ok' | 'expired' | 'error' | null
  username?: string
  error?: string | null
  logged_in_at?: string | null
  has_password?: boolean
  methods?: string[]       // while status is two_factor: 'app' | 'sms' | 'whatsapp'
  phone?: string | null    // obfuscated, e.g. "6109"
  sms_sent?: boolean
}

export interface Progress {
  imported: number
  done: number
  in_flight: number
  errors: number
  with_breakdown: number
  carded: number
  jev_tagged: number
}

export interface ListingEntry {
  shortcode: string
  url: string
  view_count?: number | null
  like_count?: number | null
  comment_count?: number | null
  duration_sec?: number | null
  posted_at?: number | null
  caption?: string | null
  thumbnail?: string | null
  imported?: { id: string; status: string; carded?: boolean } | null
}

export interface MePayload {
  connected: boolean
  has_ai?: boolean
  has_jev?: boolean
  study_min_reels?: number
  import_default?: number
  username?: string
  project_id?: number | null
  project_name?: string | null
  listed_at?: string | null
  studied_at?: string | null
  creator?: { username: string; full_name?: string; follower_count?: number; media_count?: number } | null
  baseline?: Record<string, unknown> | null
  listing?: ListingEntry[]
  progress?: Progress
  report?: Record<string, unknown> | null
  style?: Record<string, unknown> | null
  queued?: number
  connect_error?: string
}

export interface Thread {
  id: number
  title: string | null
  created_at: string
  updated_at: string
  message_count?: number
}

export interface ToolCall { id: string; name: string; args: Record<string, unknown> }
export interface ToolResultRow { id: string; name: string; chars?: number }

export interface MessageRow {
  id: number
  role: 'user' | 'assistant' | 'tool'
  content: string | null
  tool_calls?: ToolCall[] | null
  tool_results?: ToolResultRow[] | null
  created_at?: string
}

export interface Bootstrap {
  user: { id: string; email?: string | null }
  session: SessionSummary
  me: MePayload
  project: Project | null
  projects: Project[]
  threads: Thread[]
  platform: { has_ai: boolean; model?: string; daily_turns: number | null; turns_used: number | null }
  starters: string[]
}

export type AgentEvent =
  | { type: 'status'; text: string }
  | { type: 'delta'; text: string }
  | { type: 'tool_call'; id: string; name: string; args: Record<string, unknown> }
  | { type: 'tool_result'; id: string; name: string; summary: string; ms: number; result?: unknown; args?: Record<string, unknown> }
  | { type: 'message'; text: string; message_id: number }
  | { type: 'usage'; tokens_in: number; tokens_out: number; rounds: number }
  | { type: 'error'; text: string }
  | { type: 'end' }

// ----------------------------------------------------------------- auth ----

let NEON_AUTH_BASE_URL: string | null = null
let authToken: string | null = null
let authTokenExpiry = 0
let devMode = false

export async function fetchAuthConfig() {
  if (NEON_AUTH_BASE_URL) return NEON_AUTH_BASE_URL
  const res = await fetch('/api/auth-config')
  const data = await res.json()
  NEON_AUTH_BASE_URL = data.base_url
  return NEON_AUTH_BASE_URL
}

export async function refreshAuthToken(): Promise<string | null> {
  await fetchAuthConfig()
  try {
    const res = await fetch(`${NEON_AUTH_BASE_URL}/token`, { credentials: 'include' })
    if (!res.ok) { authToken = null; return null }
    const data = await res.json()
    authToken = data.token || null
    authTokenExpiry = Date.now() + 13 * 60 * 1000
    return authToken
  } catch {
    authToken = null
    return null
  }
}

export async function getAuthToken() {
  if (authToken && Date.now() < authTokenExpiry) return authToken
  return refreshAuthToken()
}

/** True when the backend accepts unauthenticated loopback calls (DEV_USER_ID).
 * The probe is the bootstrap call itself, so its body is kept for the first load. */
export let cachedBootstrap: Bootstrap | null = null
export const takeCachedBootstrap = () => { const b = cachedBootstrap; cachedBootstrap = null; return b }
async function probeDevMode() {
  try {
    const res = await fetch('/api/bootstrap')
    devMode = res.ok
    if (res.ok) cachedBootstrap = await res.json()
  } catch {
    devMode = false
  }
  return devMode
}

/** Resolves to true when there is a usable session (Neon Auth or dev bypass). */
export async function initAuth(): Promise<boolean> {
  const token = await refreshAuthToken()
  if (token) return true
  return probeDevMode()
}

export function authUser(): { email?: string; name?: string } | null {
  if (!authToken) return null
  try {
    const payload = JSON.parse(atob(authToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return { email: payload.email, name: payload.name }
  } catch {
    return null
  }
}

async function neonAuthCall(path: string, body: unknown) {
  await fetchAuthConfig()
  const res = await fetch(`${NEON_AUTH_BASE_URL}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    credentials: 'include', body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || 'Request failed')
  return data
}

export const signUp = (email: string, password: string, name: string) => neonAuthCall('/sign-up/email', { email, password, name })
export const signIn = (email: string, password: string) => neonAuthCall('/sign-in/email', { email, password })
export async function signInWithGoogle() {
  const data = await neonAuthCall('/sign-in/social', { provider: 'google', callbackURL: window.location.origin + '/' })
  if (data.url) window.location.href = data.url
}
export async function signOut() {
  try { await neonAuthCall('/sign-out', {}) } catch { /* clearing local state either way */ }
  authToken = null
  window.location.reload()
}

// ------------------------------------------------------------------ api ----

let currentProjectId: number | null = null
export const setProject = (id: number | null) => { currentProjectId = id }
export const getProject = () => currentProjectId

export class ApiError extends Error {
  status: number
  data: any
  constructor(status: number, message: string, data?: any) {
    super(message)
    this.status = status
    this.data = data
  }
}

async function headers(extra: Record<string, string> = {}) {
  const h: Record<string, string> = { ...extra }
  if (currentProjectId != null) h['X-Project-Id'] = String(currentProjectId)
  const token = await getAuthToken()
  if (token) h['Authorization'] = `Bearer ${token}`
  else if (!devMode) throw new ApiError(401, 'Not signed in')
  return h
}

export async function authedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const h = await headers((init.headers as Record<string, string>) || {})
  let res = await fetch(url, { ...init, headers: h })
  if (res.status === 401 && !devMode) {
    const t = await refreshAuthToken()
    if (!t) throw new ApiError(401, 'Session expired - sign in again.')
    res = await fetch(url, { ...init, headers: { ...h, Authorization: `Bearer ${t}` } })
  }
  return res
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const init: RequestInit = { method: opts.method || 'GET' }
  const h: Record<string, string> = {}
  if (opts.body !== undefined) {
    init.body = JSON.stringify(opts.body)
    h['Content-Type'] = 'application/json'
  }
  init.headers = h
  const res = await authedFetch(path, init)
  const text = await res.text()
  let data: any = null
  try { data = text ? JSON.parse(text) : null } catch {
    throw new ApiError(res.status, res.status === 404
      ? `This server build has no ${path} route. Restart the app.`
      : `Server returned ${res.status}.`)
  }
  if (!res.ok) throw new ApiError(res.status, (data && (data.error || data.message)) || `Request failed (${res.status})`, data)
  return data as T
}

/** POST one agent turn and feed each SSE event to onEvent. Resolves when the stream ends. */
export async function streamTurn(
  threadId: number,
  text: string,
  context: Record<string, unknown> | null,
  onEvent: (e: AgentEvent) => void,
  signal?: AbortSignal,
) {
  const res = await authedFetch(`/api/agent/threads/${threadId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, context }),
    signal,
  })
  if (!res.ok || !res.body) {
    let msg = `Request failed (${res.status})`
    try { msg = (await res.json()).error || msg } catch { /* keep */ }
    onEvent({ type: 'error', text: msg })
    onEvent({ type: 'end' })
    return
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let idx: number
    while ((idx = buffer.indexOf('\n\n')) >= 0) {
      const chunk = buffer.slice(0, idx)
      buffer = buffer.slice(idx + 2)
      for (const line of chunk.split('\n')) {
        if (!line.startsWith('data:')) continue
        try { onEvent(JSON.parse(line.slice(5).trim())) } catch { /* skip malformed */ }
      }
    }
  }
  onEvent({ type: 'end' })
}

export const REEL_URL_RE = /https?:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:reel|reels|p|tv)\/[A-Za-z0-9_-]+\/?[^\s)]*/g

export function extractReelUrls(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(REEL_URL_RE)) {
    const u = m[0].replace(/[),.]+$/, '')
    if (!out.includes(u)) out.push(u)
  }
  return out
}
