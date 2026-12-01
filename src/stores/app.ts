import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { systemApi, type ScadaEdition, type SystemStatus } from '@/api/system'
import { logLoadError } from '@/utils/error'

function normalizeEdition(raw: unknown): ScadaEdition | null {
  return raw === 'simulator' || raw === 'real' || raw === 'standard' ? raw : null
}

function readInitialEdition(): ScadaEdition {
  if (typeof window === 'undefined') return 'standard'
  return normalizeEdition(window.__SCADA_EDITION__) ?? 'standard'
}

export const useAppStore = defineStore('app', () => {
  const initialEdition = readInitialEdition()
  const sidebarCollapsed = ref(false)
  const systemStatus = ref<SystemStatus | null>(null)
  const simulationMode = ref(initialEdition === 'simulator')
  const edition = ref<ScadaEdition>(initialEdition)
  const editionLocked = ref(initialEdition === 'simulator' || initialEdition === 'real')
  const isSimulatorEdition = computed(() => edition.value === 'simulator')
  const isRealEdition = computed(() => edition.value === 'real')
  const activeAlarmCount = ref(0)
  const backendOnline = ref(true)
  const backendFirstCheck = ref(false)
  const connectionRetries = ref(0)
  // 请求序号：丢弃乱序返回的过期响应，避免旧的 systemStatus/activeAlarmCount 覆盖新值
  let statusRequestSeq = 0

  function toggleSidebar() {
    sidebarCollapsed.value = !sidebarCollapsed.value
  }

  function applyEdition(nextEdition: unknown, locked?: boolean) {
    const normalized = normalizeEdition(nextEdition)
    if (normalized) {
      edition.value = normalized
      if (normalized === 'simulator') simulationMode.value = true
    }
    if (typeof locked === 'boolean') {
      editionLocked.value = locked
    }
  }

  async function fetchSystemStatus() {
    const seq = ++statusRequestSeq
    try {
      const status = await systemApi.getStatus()
      if (seq !== statusRequestSeq) return
      systemStatus.value = status
      simulationMode.value = !!status?.simulation_mode
      applyEdition(status?.edition, status?.edition_locked)
      activeAlarmCount.value = status?.alarms?.total_active_alarms ?? 0
      backendOnline.value = true
      backendFirstCheck.value = true
      connectionRetries.value = 0
    } catch (e: any) {
      if (seq !== statusRequestSeq) return
      connectionRetries.value++
      backendOnline.value = false
      logLoadError('系统状态', e)
      if (connectionRetries.value > 2) {
        backendFirstCheck.value = true
      }
    }
  }

  async function fetchSimulationMode() {
    try {
      const data = await systemApi.getSimulationMode()
      simulationMode.value = data.simulation_mode
      const locked = typeof data.edition_locked === 'boolean'
        ? data.edition_locked
        : (typeof data.can_switch === 'boolean' ? !data.can_switch : undefined)
      applyEdition(data.edition, locked)
      backendOnline.value = true
    } catch (e: any) {
      backendOnline.value = false
      logLoadError('模拟模式', e)
    }
  }

  return {
    sidebarCollapsed,
    systemStatus,
    simulationMode,
    edition,
    editionLocked,
    isSimulatorEdition,
    isRealEdition,
    activeAlarmCount,
    backendOnline,
    backendFirstCheck,
    connectionRetries,
    toggleSidebar,
    applyEdition,
    fetchSystemStatus,
    fetchSimulationMode,
  }
})
