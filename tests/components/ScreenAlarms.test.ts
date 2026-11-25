/**
 * Screen.vue & Alarms.vue 静态回归测试
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

const REPO = process.cwd()
const SCREEN_VUE = fs.readFileSync(path.join(REPO, 'src', 'views', 'Screen.vue'), 'utf8')
const ALARMS_VUE = fs.readFileSync(path.join(REPO, 'src', 'views', 'Alarms.vue'), 'utf8')

describe('Screen.vue & Alarms.vue 回归契约', () => {
  it('Screen.vue 读取后端 xbar_chart（同时兼容旧 xbar 别名）', () => {
    expect(SCREEN_VUE).toContain('xbar_chart')
  })

  it('Alarms.vue 确认单行报警直接传递 row 对象并检查 output_ok', () => {
    expect(ALARMS_VUE).toContain('@click="acknowledge(row)"')
    expect(ALARMS_VUE).toContain('output_ok === false')
  })
})
