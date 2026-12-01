<template>
  <div class="login-page">
    <main class="login-card" :class="editionCardClass">
      <!-- 品牌区 -->
      <header class="login-brand">
        <span class="login-logo" aria-hidden="true">
          <el-icon :size="30"><Monitor /></el-icon>
        </span>
        <div class="login-title-row">
          <h1 class="login-title">SmartSCADA</h1>
          <span v-if="editionLabel" class="edition-pill" :class="editionPillClass">
            {{ editionLabel }}
          </span>
        </div>
        <p class="login-subtitle">{{ editionSubtitle }}</p>
      </header>

      <!-- 真实版安全提示 -->
      <div v-if="appStore.isRealEdition" class="security-note" role="note">
        <el-icon class="security-note__icon" :size="16"><Lock /></el-icon>
        <span>真实版首次登录须修改初始密码后方可进入系统</span>
      </div>

      <!-- 表单区 -->
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-position="top"
        @submit.prevent="handleLogin"
        class="login-form"
      >
        <el-form-item prop="username" label="用户名">
          <el-input
            v-model="form.username"
            placeholder="请输入用户名"
            :prefix-icon="User"
            size="large"
            autocomplete="username"
            autofocus
          />
        </el-form-item>

        <el-form-item prop="password" label="密码">
          <el-input
            v-model="form.password"
            type="password"
            placeholder="请输入密码"
            :prefix-icon="Lock"
            size="large"
            show-password
            autocomplete="current-password"
          />
        </el-form-item>

        <p v-if="errorMsg" class="login-error" role="alert">{{ errorMsg }}</p>

        <el-form-item class="login-submit">
          <el-button
            type="primary"
            native-type="submit"
            size="large"
            :loading="loading"
            class="login-btn"
          >
            {{ loading ? '登录中...' : '登 录' }}
          </el-button>
        </el-form-item>
      </el-form>

      <!-- 页脚区 -->
      <footer class="login-footer">
        <div class="footer-info">
          <el-icon :size="14"><Monitor /></el-icon>
          <span>SmartSCADA {{ appVersion }}</span>
        </div>
        <div v-if="isDev && !appStore.isRealEdition" class="footer-hint">默认账号: admin / admin123</div>
      </footer>
    </main>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watchEffect } from 'vue'
import { useRouter } from 'vue-router'
import { User, Lock } from '@element-plus/icons-vue'
import { ElMessage, type FormInstance } from 'element-plus'
import { systemApi } from '@/api/system'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'

const isDev = import.meta.env.DEV
const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'v1.0.0'

const router = useRouter()
const authStore = useAuthStore()
const appStore = useAppStore()
const formRef = ref<FormInstance>()
const loading = ref(false)
const errorMsg = ref('')

const form = reactive({
  username: '',
  password: '',
})

const editionLabel = computed(() => {
  if (appStore.isSimulatorEdition) return '模拟版'
  if (appStore.isRealEdition) return '真实版'
  return ''
})

const editionPillClass = computed(() => {
  if (appStore.isSimulatorEdition) return 'edition-pill--simulator'
  if (appStore.isRealEdition) return 'edition-pill--real'
  return ''
})

const editionCardClass = computed(() => {
  if (appStore.isSimulatorEdition) return 'login-card--simulator'
  if (appStore.isRealEdition) return 'login-card--real'
  return ''
})

const editionSubtitle = computed(() => {
  if (appStore.isSimulatorEdition) return '工业数据采集与监控系统 · 仿真运行环境'
  if (appStore.isRealEdition) return '工业数据采集与监控系统 · 现场生产环境'
  return '工业数据采集与监控系统'
})

watchEffect(() => {
  const suffix = editionLabel.value ? ` ${editionLabel.value}` : ''
  document.title = `SmartSCADA${suffix} - 登录`
})

onMounted(() => {
  // 优先读取 Electron 注入的 window.__SCADA_EDITION__；未注入时静默从健康接口同步版本形态
  if (typeof window !== 'undefined' && window.__SCADA_EDITION__) {
    appStore.applyEdition(window.__SCADA_EDITION__)
  } else {
    systemApi.getHealth(true)
      .then((h) => {
        if (h?.edition) appStore.applyEdition(h.edition, h.edition_locked)
      })
      .catch(() => { /* 登录页背景探测失败不弹错误 */ })
  }
})

const rules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    // 登录时不校验密码复杂度，复杂度规则仅在注册/改密时强制
  ],
}

async function handleLogin() {
  if (loading.value) return
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return

  loading.value = true
  errorMsg.value = ''
  try {
    const data = await authStore.login(form.username.trim(), form.password)
    if (!data) {
      errorMsg.value = '登录响应异常，请稍后重试'
      ElMessage.error('登录响应异常')
      return
    }
    if (data.edition) {
      appStore.applyEdition(data.edition)
    }
    if (data.success) {
      // 检查是否需要强制改密
      if (data.must_change_password) {
        localStorage.setItem('scada_must_change_password', 'true')
        ElMessage.warning('首次登录请修改密码')
        router.push('/force-change-password')
      } else {
        // 清除可能残留的强制改密标志
        localStorage.removeItem('scada_must_change_password')
        ElMessage.success('登录成功')
        const redirect = router.currentRoute.value.query.redirect as string
        const safeRedirect = redirect && redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/dashboard'
        router.push(safeRedirect)
      }
    } else {
      errorMsg.value = '登录失败，请检查用户名和密码'
      ElMessage.error('登录失败')
    }
  } catch (err: any) {
    // 429 是登录限流（连续输错密码 / 多人同时登录 / 刚跑过自动化脚本都会触发）。
    // 后端返回的是英文 "Rate limit exceeded"，直接甩给用户看不懂，也不知道要等多久 ——
    // 这里是登录页，必须说清「等几秒」，否则用户会以为密码错了或软件坏了。
    const status = err?.response?.status
    const data = err?.response?.data || {}
    if (status === 429) {
      const sec = Number(data.retry_after)
      const msg = Number.isFinite(sec) && sec > 0
        ? `登录过于频繁，请 ${Math.ceil(sec)} 秒后再试`
        : '登录过于频繁，请约 1 分钟后重试'
      errorMsg.value = msg
      ElMessage.warning(msg)
      return
    }
    const msg = data.message || data.error || '登录失败，请检查用户名和密码'
    errorMsg.value = msg
    ElMessage.error(msg)
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-6);
  background: var(--bg-page);
  color: var(--text-primary);
}

.login-card {
  width: 100%;
  max-width: 420px;
  padding: var(--space-8) var(--space-6) var(--space-6);
  background: var(--bg-surface);
  border: 1px solid var(--border-base);
  border-top: 3px solid var(--color-brand);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
}

.login-card--simulator {
  border-top-color: var(--color-warning);
}

.login-card--real {
  border-top-color: var(--color-success);
}

/* ===== 品牌区 ===== */
.login-brand {
  text-align: center;
  margin-bottom: var(--space-6);
}

.login-logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 60px;
  height: 60px;
  margin-bottom: var(--space-3);
  border-radius: var(--radius-lg);
  background: var(--color-brand-soft);
  color: var(--color-brand);
  border: 1px solid var(--border-base);
}

.login-title-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-bottom: var(--space-2);
}

.login-title {
  margin: 0;
  font-size: var(--font-2xl);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.02em;
  color: var(--text-primary);
}

.edition-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 10px;
  border-radius: var(--radius-pill);
  font-size: var(--font-xs);
  font-weight: var(--weight-semibold);
  line-height: 1.6;
}

.edition-pill--simulator {
  background: var(--color-warning-soft);
  color: var(--color-warning);
  border: 1px solid var(--color-warning);
}

.edition-pill--real {
  background: var(--color-success-soft);
  color: var(--color-success);
  border: 1px solid var(--color-success);
}

.login-subtitle {
  margin: 0;
  font-size: var(--font-sm);
  color: var(--text-muted);
}

/* ===== 真实版安全提示 ===== */
.security-note {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-5);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-brand-soft);
  border: 1px solid var(--border-base);
  color: var(--color-brand-strong);
  font-size: var(--font-xs);
  line-height: var(--leading-base);
}

.security-note__icon {
  flex: none;
  color: var(--color-brand);
}

/* ===== 表单区 ===== */
.login-form :deep(.el-form-item) {
  margin-bottom: var(--space-5);
}

.login-form :deep(.el-form-item__label) {
  font-size: var(--font-sm);
  font-weight: var(--weight-medium);
  color: var(--text-secondary);
  padding-bottom: var(--space-2);
  line-height: var(--leading-tight);
}

.login-form :deep(.el-input__wrapper) {
  border-radius: var(--radius-md);
  padding: 4px 14px;
  background: var(--bg-surface);
  box-shadow: 0 0 0 1px var(--border-strong) inset;
}

.login-form :deep(.el-input__wrapper:hover) {
  box-shadow: 0 0 0 1px var(--color-brand) inset;
}

.login-form :deep(.el-input__wrapper.is-focus) {
  box-shadow: 0 0 0 2px var(--color-brand) inset;
}

.login-form :deep(.el-input__inner) {
  height: 46px;
  font-size: var(--font-base);
  color: var(--text-primary);
}

.login-form :deep(.el-input__inner::placeholder) {
  color: var(--text-disabled);
}

/* 校验错误：更明确的危险色与字号 */
.login-form :deep(.el-form-item__error) {
  font-size: var(--font-xs);
  color: var(--color-danger);
  padding-top: var(--space-1);
}

.login-error {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0 0 var(--space-4);
  padding: var(--space-3);
  font-size: var(--font-sm);
  line-height: var(--leading-base);
  color: var(--color-danger);
  background: var(--color-danger-soft);
  border: 1px solid var(--color-danger);
  border-radius: var(--radius-md);
}

.login-submit { margin-bottom: var(--space-2); }

.login-submit :deep(.el-form-item__content) { display: block; }

.login-btn {
  width: 100%;
  height: 46px;
  font-size: var(--font-lg);
  font-weight: var(--weight-semibold);
  border-radius: var(--radius-md);
  letter-spacing: 0.2em;
}

/* ===== 页脚区 ===== */
.login-footer {
  margin-top: var(--space-5);
  padding-top: var(--space-4);
  border-top: 1px solid var(--border-base);
  text-align: center;
}

.footer-info {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  color: var(--text-muted);
  font-size: var(--font-sm);
}

.footer-hint {
  margin-top: var(--space-2);
  color: var(--text-muted);
  font-size: var(--font-xs);
  font-family: var(--font-mono);
}
</style>
