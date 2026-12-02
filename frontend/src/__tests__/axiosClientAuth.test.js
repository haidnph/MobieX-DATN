import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import axiosClient from '../api/axiosClient'
import storage from '../utils/storage'

describe('Axios authentication error handling', () => {
  let originalAdapter

  beforeEach(() => {
    originalAdapter = axiosClient.defaults.adapter
    storage.set('token', 'existing-session-token')
  })

  afterEach(() => {
    axiosClient.defaults.adapter = originalAdapter
    storage.clear()
  })

  it('keeps the existing session and reports invalid credentials on login 401', async () => {
    axiosClient.defaults.adapter = async (config) => {
      const response = {
        config,
        data: { message: 'The provided credentials are incorrect.' },
        headers: {},
        status: 401,
        statusText: 'Unauthorized',
      }
      throw { config, response }
    }

    await expect(axiosClient.post('/auth/login', {
      email: 'customer@example.test',
      password: 'incorrect',
    })).rejects.toMatchObject({
      message: 'Email hoặc mật khẩu không chính xác.',
      status: 401,
    })

    expect(storage.get('token')).toBe('existing-session-token')
  })

  it('clears the session when a protected API request returns 401', async () => {
    axiosClient.defaults.adapter = async (config) => {
      const response = {
        config,
        data: { message: 'Unauthenticated.' },
        headers: {},
        status: 401,
        statusText: 'Unauthorized',
      }
      throw { config, response }
    }

    await expect(axiosClient.get('/me')).rejects.toMatchObject({
      message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
    })

    expect(storage.get('token')).toBeNull()
  })

  it('clears session and stores lock notice when an authenticated API returns 403 ACCOUNT_LOCKED', async () => {
    const dispatchedEvents = []
    const originalWindow = globalThis.window
    globalThis.window = {
      location: { pathname: '/orders', href: '/orders' },
      dispatchEvent: (event) => dispatchedEvents.push(event),
    }
    globalThis.CustomEvent =
      globalThis.CustomEvent ||
      class {
        constructor(type, init) {
          this.type = type
          this.detail = init?.detail
        }
      }

    try {
      axiosClient.defaults.adapter = async (config) => {
        const response = {
          config,
          data: {
            message: 'This account is inactive.',
            code: 'ACCOUNT_LOCKED',
            reason: 'Vi phạm chính sách đơn hàng',
          },
          headers: {},
          status: 403,
          statusText: 'Forbidden',
        }
        throw { config, response }
      }

      await expect(axiosClient.get('/me')).rejects.toMatchObject({
        status: 403,
        code: 'ACCOUNT_LOCKED',
      })

      expect(storage.get('token')).toBeNull()
      expect(storage.get('auth_lock_notice')).toContain('Vi phạm chính sách đơn hàng')
      expect(dispatchedEvents[0]?.type).toBe('mobiex:account-locked')
      expect(dispatchedEvents[0]?.detail?.reason).toBe('Vi phạm chính sách đơn hàng')
      expect(globalThis.window.location.href).toBe('/login')
    } finally {
      globalThis.window = originalWindow
    }
  })

  it('reports lock reason on login 403 ACCOUNT_LOCKED without forcing redirect notice', async () => {
    axiosClient.defaults.adapter = async (config) => {
      const response = {
        config,
        data: {
          message: 'Tài khoản của bạn đã bị khóa: Spam đơn',
          code: 'ACCOUNT_LOCKED',
          reason: 'Spam đơn',
        },
        headers: {},
        status: 403,
        statusText: 'Forbidden',
      }
      throw { config, response }
    }

    await expect(
      axiosClient.post('/auth/login', {
        email: 'locked@example.test',
        password: 'Password123!',
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'ACCOUNT_LOCKED',
      message: 'Tài khoản của bạn đã bị khóa: Spam đơn',
    })

    expect(storage.get('auth_lock_notice')).toBeNull()
  })
})
