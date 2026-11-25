/**
 * Control.vue 状态归一化辅助函数（纯函数，便于单测）。
 */

export interface NormalizedRecipeStatus {
  running: boolean
  recipe?: string
  phase?: string
  phase_index?: number
  total_phases?: number
  elapsed?: number
  duration?: number
  progress?: number
}

/**
 * 兼容后端 RecipeSimulator.get_status() 的字段命名：
 *   is_running / running, total_phases / phase_count, elapsed / elapsed_seconds
 */
export function normalizeRecipeStatus(raw: any): NormalizedRecipeStatus | null {
  if (!raw || typeof raw !== 'object') return null
  const running = Boolean(raw.running ?? raw.is_running)
  if (!running) return { running: false }
  const totalPhases = raw.total_phases ?? raw.phase_count
  const elapsed = raw.elapsed ?? raw.elapsed_seconds
  return {
    ...raw,
    running: true,
    total_phases: typeof totalPhases === 'number' ? totalPhases : undefined,
    elapsed: typeof elapsed === 'number' ? elapsed : undefined,
  }
}

export interface BypassNotice {
  applied: boolean
  level: 'info' | 'success'
  message: string
}

/**
 * 区分「联锁旁路立即生效」与「双人审批申请已提交（applied === false）」。
 */
export function describeBypassResult(res: any): BypassNotice {
  if (res?.applied === false) {
    return {
      applied: false,
      level: 'info',
      message: String(res?.message || '联锁旁路申请已提交，等待第二人批准'),
    }
  }
  return {
    applied: true,
    level: 'success',
    message: String(res?.message || '联锁已旁路'),
  }
}
