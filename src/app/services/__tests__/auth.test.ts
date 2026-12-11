import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { http, HttpResponse } from 'msw'
import { server } from '../../../test/mocks/server'
import { AuthService } from '../auth'

const API = '*' // wildcard host — matches whatever VITE_API_URL is in the env

describe('AuthService - token storage', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('setToken with remember stores token in localStorage', () => {
    AuthService.setToken('my-jwt-token', true)
    expect(localStorage.getItem('acs_token')).toBe('my-jwt-token')
  })

  it('getToken returns stored token', () => {
    localStorage.setItem('acs_token', 'stored-token')
    expect(AuthService.getToken()).toBe('stored-token')
  })

  it('getToken returns null when nothing stored', () => {
    expect(AuthService.getToken()).toBeNull()
  })

  it('removeToken clears the token from both stores and the old remember-me flag', () => {
    localStorage.setItem('acs_token', 'x')
    sessionStorage.setItem('acs_token', 'x')
    localStorage.setItem('acs_remember', 'y')
    AuthService.removeToken()
    expect(localStorage.getItem('acs_token')).toBeNull()
    expect(sessionStorage.getItem('acs_token')).toBeNull()
    expect(localStorage.getItem('acs_remember')).toBeNull()
  })

  it('isAuthenticated reflects token presence', () => {
    expect(AuthService.isAuthenticated()).toBe(false)
    AuthService.setToken('token', false)
    expect(AuthService.isAuthenticated()).toBe(true)
  })
})

describe('AuthService.login', () => {
  beforeEach(() => {
    localStorage.removeItem('acs_token')
    localStorage.removeItem('acs_remember')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns successful auth response on valid credentials', async () => {
    server.use(
      http.post(`${API}/api/auth/signin`, () =>
        HttpResponse.json({
          success: true,
          message: 'Login successful',
          data: {
            user: {
              id: 'user1',
              name: 'Test',
              email: 'test@test.com',
              verified: true,
            },
            token: 'fake-jwt',
            permissions: ['*'],
          },
        })
      )
    )

    const result = await AuthService.login({
      email: 'test@test.com',
      password: 'pass1234',
    })

    expect(result.success).toBe(true)
    expect(result.data?.token).toBe('fake-jwt')
    expect(result.data?.user.email).toBe('test@test.com')
  })

  it('returns error response on bad credentials', async () => {
    server.use(
      http.post(`${API}/api/auth/signin`, () =>
        HttpResponse.json(
          {
            success: false,
            message: 'Invalid credentials',
            err: 'Incorrect password',
          },
          { status: 401 }
        )
      )
    )

    const result = await AuthService.login({
      email: 'wrong@test.com',
      password: 'bad',
    })

    expect(result.success).toBe(false)
    // AuthService puts the err field into message on error responses
    expect(result.message).toMatch(/Incorrect password|Invalid credentials/i)
  })
})

// Signs in through the real login() against a mocked API that hands out `token`.
async function signIn(token: string, rememberMe: boolean) {
  server.use(
    http.post(`${API}/api/auth/signin`, () =>
      HttpResponse.json({
        success: true,
        message: 'Login successful',
        data: { user: { id: 'u1', name: 'T', email: 't@test.invalid', verified: true }, token },
      })
    )
  )
  const result = await AuthService.login({ email: 't@test.invalid', password: 'x', rememberMe })
  expect(result.success).toBe(true)
}

describe('AuthService - remember me decides where the token lives', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('remember me off: the token lasts only for the browser session', async () => {
    await signIn('session-jwt', false)

    expect(localStorage.getItem('acs_token')).toBeNull()
    expect(sessionStorage.getItem('acs_token')).toBe('session-jwt')
    expect(AuthService.getToken()).toBe('session-jwt')
  })

  it('remember me on: the token survives closing the browser', async () => {
    await signIn('kept-jwt', true)

    expect(localStorage.getItem('acs_token')).toBe('kept-jwt')
    expect(sessionStorage.getItem('acs_token')).toBeNull()
    expect(AuthService.getToken()).toBe('kept-jwt')
  })

  it('signing in again without remember me drops the remembered token', async () => {
    await signIn('old-kept-jwt', true)
    await signIn('new-session-jwt', false)

    expect(localStorage.getItem('acs_token')).toBeNull()
    expect(AuthService.getToken()).toBe('new-session-jwt')
  })

  it('a token saved before this change (in localStorage) still signs the user in', () => {
    localStorage.setItem('acs_token', 'pre-deploy-jwt')
    expect(AuthService.getToken()).toBe('pre-deploy-jwt')
    expect(AuthService.isAuthenticated()).toBe(true)
  })
})

describe('AuthService.logout', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([false, true])('tells the API to revoke the token (remember me %s)', async (rememberMe) => {
    await signIn('live-jwt', rememberMe)
    const revoked: (string | null)[] = []
    server.use(
      http.post(`${API}/api/auth/logout`, ({ request }) => {
        revoked.push(request.headers.get('Authorization'))
        return HttpResponse.json({ success: true, message: 'Logged out successfully' })
      })
    )
    const onLogout = vi.fn()
    window.addEventListener('logout', onLogout)

    await AuthService.logout()
    window.removeEventListener('logout', onLogout)

    expect(revoked).toEqual(['Bearer live-jwt'])
    expect(AuthService.getToken()).toBeNull()
    expect(localStorage.getItem('acs_token')).toBeNull()
    expect(sessionStorage.getItem('acs_token')).toBeNull()
    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('still signs out on this device when the API cannot be reached', async () => {
    await signIn('live-jwt', true)
    server.use(http.post(`${API}/api/auth/logout`, () => HttpResponse.error()))
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    await expect(AuthService.logout()).resolves.toBeUndefined()

    expect(AuthService.getToken()).toBeNull()
    expect(localStorage.getItem('acs_token')).toBeNull()
  })
})
