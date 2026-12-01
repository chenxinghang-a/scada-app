/**
 * src/stores/app.ts 测试：版本形态（simulator / real / standard）与状态同步契约
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const H = vi.hoisted(() => ({
  getStatus: vi.fn(),
  getSimulationMode: vi.fn(),
  logLoadError: vi.fn(),
}))

vi.mock('@/api/system', () => ({
  systemApi: {
    getStatus: H.getStatus,
    getSimulationMode: H.getSimulationMode,
  },
}))

vi.mock('@/utils/error', () => ({
  logLoadError: H.logLoadError,
}))

import { useAppStore } from '@/stores/app'

beforeEach(() => {
  vi.clearAllMocks()
  delete (window as any).__SCADA_EDITION__
  setActivePinia(createPinia())
})

afterEach(() => {
  delete (window as any).__SCADA_EDITION__
})

describe('useAppStore 版本形态感知', () => {
  it('window.__SCADA_EDITION__ 为 simulator 时初始化为模拟版且锁定', () => {
    ;(window as any).__SCADA_EDITION__ = 'simulator'
    const store = useAppStore()

    expect(store.edition).toBe('simulator')
    expect(store.isSimulatorEdition).toBe(true)
    expect(store.isRealEdition).toBe(false)
    expect(store.editionLocked).toBe(true)
    expect(store.simulationMode).toBe(true)
  })

  it('window.__SCADA_EDITION__ 为 real 时初始化为真实版且锁定', () => {
    ;(window as any).__SCADA_EDITION__ = 'real'
    const store = useAppStore()

    expect(store.edition).toBe('real')
    expect(store.isRealEdition).toBe(true)
    expect(store.isSimulatorEdition).toBe(false)
    expect(store.editionLocked).toBe(true)
    expect(store.simulationMode).toBe(false)
  })

  it('未注入 window.__SCADA_EDITION__ 时默认为 standard 且不锁定', () => {
    const store = useAppStore()

    expect(store.edition).toBe('standard')
    expect(store.isSimulatorEdition).toBe(false)
    expect(store.isRealEdition).toBe(false)
    expect(store.editionLocked).toBe(false)
  })

  it('fetchSystemStatus 从后端同步 edition 与 edition_locked', async () => {
    H.getStatus.mockResolvedValue({
      version: '1.3.1091',
      devices: [],
      alarms: { total_active_alarms: 3, by_level: {}, by_device: {}, total_rules: 0, enabled_rules: 0 },
      collector: {
        running: true, queue_size: 0, total_collections: 0, successful_collections: 0,
        failed_collections: 0, last_collection_time: null, dropped_items: 0,
        requeued_db_retry: 0, dropped_db_retry: 0, requeue_full_db_retry: 0, protocols_active: {},
      },
      uptime_seconds: 10,
      simulation_mode: false,
      edition: 'real',
      edition_locked: true,
      database: {
        realtime_records: 0, history_records: 0, alarm_records: 0,
        unacknowledged_alarms: 0, archive_records: 0, total_records: 0,
      },
      start_time: null,
    })

    const store = useAppStore()
    await store.fetchSystemStatus()

    expect(store.edition).toBe('real')
    expect(store.isRealEdition).toBe(true)
    expect(store.editionLocked).toBe(true)
    expect(store.activeAlarmCount).toBe(3)
    expect(store.backendOnline).toBe(true)
  })

  it('fetchSimulationMode 从 can_switch=false 推断 editionLocked=true', async () => {
    H.getSimulationMode.mockResolvedValue({
      simulation_mode: true,
      edition: 'simulator',
      can_switch: false,
    })

    const store = useAppStore()
    await store.fetchSimulationMode()

    expect(store.edition).toBe('simulator')
    expect(store.isSimulatorEdition).toBe(true)
    expect(store.editionLocked).toBe(true)
    expect(store.simulationMode).toBe(true)
  })
})
