/**
 * Control.vue 配方状态 / 双人审批 / 角色门禁 契约测试
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { describeBypassResult, normalizeRecipeStatus } from '@/utils/controlStatus'

const REPO = process.cwd()
const CONTROL_VUE = fs.readFileSync(path.join(REPO, 'src', 'views', 'Control.vue'), 'utf8')
const MAIN_LAYOUT = fs.readFileSync(path.join(REPO, 'src', 'components', 'MainLayout.vue'), 'utf8')

describe('controlStatus 纯函数契约', () => {
  it('normalizeRecipeStatus 兼容后端 is_running / total_phases / elapsed 字段', () => {
    const out = normalizeRecipeStatus({
      is_running: true,
      recipe: '发酵配方',
      phase: '升温',
      phase_index: 1,
      total_phases: 4,
      elapsed: 12.6,
    })
    expect(out).toMatchObject({
      running: true,
      recipe: '发酵配方',
      phase: '升温',
      phase_index: 1,
      total_phases: 4,
      elapsed: 12.6,
    })
  })

  it('normalizeRecipeStatus 也兼容 running / phase_count / elapsed_seconds 并识别未运行态', () => {
    expect(normalizeRecipeStatus({ running: false, is_running: false })).toEqual({ running: false })
    const out = normalizeRecipeStatus({ running: true, phase_count: 3, elapsed_seconds: 9.2 })
    expect(out).toMatchObject({ running: true, total_phases: 3, elapsed: 9.2 })
  })

  it('describeBypassResult 在 applied === false 时绝不返回 success（防双人审批假成功）', () => {
    const res = describeBypassResult({
      success: true,
      applied: false,
      request_id: 'ab12cd34',
      message: '已提交审批',
    })
    expect(res.applied).toBe(false)
    expect(res.level).toBe('info')
    expect(res.message).toBe('已提交审批')
  })

  it('describeBypassResult 在立即生效时返回 success', () => {
    const res = describeBypassResult({ success: true })
    expect(res.applied).toBe(true)
    expect(res.level).toBe('success')
  })
})

describe('Control.vue 静态源码契约', () => {
  it('showActionError 参数顺序正确（操作名在前，异常对象在后）', () => {
    expect(CONTROL_VUE).not.toMatch(/showActionError\s*\(\s*e\s*,/)
    expect(CONTROL_VUE).toContain("showActionError('启动配方', e)")
    expect(CONTROL_VUE).toContain("showActionError('停止配方', e)")
  })

  it('接入双人旁路审批与待审批列表，且菜单对 operator 可见急停', () => {
    expect(CONTROL_VUE).toContain('getPendingBypasses')
    expect(CONTROL_VUE).toContain('approveBypass')
    expect(CONTROL_VUE).toContain('rejectBypass')
    expect(MAIN_LAYOUT).toMatch(/index="\/control"[^>]*operator/)
  })
})
