import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { authApi, type UserInfo } from '@/api/auth'
import { resetCsrfToken } from '@/api/request'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<UserInfo | null>(null)
  const token = ref<string | null>(localStorage.getItem('auth_token'))
  const refreshToken = ref<string | null>(localStorage.getItem('scada_refresh_token'))

  const isLoggedIn = computed(() => !!token.value)
  const isAdmin = computed(() => user.value?.role === 'admin')
  const isEngineer = computed(() => user.value?.role === 'engineer' || isAdmin.value)
  const displayName = computed(() => user.value?.display_name || user.value?.username || '用户')
  const roleName = computed(() => {
    const roles: Record<string, string> = {
      admin: '管理员',
      engineer: '工程师',
      operator: '操作员',
      viewer: '观察者',
    }
    return roles[user.value?.role || ''] || user.value?.role || '-'
  })

  async function login(username: string, password: string) {
    const data = await authApi.login({ username, password })
    if (!data) throw new Error('登录响应为空')
    if (data.success) {
      token.value = data.token
      refreshToken.value = data.refresh_token
      user.value = data.user
      localStorage.setItem('auth_token', data.token)
      if (data.refresh_token) localStorage.setItem('scada_refresh_token', data.refresh_token)
      else localStorage.removeItem('scada_refresh_token')
      localStorage.setItem('scada_user', JSON.stringify(data.user))
      // 首次登录/密码被重置：后端用 status='must_change_password' 表达（无 must_change_password 字段），
      // 这里归一化成布尔字段并写盘，供路由守卫的强制改密闸门使用
      const mustChange =
        data.must_change_password === true ||
        data.status === 'must_change_password' ||
        data.user?.must_change_password === true
      data.must_change_password = mustChange
      if (mustChange) localStorage.setItem('scada_must_change_password', 'true')
      else localStorage.removeItem('scada_must_change_password')
      // 清除上一个会话遗留的 CSRF token
      resetCsrfToken()
      // 设置cookie对齐原项目（httponly由后端设置，前端设置SameSite=Lax）
      document.cookie = `token=${encodeURIComponent(data.token)}; path=/; SameSite=Lax`
    }
    return data
  }

  async function verify() {
    if (!token.value) return false
    try {
      const data = await authApi.verify()
      if (data.valid) {
        user.value = data.user
        // 同步到 localStorage：路由守卫按 localStorage 的 scada_user 判角色，不同步会导致权限判断用旧角色
        localStorage.setItem('scada_user', JSON.stringify(data.user))
        // 同步强制改密标记：处于必须改密状态时保留标志位，交给路由/布局留在 /force-change-password，不误登出
        if (data.user?.must_change_password === true) {
          localStorage.setItem('scada_must_change_password', 'true')
        } else if (data.user?.must_change_password === false) {
          localStorage.removeItem('scada_must_change_password')
        }
        return true
      }
      // token 确实无效（服务端明确返回 invalid）
      await logout()
      return false
    } catch (err: any) {
      const status = err?.response?.status
      const code = err?.response?.data?.code
      if (status === 403 && code === 'MUST_CHANGE_PASSWORD') {
        localStorage.setItem('scada_must_change_password', 'true')
        return 'must_change_password' as any
      }
      if (status === 401 || status === 403) {
        await logout()
        return false
      }
      // 网络错误 / 后端不可达 → 保留 token，返回 'error' 区分于 'invalid'
      return 'error' as any
    }
  }

  async function logout() {
    // 调用后端API撤销token（原项目要求）
    try {
      if (token.value) {
        await authApi.logout()
      }
    } catch {
      // 即使后端调用失败，也要清除本地状态
    }
    token.value = null
    refreshToken.value = null
    user.value = null
    localStorage.removeItem('auth_token')
    localStorage.removeItem('scada_refresh_token')
    localStorage.removeItem('scada_user')
    localStorage.removeItem('scada_must_change_password')
    // 清除cookie（对齐原项目）
    document.cookie = 'token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT'
    // 清除 CSRF 缓存，避免登出后带着旧会话的 CSRF token 发请求
    resetCsrfToken()
  }

  // 从 localStorage 恢复用户信息
  const savedUser = localStorage.getItem('scada_user')
  if (savedUser) {
    try {
      const parsed = JSON.parse(savedUser)
      if (parsed && typeof parsed === 'object' && parsed.username) {
        user.value = parsed
      } else {
        // 数据结构异常，清除
        localStorage.removeItem('scada_user')
      }
    } catch {
      // JSON 解析失败，清除损坏数据
      localStorage.removeItem('scada_user')
    }
  }

  return {
    user,
    token,
    refreshToken,
    isLoggedIn,
    isAdmin,
    isEngineer,
    displayName,
    roleName,
    login,
    verify,
    logout,
  }
})
