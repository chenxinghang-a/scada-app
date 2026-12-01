/**
 * Devices.vue & Config.vue S4b 契约回归测试
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

const REPO = process.cwd()
const DEVICES_VUE = fs.readFileSync(path.join(REPO, 'src', 'views', 'Devices.vue'), 'utf8')
const CONFIG_VUE = fs.readFileSync(path.join(REPO, 'src', 'views', 'Config.vue'), 'utf8')
const MAIN_LAYOUT = fs.readFileSync(path.join(REPO, 'src', 'components', 'MainLayout.vue'), 'utf8')
const LOGIN_VUE = fs.readFileSync(path.join(REPO, 'src', 'views', 'Login.vue'), 'utf8')
const FORCE_PWD_VUE = fs.readFileSync(path.join(REPO, 'src', 'views', 'ForceChangePassword.vue'), 'utf8')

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

  it('模拟版具备设备隔离提示与真实硬件编辑锁定', () => {
    expect(DEVICES_VUE).toContain('isSimulatorEdition')
    expect(DEVICES_VUE).toContain('lockHardwareEdit')
    expect(DEVICES_VUE).toContain('SmartSCADA-Real')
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

  it('版本锁定时禁用运行模式热切换并展示说明', () => {
    expect(CONFIG_VUE).toContain('appStore.editionLocked')
    expect(CONFIG_VUE).toContain('不支持热切换')
  })
})

describe('版本隔离与强制改密界面契约', () => {
  it('MainLayout 展示版本形态与运行模式胶囊', () => {
    expect(MAIN_LAYOUT).toContain('模拟版 · 仿真运行')
    expect(MAIN_LAYOUT).toContain('真实版 · 现场采集')
  })

  it('Login 与 ForceChangePassword 具备版本提示与退出返回登录出口', () => {
    expect(LOGIN_VUE).toContain('真实版首次登录须修改初始密码后方可进入系统')
    expect(FORCE_PWD_VUE).toContain('退出返回登录')
    expect(FORCE_PWD_VUE).toContain('currentUsername')
  })
})
