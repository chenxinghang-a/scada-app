<template>
  <!-- 大屏固定深色：局部 data-theme="dark" 让 design-tokens.css 的深色变量在本作用域生效，
       与全局主题无关，且不复制任何色值 -->
  <div class="screen-root" data-theme="dark">
    <!-- 顶部 KPI -->
    <header class="screen-topbar">
      <div class="topbar-title">
        <router-link to="/dashboard" class="topbar-back">← 返回</router-link>
        <span class="topbar-name">工业数据大屏</span>
      </div>
      <div class="topbar-kpi">
        <div class="screen-kpi">
          <span class="metric-label">设备在线</span>
          <span class="metric-value metric-value--lg">
            {{ kpi.online }}<span class="metric-unit">/{{ kpi.total }}</span>
          </span>
        </div>
        <div class="screen-kpi">
          <span class="metric-label">活动报警</span>
          <span class="metric-value metric-value--lg" :class="{ 'screen-kpi__val--alarm': kpi.alarms > 0 }">{{ kpi.alarms }}</span>
        </div>
        <div class="screen-kpi">
          <span class="metric-label">采集吞吐</span>
          <span class="metric-value metric-value--lg">{{ kpi.rate }}<span class="metric-unit">条/分</span></span>
        </div>
        <div class="screen-kpi">
          <span class="metric-label">数据质量</span>
          <span class="metric-value metric-value--lg">{{ kpi.quality }}<span class="metric-unit">%</span></span>
        </div>
        <div class="screen-kpi">
          <span class="metric-label">运行时间</span>
          <span class="metric-value metric-value--lg">{{ kpi.uptime }}</span>
        </div>
      </div>
      <div class="topbar-clock metric-value">{{ clock }}</div>
    </header>

    <!-- 三列栅格 -->
    <div class="screen-body">
      <!-- 左列 -->
      <div class="screen-col">
        <section class="panel screen-panel">
          <h3 class="screen-panel__title">设备状态分布</h3>
          <div ref="devicePieRef" class="chart-area"></div>
        </section>
        <section class="panel screen-panel">
          <h3 class="screen-panel__title">OEE 综合效率</h3>
          <div ref="oeeGaugeRef" class="chart-area"></div>
        </section>
        <section class="panel screen-panel">
          <h3 class="screen-panel__title">能源消耗趋势</h3>
          <div ref="energyBarRef" class="chart-area"></div>
        </section>
      </div>

      <!-- 中列 -->
      <div class="screen-col">
        <section class="panel screen-panel screen-panel--main">
          <h3 class="screen-panel__title">实时趋势</h3>
          <div ref="trendRef" class="chart-area"></div>
        </section>
        <section class="panel screen-panel">
          <h3 class="screen-panel__title">工艺参数</h3>
          <div class="params-table">
            <div class="pt-header"><span>设备</span><span>温度</span><span>压力</span><span>功率</span><span>状态</span></div>
            <div v-for="d in devices" :key="d.device_id" class="pt-row">
              <span class="pt-name">{{ d.name || d.device_id }}</span>
              <span class="pt-num">{{ getVal(d.device_id, 'temperature') }}</span>
              <span class="pt-num">{{ getVal(d.device_id, 'pressure') }}</span>
              <span class="pt-num">{{ getVal(d.device_id, 'power') }}</span>
              <span class="tag" :class="d.connected ? 'tag--success' : 'tag--offline'">{{ d.connected ? '在线' : '离线' }}</span>
            </div>
            <div v-if="!devices.length" class="pt-empty">
              <el-empty description="暂无设备数据" :image-size="48" />
            </div>
          </div>
        </section>
      </div>

      <!-- 右列 -->
      <div class="screen-col">
        <section class="panel screen-panel">
          <h3 class="screen-panel__title">实时报警</h3>
          <div class="alarm-scroll">
            <div v-for="a in alarms" :key="a.id||a.alarm_id" class="alarm-row">
              <span class="level-bar" :class="levelBarClass(a.alarm_level)"></span>
              <span class="alarm-row__prio" :class="'alarm-row__prio--' + levelKey(a.alarm_level)">
                {{ a.alarm_level==='critical'?'CRIT':a.alarm_level==='warning'?'HIGH':'LOW' }}
              </span>
              <span class="alarm-row__msg">{{ a.alarm_message || a.id }}</span>
              <span class="alarm-row__time">{{ fmtTime(a.last_trigger_time||a.timestamp) }}</span>
            </div>
            <div v-if="!alarms.length" class="alarm-empty">
              <el-empty description="暂无活动报警" :image-size="48" />
            </div>
          </div>
        </section>
        <section class="panel screen-panel">
          <h3 class="screen-panel__title">SPC 控制图</h3>
          <div ref="spcRef" class="chart-area"></div>
          <div v-if="spcEmpty" class="screen-panel__empty">该批次设备暂无 SPC 数据（仅对配置了 spc 关键词的寄存器分析）</div>
        </section>
        <section class="panel screen-panel">
          <h3 class="screen-panel__title">设备健康度</h3>
          <div ref="healthBarRef" class="chart-area"></div>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, onUnmounted } from 'vue'
import * as echarts from 'echarts'
import { io } from 'socket.io-client'
import { systemApi, alarmsApi, industry40Api, dataApi, devicesApi } from '@/api'
import { getAuthToken, getWsBaseUrl } from '@/api/request'
import { registerScadaTheme } from '@/utils/echartsTheme'

registerScadaTheme(echarts)

/** 大屏固定深色：图表直接用 echartsTheme.ts 注册的深色主题（不跟随全局 html[data-theme]） */
const SCREEN_CHART_THEME = 'scada-dark'

/**
 * 读取设计令牌（canvas 内无法使用 CSS 变量）。
 * 作用域取 .screen-root，因此拿到的是深色主题值，无需在 JS 里复制任何色值。
 */
function cssToken(name: string): string {
  if (typeof document === 'undefined') return ''
  const el = document.querySelector('.screen-root') || document.documentElement
  return getComputedStyle(el).getPropertyValue(name).trim()
}

function levelKey(level: string): 'critical' | 'warning' | 'info' {
  return level === 'critical' ? 'critical' : level === 'warning' ? 'warning' : 'info'
}
function levelBarClass(level: string): string { return `level-bar--${levelKey(level)}` }

const clock = ref('')
const devices = ref<any[]>([])
const alarms = ref<any[]>([])
const deviceValues = reactive<Record<string, number>>({})
const kpi = reactive({ online: 0, total: 0, alarms: 0, rate: 0, quality: 100, uptime: '-' })

// ECharts
const devicePieRef = ref<HTMLElement>()
const oeeGaugeRef = ref<HTMLElement>()
const energyBarRef = ref<HTMLElement>()
const trendRef = ref<HTMLElement>()
const spcRef = ref<HTMLElement>()
const healthBarRef = ref<HTMLElement>()
let charts: Record<string, echarts.ECharts> = {}
let socket: any = null
let refreshTimer: ReturnType<typeof setInterval>
let clockTimer: ReturnType<typeof setInterval>
let disposed = false            // 组件卸载后丢弃迟到的响应，避免重建已 dispose 的图表
let loadingData = false         // loadData 重入保护
let loadingI40 = false          // loadI40 重入保护
const subscribed = new Set<string>()  // 已向 WS 订阅的设备，避免重复订阅/漏订阅

// 统一初始化入口：所有图表都用同一套已注册主题
function ensureChart(name: string, el: HTMLElement | undefined): echarts.ECharts | null {
  if (disposed || !el) return null
  if (!charts[name]) charts[name] = echarts.init(el, SCREEN_CHART_THEME)
  return charts[name]
}

// 表头三列只认这三个关键词，但设备寄存器名不会刚好叫 temperature/pressure/power ——
// 现场是 distill_temperature / boiler_pressure / total_power_kw。
// 原来用 `${deviceId}:${col}` 精确查，只有寄存器名恰好等于 temperature 的设备才有值，
// 大屏上 30 台设备绝大部分的「温度/压力/功率」都是 `--`（答辩时最难看的那种）。
const COL_KEYWORDS: Record<string, string[]> = {
  temperature: ['temperature', 'temp'],
  pressure: ['pressure', 'press'],
  power: ['power_kw', 'total_power', 'power', 'watt', 'energy'],
}
// 这些名字含关键词但语义不是「功率」，先排除
const COL_EXCLUDE: Record<string, string[]> = {
  power: ['power_factor', 'power_quality', 'power_status'],
}

function getVal(deviceId: string, col: string) {
  // 1) 精确命中
  const exact = deviceValues[`${deviceId}:${col}`]
  if (Number.isFinite(exact)) return (exact as number).toFixed(1)
  // 2) 关键词包含匹配（按 COL_KEYWORDS 的顺序优先）
  const keys = COL_KEYWORDS[col] || [col]
  const excludes = COL_EXCLUDE[col] || []
  for (const kw of keys) {
    for (const fullKey of Object.keys(deviceValues)) {
      if (!fullKey.startsWith(deviceId + ':')) continue
      const reg = fullKey.slice(deviceId.length + 1).toLowerCase()
      if (!reg.includes(kw)) continue
      if (excludes.some(ex => reg.includes(ex))) continue
      const v = deviceValues[fullKey]
      if (Number.isFinite(v)) return (v as number).toFixed(1)
    }
  }
  return '--'
}

function fmtTime(t: string) { return t ? new Date(t).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '-' }

function formatUptime(s: number) {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60)
  return d > 0 ? `${d}天${h}时` : h > 0 ? `${h}时${m}分` : `${m}分`
}

async function loadData() {
  // 10s 定时器与 WS alarm 事件都会触发本函数，慢响应时会叠加并发请求，这里做重入保护
  if (loadingData) return
  loadingData = true
  try {
    const status = await systemApi.getStatus()
    if (disposed) return
    const devs = Array.isArray(status.devices) ? status.devices : Object.values(status.devices || {})
    devices.value = devs
    kpi.online = devs.filter((d: any) => d.connected).length
    kpi.total = devs.length
    kpi.alarms = status.alarms?.total_active_alarms || 0
    const c = status.collector || {}
    const total = (c.successful_collections || 0) + (c.failed_collections || 0)
    kpi.rate = Math.floor((c.total_collections || 0) / Math.max((status.uptime_seconds || 1) / 60, 1))
    kpi.quality = total > 0 ? Math.round(c.successful_collections / total * 100) : 100
    kpi.uptime = formatUptime(status.uptime_seconds || 0)
    renderDevicePie(devs)
    subscribeDevices()
  } catch (e: any) { console.warn('[Screen] 加载失败:', e?.message || e) }

  try {
    const a = await alarmsApi.getAll({ limit: 30 })
    if (disposed) return
    alarms.value = a?.alarms || []
  } catch (e: any) { console.warn('[Screen] 加载失败:', e?.message || e) }

  try {
    const data = await dataApi.getRealtime() as any
    if (disposed) return
    if (data?.data) {
      data.data.forEach((item: any) => {
        if (item.device_id && item.register_name && item.value != null) {
          deviceValues[`${item.device_id}:${item.register_name}`] = parseFloat(item.value)
        }
      })
      pushTrendSamples(data.data)
      renderTrend()
    }
  } catch (e: any) { console.warn('[Screen] 加载失败:', e?.message || e) }
  finally { loadingData = false }
}

async function loadI40() {
  if (loadingI40) return
  loadingI40 = true
  try {
    const [oee, health, energy, spcViolations] = await Promise.all([
      industry40Api.getOEE().catch(() => null),
      industry40Api.getHealthScores().catch(() => null),
      industry40Api.getEnergy().catch(() => null),
      industry40Api.getSPCViolations().catch(() => null),
    ])
    if (disposed) return
    if (oee && typeof oee === 'object' && Object.keys(oee).length) renderOEEGauge(Object.values(oee))
    if (health && typeof health === 'object' && Object.keys(health).length) renderHealthBar(Object.values(health))
    // 后端 /industry40/energy 返回扁平的能耗汇总（无 summary 外层）
    if (energy && typeof energy === 'object' && Object.keys(energy).length) renderEnergyBar(energy)
    // SPC 控制图：挑一台能取到寄存器的设备渲染
    // ⚠️ 设备列表接口只返回摘要（register_count），**没有 registers 数组** ——
    // 原来读 firstDev.registers 永远是空，兜底成 'temperature'，而那台设备未必有
    // 这个寄存器，于是 SPC 面板长期空白。
    if (devices.value.length) {
      try {
        let rendered = false
        // ⚠️ 探测有代价：大屏每 10s 刷新一次，如果每次都「3 台 × 4 寄存器」地试，
        //    12 个请求/轮 × 6 轮/分 = 72 次，叠加其它接口会打穿 150/min 的限流（实测 429）。
        //    所以：① 找到就记住（spcProbe），后续只查那一个；
        //          ② 未找到时只试 1 台设备的 2 个寄存器，且失败后 5 分钟内不再试。
        const now = Date.now()
        if (spcProbe.value) {
          const cc0 = await industry40Api.getSPC(spcProbe.value.device, spcProbe.value.register)
            .catch(() => null) as any
          if (disposed) return
          const xb0 = cc0?.control_chart?.xbar_chart || cc0?.control_chart?.xbar || cc0?.xbar_chart || {}
          if (Array.isArray(xb0.points) && xb0.points.length > 1) {
            renderSPCChart({ values: xb0.points, ucl: xb0.ucl, cl: xb0.cl, lcl: xb0.lcl })
            spcEmpty.value = false
            return
          }
        }
        if (now - spcProbeAt < 300_000 && !spcProbe.value) return   // 5 分钟内不重复探测

        for (const dev of devices.value.slice(0, 1)) {
          const detail: any = await devicesApi.getById(dev.device_id).catch(() => null)
          const full = detail?.device || detail
          const regs = [
            ...(full?.registers || []),
            ...(full?.topics || []),
            ...(full?.nodes || []),
            ...(full?.endpoints || []),
          ].filter((r: any) => r && r.name)
          for (const r of regs.slice(0, 2)) {
            const spcData = await industry40Api.getSPC(dev.device_id, r.name).catch(() => null) as any
            if (disposed) return
            const cc = spcData?.control_chart
            const xbar = cc?.xbar_chart || cc?.xbar || spcData?.xbar_chart || {}
            if (Array.isArray(xbar.points) && xbar.points.length > 1) {
              renderSPCChart({ values: xbar.points, ucl: xbar.ucl, cl: xbar.cl, lcl: xbar.lcl })
              rendered = true
              spcEmpty.value = false
              spcProbe.value = { device: dev.device_id, register: r.name }
              break
            }
          }
          if (rendered) break
        }
        spcProbeAt = Date.now()
        if (!rendered) {
          const c = ensureChart('spc', spcRef.value)
          c?.clear()
          spcEmpty.value = true
        }
      } catch (e: any) { console.warn('[Screen] SPC 加载失败:', e?.message || e) }
    }
  } catch (e: any) { console.warn('[Screen] 加载失败:', e?.message || e) }
  finally { loadingI40 = false }
}

function renderDevicePie(devs: any[]) {
  const chart = ensureChart('devicePie', devicePieRef.value)
  if (!chart) return
  const online = devs.filter(d => d.connected).length
  chart.setOption({
    tooltip: { trigger: 'item' },
    series: [{
      type: 'pie', radius: ['42%', '70%'],
      data: [
        { value: online, name: '在线', itemStyle: { color: cssToken('--color-success') } },
        { value: devs.length - online, name: '离线', itemStyle: { color: cssToken('--color-offline') } },
      ],
      label: { fontSize: 13 },
    }],
  }, true)
}

function renderOEEGauge(devices: any[]) {
  const chart = ensureChart('oeeGauge', oeeGaugeRef.value)
  if (!chart) return
  // 缺字段/空数组会让均值变成 NaN，直接跳过渲染
  const values = devices.map(d => Number(d?.oee_percent)).filter(v => Number.isFinite(v))
  if (!values.length) return
  const avg = values.reduce((s, v) => s + v, 0) / values.length
  chart.setOption({
    series: [{
      type: 'gauge', startAngle: 200, endAngle: -20, min: 0, max: 100,
      axisLine: { lineStyle: { width: 16, color: [
        [0.5, cssToken('--color-danger')],
        [0.85, cssToken('--color-warning')],
        [1, cssToken('--color-success')],
      ] } },
      pointer: { itemStyle: { color: cssToken('--color-brand') } },
      detail: { valueAnimation: true, formatter: '{value}%', fontSize: 32 },
      data: [{ value: avg.toFixed(1) }],
    }],
  }, true)
}

function renderHealthBar(scores: any[]) {
  const chart = ensureChart('healthBar', healthBarRef.value)
  if (!chart) return
  // health_scores 的 key 是「设备:寄存器」——一台设备有十几个寄存器。
  // 直接 slice(0,8) 会得到**同一台设备的 8 个寄存器**，大屏上就是 8 行同名设备
  // （实测截图里 6 行全是 cnc_mazak_01）。先按 device_id 聚合成设备级平均分，再取前 8 台。
  const byDev = new Map<string, { sum: number; n: number }>()
  for (const s of scores) {
    const id = s?.device_id
    if (!id) continue
    const cur = byDev.get(id) || { sum: 0, n: 0 }
    cur.sum += Number(s.health_score) || 0
    cur.n += 1
    byDev.set(id, cur)
  }
  const top8 = Array.from(byDev.entries())
    .map(([device_id, v]) => ({ device_id, health_score: v.n ? Number((v.sum / v.n).toFixed(1)) : 0 }))
    .sort((a, b) => b.health_score - a.health_score)
    .slice(0, 8)
  if (!top8.length) { chart.clear(); return }
  chart.setOption({
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'value', max: 100 },
    yAxis: { type: 'category', data: top8.map(s => s.device_id) },
    grid: { left: 8, right: 24, top: 8, bottom: 8, containLabel: true },
    series: [{
      type: 'bar', barWidth: 12,
      data: top8.map(s => ({
        value: s.health_score,
        itemStyle: {
          color: s.health_score >= 80
            ? cssToken('--color-success')
            : s.health_score >= 60 ? cssToken('--color-warning') : cssToken('--color-danger'),
        },
      })),
      label: { show: true, position: 'right', formatter: '{c}%', fontSize: 12 },
    }],
  }, true)
}

function renderEnergyBar(summary: any) {
  const chart = ensureChart('energyBar', energyBarRef.value)
  if (!chart) return
  chart.setOption({
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'category', data: ['峰时', '平时', '谷时'] },
    yAxis: { type: 'value', name: 'kWh' },
    grid: { left: 8, right: 16, top: 32, bottom: 8, containLabel: true },
    series: [{
      type: 'bar', barWidth: '40%',
      data: [
        { value: summary.peak_kwh || 0, itemStyle: { color: cssToken('--color-danger') } },
        { value: summary.flat_kwh || 0, itemStyle: { color: cssToken('--color-warning') } },
        { value: summary.valley_kwh || 0, itemStyle: { color: cssToken('--color-success') } },
      ],
    }],
  }, true)
}

function renderSPCChart(data: any) {
  const chart = ensureChart('spc', spcRef.value)
  if (!chart) return
  const values = data.values || data.points || []
  chart.setOption({
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'category', data: values.map((_: any, i: number) => i + 1) },
    yAxis: { type: 'value' },
    grid: { left: 8, right: 16, top: 24, bottom: 8, containLabel: true },
    series: [{
      type: 'line', data: values, smooth: true, symbol: 'none',
      markLine: { silent: true, lineStyle: { width: 1, type: 'dashed' }, data: [
        { yAxis: data.ucl, name: 'UCL', lineStyle: { color: cssToken('--color-danger'), type: 'dashed' }, label: { formatter: 'UCL' } },
        { yAxis: data.cl, name: 'CL', lineStyle: { color: cssToken('--color-success'), type: 'solid' }, label: { formatter: 'CL' } },
        { yAxis: data.lcl, name: 'LCL', lineStyle: { color: cssToken('--color-danger'), type: 'dashed' }, label: { formatter: 'LCL' } },
      ]},
    }],
  }, true)
}

// 实时趋势要的是「一条线」，但 /data/realtime 是 UPSERT 表 —— 每个寄存器只有一行。
// 直接拿它画 series，每个系列只有 1 个点，线画不出来，图表只剩坐标轴（实测截图如此）。
// 在内存里滚动累积最近 TREND_WINDOW 次采样，横向就有曲线了。
const spcEmpty = ref(false)
// 记住「哪台设备的哪个寄存器有 SPC 数据」，避免每轮刷新都重新探测（会打穿限流）
const spcProbe = ref<{ device: string; register: string } | null>(null)
let spcProbeAt = 0

const trendBuffer: Record<string, number[]> = {}
const TREND_WINDOW = 40
const TREND_SERIES = 4

function pushTrendSamples(data: any[]) {
  for (const item of data || []) {
    const k = item?.register_name
    const v = parseFloat(item?.value)
    if (!k || !Number.isFinite(v)) continue
    const arr = trendBuffer[k] || (trendBuffer[k] = [])
    arr.push(v)
    if (arr.length > TREND_WINDOW) arr.shift()
  }
}

function renderTrend() {
  const chart = ensureChart('trend', trendRef.value)
  if (!chart) return
  // 取样本最全的 4 个寄存器：数据点太少的系列画出来是断的，反而干扰阅读。
  // 但优先挑**工艺量**（温度/压力/流量/转速…）—— 否则按样本数排序会把
  // alarm_code / red_light 这类状态量排到前面，大屏上一根锯齿线毫无意义。
  const PROCESS_RE = /temp|pressure|flow|speed|level|vibration|current|voltage|humidity|torque/i
  const keys = Object.keys(trendBuffer)
    .filter(k => (trendBuffer[k] || []).length > 1)
    .sort((a, b) => {
      const pa = PROCESS_RE.test(a) ? 1 : 0
      const pb = PROCESS_RE.test(b) ? 1 : 0
      if (pa !== pb) return pb - pa
      return trendBuffer[b].length - trendBuffer[a].length
    })
    .slice(0, TREND_SERIES)
  if (!keys.length) { chart.clear(); return }
  const maxLen = Math.max(...keys.map(k => trendBuffer[k].length))
  const xData = Array.from({ length: maxLen }, (_, i) => i + 1)
  // setOption(..., true) 会重建图例，需带回用户已勾选的系列
  const prevLegend = (chart.getOption() as any)?.legend?.[0]?.selected
  chart.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
    legend: { top: 0, right: 0, type: 'scroll', selected: prevLegend && Object.keys(prevLegend).length ? prevLegend : undefined },
    grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
    xAxis: { type: 'category', data: xData, boundaryGap: false },
    yAxis: { type: 'value', scale: true },
    // 系列颜色由统一主题色板分配，页面不再自带颜色数组
    series: keys.map(k => ({
      name: k, type: 'line', smooth: true, symbol: 'none',
      data: trendBuffer[k],
    })),
  }, true)
}

function subscribeDevices() {
  if (!socket?.connected) return
  devices.value.forEach((d: any) => {
    if (d.device_id && !subscribed.has(d.device_id)) {
      socket.emit('subscribe', { device_id: d.device_id })
      subscribed.add(d.device_id)
    }
  })
}

function connectSocket() {
  const baseUrl = getWsBaseUrl()
  const token = getAuthToken()
  const url = token ? `${baseUrl}?token=${encodeURIComponent(token)}` : baseUrl
  socket = io(url, {
    // ⚠️ polling 优先（默认顺序）：本后端要求先 polling 握手再升级 websocket；
    //    websocket 优先会直连被 400 且不降级（详见 Dashboard.vue 同处注释与守卫测试）。
    transports: ['polling', 'websocket'],
    reconnection: true,
    reconnectionDelay: 3000,
  })
  socket.on('connect', () => {
    subscribed.clear()   // 重连后需重新订阅
    subscribeDevices()
  })
  socket.on('data_update', (data: any) => {
    if (data?.device_id && data?.register_name && data.value != null) {
      deviceValues[`${data.device_id}:${data.register_name}`] = parseFloat(data.value)
    }
  })
  socket.on('alarm', () => loadData())
}

onMounted(() => {
  clockTimer = setInterval(() => { clock.value = new Date().toLocaleTimeString('zh-CN') }, 1000)
  loadData()
  loadI40()
  connectSocket()
  refreshTimer = setInterval(() => { loadData(); loadI40() }, 10000)
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  disposed = true
  clearInterval(refreshTimer)
  clearInterval(clockTimer)
  socket?.disconnect()
  Object.values(charts).forEach(c => c.dispose())
  charts = {}
  window.removeEventListener('resize', handleResize)
})

function handleResize() { Object.values(charts).forEach(c => c.resize()) }
</script>

<style scoped>
/* 大屏固定深色：这里只写布局，颜色全部来自 design-tokens（data-theme="dark" 作用域） */
.screen-root {
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
  background: var(--bg-page);
  color: var(--text-primary);
  font-family: var(--font-sans);
}

/* ==================== 顶栏 ==================== */
.screen-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-2) var(--space-5);
  background: var(--bg-surface);
  border-bottom: 1px solid var(--border-base);
  flex: none;
}
.topbar-title { display: flex; align-items: center; gap: var(--space-3); flex: none; }
.topbar-back { color: var(--color-brand); font-size: var(--font-sm); text-decoration: none; }
.topbar-back:hover { text-decoration: underline; }
.topbar-name {
  font-size: var(--font-xl);
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
}
.topbar-kpi { display: flex; gap: var(--space-6); flex-wrap: wrap; }
.screen-kpi { display: flex; flex-direction: column; align-items: center; gap: var(--space-1); }
.screen-kpi__val--alarm { color: var(--color-danger); }
.topbar-clock {
  flex: none;
  font-variant-numeric: tabular-nums;
  color: var(--color-brand);
}

/* ==================== 三列栅格 ==================== */
.screen-body {
  flex: 1;
  display: grid;
  grid-template-columns: 23fr 54fr 23fr;
  gap: var(--space-3);
  padding: var(--space-3);
  min-height: 0;
}
.screen-col {
  display: grid;
  grid-template-rows: 1fr 1fr 1fr;
  gap: var(--space-3);
  min-height: 0;
}
.screen-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 0;
  overflow: hidden;
}
.screen-panel--main { grid-row: span 2; }
.screen-panel__title {
  flex: none;
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border-base);
  font-size: var(--font-sm);
  font-weight: var(--weight-semibold);
  color: var(--text-secondary);
}
.chart-area { flex: 1; min-height: 0; }

/* ==================== 工艺参数表 ==================== */
.params-table { flex: 1; min-height: 0; overflow-y: auto; }
.pt-header,
.pt-row {
  display: grid;
  grid-template-columns: 1.6fr 1fr 1fr 1fr 0.7fr;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border-subtle);
}
.pt-header {
  position: sticky;
  top: 0;
  background: var(--bg-sunken);
  color: var(--text-muted);
  font-size: var(--font-xs);
  font-weight: var(--weight-medium);
}
.pt-row { font-size: var(--font-sm); color: var(--text-primary); }
.pt-row:hover { background: var(--bg-hover); }
.pt-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pt-num {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  color: var(--text-primary);
}
.pt-row .tag { justify-self: start; }
.pt-empty { padding: var(--space-4) 0; }

/* ==================== 报警 ==================== */
.alarm-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: var(--space-1); }
.alarm-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border-subtle);
  font-size: var(--font-sm);
}
.alarm-row:hover { background: var(--bg-hover); }
.alarm-row__prio {
  flex: none;
  min-width: 40px;
  font-size: var(--font-xs);
  font-weight: var(--weight-semibold);
}
.alarm-row__prio--critical { color: var(--color-danger); }
.alarm-row__prio--warning { color: var(--color-warning); }
.alarm-row__prio--info { color: var(--color-info); }
.alarm-row__msg {
  flex: 1;
  min-width: 0;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.alarm-row__time {
  flex: none;
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: var(--font-xs);
  color: var(--text-muted);
}
.alarm-empty { padding: var(--space-4) 0; }

.screen-panel__empty {
  position: absolute; inset: auto 12px 12px 12px; text-align: center;
  font-size: 12px; color: var(--text-tertiary, #8b949e); pointer-events: none;
}
</style>
