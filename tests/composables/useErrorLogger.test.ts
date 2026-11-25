/**
 * src/composables/useErrorLogger.ts 认证/CSRF 头契约测试
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createMockAdapter } from '../helpers/mockAdapter'

vi.mock('element-plus', () => ({
  ElMessage: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

vi.mock('@/router', () => ({
  default: { currentRoute: { value: { path: '/dashboard', fullPath: '/dashboard' } }, push: vi.fn() },
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ user: { username: 'ops' } }),
}))

describe('useErrorLogger flushErrors', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.resetModules()
    localStorage.clear()
    fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('已登录时上报 /system/client-errors 携带 Bearer Authorization 头', async () => {
    localStorage.setItem('auth_token', 'tok-err-1')
    const { useErrorLogger } = await import('@/composables/useErrorLogger')
    const { reportError, flushErrors } = useErrorLogger()

    reportError(new Error('test failure'), 'Control')
    await flushErrors()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toMatch(/\/system\/client-errors$/)
    expect(init.method).toBe('POST')
    expect(init.keepalive).toBe(true)
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.headers.Authorization).toBe('Bearer tok-err-1')
  })

  it('未登录时先拉取并携带 X-CSRF-Token 头', async () => {
    const axios = (await import('axios')).default
    const mock = createMockAdapter()
    axios.defaults.adapter = mock.adapter
    mock.setHandler((cfg) =>
      cfg.url?.includes('csrf-token') ? { status: 200, data: { csrf_token: 'csrf-logger-xyz' } } : { status: 404, data: {} }
    )

    const { useErrorLogger } = await import('@/composables/useErrorLogger')
    const { reportError, flushErrors } = useErrorLogger()

    reportError(new Error('anon failure'), 'Login')
    await flushErrors()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, init] = fetchMock.mock.calls[0]
    expect(init.headers.Authorization).toBeUndefined()
    expect(init.headers['X-CSRF-Token']).toBe('csrf-logger-xyz')
  })
})
