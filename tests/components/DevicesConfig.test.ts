/**
 * Devices.vue & Config.vue S4b 契约回归测试
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

const REPO = process.cwd()
const DEVICES_VUE = fs.readFileSync(path.join(REPO, 'src', 'views', 'Devices.vue'), 'utf8')
const CONFIG_VUE = fs.readFileSync(path.join(REPO, 'src', 'views', 'Config.vue'), 'utf8')

describe('Devices.vue 协议与字段契约', () => {
  it('支持全量协议表单字段与设备分类', () => {
    for (const token of [
      'device_category',
      'form.endpoint',
      'form.nodes',
      'form.topics',
      'form.base_url',
      'form.endpoints',
      'form.baudrate',
      'value="custom"',
      'value="uint32"',
      'value="float64"',
    ]) {
      expect(DEVICES_VUE).toContain(token)
    }
  })
})

describe('Config.vue 与后端可写口径对齐', () => {
  it('不再发送会被后端 400/忽略的字段和只读段保存请求', () => {
    expect(CONFIG_VUE).not.toContain('buzzer_enabled')
    expect(CONFIG_VUE).not.toContain('auto_silence_seconds')
    expect(CONFIG_VUE).not.toContain("saveConfig('alarm_escalation'")
    expect(CONFIG_VUE).not.toContain("saveConfig('archive'")
    expect(CONFIG_VUE).not.toContain("saveConfig('archive_trigger'")
    expect(CONFIG_VUE).not.toContain("saveConfig('logging'")
    expect(CONFIG_VUE).toContain('READONLY_SYSTEM_SECTIONS')
  })
})
