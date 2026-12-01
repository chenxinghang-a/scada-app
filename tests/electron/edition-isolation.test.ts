import { describe, it, expect, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Module from 'node:module'
import { createRequire } from 'node:module'
import { stripComments } from '../helpers/source-text'

const REPO = process.cwd()
const require_ = createRequire(import.meta.url)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const editionMod: any = require_(path.join(REPO, 'electron', 'edition.js'))
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const bp: any = require_(path.join(REPO, 'electron', 'backend-paths.js'))

const MAIN_PATH = path.join(REPO, 'electron', 'main.js')
const UPDATER_PATH = path.join(REPO, 'electron', 'updater.js')
const NSH_PATH = path.join(REPO, 'electron', 'installer-check.nsh')
const SIM_CFG_PATH = path.join(REPO, 'build', 'electron-builder.sim.json')
const REAL_CFG_PATH = path.join(REPO, 'build', 'electron-builder.real.json')
const PKG_PATH = path.join(REPO, 'package.json')

const tmpDirs: string[] = []
function makeTmpDir(prefix: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tmpDirs.push(d)
  return d
}

afterEach(() => {
  while (tmpDirs.length) {
    const d = tmpDirs.pop()!
    try { fs.rmSync(d, { recursive: true, force: true }) } catch { /* ignore */ }
  }
})

describe('electron/edition.js 版本解析与隔离档案', () => {
  it('解析优先级：CLI > env SCADA_EDITION > package.json scadaEdition > 默认 simulator', () => {
    expect(editionMod.resolveEdition({ argv: [], env: {}, pkg: {} })).toBe('simulator')
    expect(editionMod.resolveEdition({ argv: [], env: {}, pkg: { scadaEdition: 'real' } })).toBe('real')
    expect(
      editionMod.resolveEdition({
        argv: [],
        env: { SCADA_EDITION: 'simulator' },
        pkg: { scadaEdition: 'real' },
      }),
    ).toBe('simulator')
    expect(
      editionMod.resolveEdition({
        argv: ['electron', '.', '--edition=real'],
        env: { SCADA_EDITION: 'simulator' },
        pkg: { scadaEdition: 'simulator' },
      }),
    ).toBe('real')
    expect(
      editionMod.resolveEdition({
        argv: ['electron', '.', '--edition', 'real'],
        env: { SCADA_EDITION: 'simulator' },
        pkg: {},
      }),
    ).toBe('real')
    expect(
      editionMod.resolveEdition({
        argv: ['electron', '.', '--real'],
        env: { SCADA_EDITION: 'simulator' },
        pkg: {},
      }),
    ).toBe('real')
    expect(
      editionMod.resolveEdition({
        argv: ['electron', '.', '--simulator'],
        env: { SCADA_EDITION: 'real' },
        pkg: { scadaEdition: 'real' },
      }),
    ).toBe('simulator')
  })

  it('simulator 与 real 档案在 appName/appId/exe/shortcut/port 上完全隔离', () => {
    const sim = editionMod.getEditionProfile({ argv: ['--simulator'], env: {}, pkg: {} })
    const real = editionMod.getEditionProfile({ argv: ['--real'], env: {}, pkg: {} })

    expect(sim).toEqual({
      edition: 'simulator',
      appName: 'SmartSCADA-Sim',
      appId: 'com.smartscada.sim',
      displayName: 'SmartSCADA 模拟版',
      exeName: 'SmartSCADA-Sim.exe',
      shortcutName: 'SmartSCADA-Sim',
      startMenuDir: 'SmartSCADA-Sim',
      defaultPort: 5000,
      fallbackPorts: [5000],
      backendArgs: ['--edition', 'simulator'],
    })
    expect(real).toEqual({
      edition: 'real',
      appName: 'SmartSCADA-Real',
      appId: 'com.smartscada.real',
      displayName: 'SmartSCADA 真实版',
      exeName: 'SmartSCADA-Real.exe',
      shortcutName: 'SmartSCADA-Real',
      startMenuDir: 'SmartSCADA-Real',
      defaultPort: 5001,
      fallbackPorts: [5001],
      backendArgs: ['--edition', 'real'],
    })

    // 返回副本：外部修改不得污染模块内常量
    sim.fallbackPorts.push(9999)
    const sim2 = editionMod.getEditionProfile({ argv: ['--simulator'], env: {}, pkg: {} })
    expect(sim2.fallbackPorts).toEqual([5000])
  })
})

describe('electron/backend-paths.js 隔离 runtimeDataDir 支持', () => {
  it('提供 runtimeDataDir 时优先读隔离目录的 runtime.json，再回退 bundled 布局', () => {
    const root = makeTmpDir('scada-bp-iso-')
    const backendDir = path.join(root, 'resources', 'backend')
    const exe = path.join(backendDir, 'scada-backend.exe')
    const bundledRuntime = path.join(backendDir, '_internal', 'data', 'runtime.json')
    const isoDataDir = path.join(root, 'userData-Real', 'backend', 'data')
    const isoRuntime = path.join(isoDataDir, 'runtime.json')

    fs.mkdirSync(path.dirname(bundledRuntime), { recursive: true })
    fs.mkdirSync(isoDataDir, { recursive: true })
    fs.writeFileSync(exe, '', 'utf8')
    fs.writeFileSync(bundledRuntime, JSON.stringify({ port: 5000 }), 'utf8')
    fs.writeFileSync(isoRuntime, JSON.stringify({ port: 5001 }), 'utf8')

    const cands = bp.runtimeJsonCandidates(exe, isoDataDir)
    expect(cands[0]).toBe(isoRuntime)
    expect(cands[1]).toBe(bundledRuntime)
    expect(bp.findRuntimeJson(exe, isoDataDir)).toBe(isoRuntime)
    expect(bp.readRuntimePort(exe, isoDataDir)).toBe(5001)

    // 删除隔离文件后可回退到 bundled 布局
    fs.unlinkSync(isoRuntime)
    expect(bp.findRuntimeJson(exe, isoDataDir)).toBe(bundledRuntime)
    expect(bp.readRuntimePort(exe, isoDataDir)).toBe(5000)
  })
})

describe('electron/main.js 双版本运行时隔离（模拟加载 + 结构守卫）', () => {
  function runMainWithFakeApp(opts: { edition: 'simulator' | 'real'; explicitUserDataDir?: string }) {
    const tmpRoot = makeTmpDir(`scada-main-${opts.edition}-`)
    const appDataDir = path.join(tmpRoot, 'AppData')
    fs.mkdirSync(appDataDir, { recursive: true })

    let currentAppName = 'SmartSCADA'
    let currentUserData = opts.explicitUserDataDir || path.join(appDataDir, currentAppName)
    fs.mkdirSync(currentUserData, { recursive: true })

    const setNameCalls: string[] = []
    const setPathCalls: Array<[string, string]> = []

    const fakeApp = {
      isPackaged: true,
      getPath: (key: string) => {
        if (key === 'appData') return appDataDir
        return currentUserData
      },
      setName: (name: string) => {
        currentAppName = name
        setNameCalls.push(name)
      },
      setPath: (key: string, p: string) => {
        setPathCalls.push([key, p])
        if (key === 'userData') {
          currentUserData = p
          fs.mkdirSync(p, { recursive: true })
        }
      },
      getVersion: () => '1.3.1091-test',
      requestSingleInstanceLock: () => true,
      quit: () => {},
      on: () => {},
      whenReady: () => new Promise(() => {}),
      commandLine: { appendSwitch: () => {} },
      disableHardwareAcceleration: () => {},
    }
    const fakeElectron = {
      app: fakeApp,
      BrowserWindow: class {},
      Tray: class {},
      Menu: { buildFromTemplate: () => ({}) },
      nativeImage: { createFromPath: () => ({}) },
      ipcMain: { handle: () => {} },
      dialog: { showErrorBox: () => {} },
      session: { defaultSession: {} },
    }

    const prevArgv = process.argv
    const prevEditionEnv = process.env.SCADA_EDITION
    process.argv = opts.explicitUserDataDir
      ? ['node', 'main.js', `--user-data-dir=${opts.explicitUserDataDir}`]
      : ['node', 'main.js']
    process.env.SCADA_EDITION = opts.edition

    const mod = Module as unknown as { _load: (...a: unknown[]) => unknown }
    const origLoad = mod._load
    mod._load = function (request: string) {
      if (request === 'electron') return fakeElectron
      // eslint-disable-next-line prefer-rest-params
      return origLoad.apply(this, arguments as unknown as unknown[])
    }
    try {
      delete require.cache[require.resolve(MAIN_PATH)]
      require(MAIN_PATH)
    } finally {
      mod._load = origLoad
      process.argv = prevArgv
      if (prevEditionEnv === undefined) delete process.env.SCADA_EDITION
      else process.env.SCADA_EDITION = prevEditionEnv
    }

    const logPath = path.join(currentUserData, 'startup.log')
    const lines = fs.existsSync(logPath)
      ? fs.readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
      : []

    return { appDataDir, currentUserData, setNameCalls, setPathCalls, lines }
  }

  it('simulator 与 real 自动隔离各自的 appName 与 userData 目录', () => {
    const sim = runMainWithFakeApp({ edition: 'simulator' })
    expect(sim.setNameCalls).toContain('SmartSCADA-Sim')
    expect(sim.currentUserData).toBe(path.join(sim.appDataDir, 'SmartSCADA-Sim'))
    expect(sim.lines.find((l) => l.phase === 'boot')?.edition).toBe('simulator')

    const real = runMainWithFakeApp({ edition: 'real' })
    expect(real.setNameCalls).toContain('SmartSCADA-Real')
    expect(real.currentUserData).toBe(path.join(real.appDataDir, 'SmartSCADA-Real'))
    expect(real.lines.find((l) => l.phase === 'boot')?.edition).toBe('real')
  })

  it('显式传入 --user-data-dir 时保留外部传入目录（门禁/测试隔离不被覆盖）', () => {
    const customDir = makeTmpDir('scada-explicit-ud-')
    const res = runMainWithFakeApp({ edition: 'real', explicitUserDataDir: customDir })
    expect(res.currentUserData).toBe(customDir)
    expect(res.lines.find((l) => l.phase === 'boot')?.edition).toBe('real')
  })

  it('main.js 正确隔离端口探测、注入 __SCADA_EDITION__ 并向后端传递隔离环境变量与种子配置', () => {
    const code = stripComments(fs.readFileSync(MAIN_PATH, 'utf8'), { html: true })
    expect(code).toContain('window.__BACKEND_PORT__')
    expect(code).toContain('window.__SCADA_EDITION__')
    expect(code).toContain('editionInfo.fallbackPorts')
    expect(code).not.toMatch(/for\s*\(\s*const\s+cand\s+of\s*\[\s*5000\s*,\s*5001\s*\]/)
    expect(code).toContain('SCADA_DATA_DIR')
    expect(code).toContain('SCADA_CONFIG_DIR')
    expect(code).toContain('SCADA_LOG_DIR')
    expect(code).toContain('SCADA_EDITION')
    expect(code).toContain('SCADA_PORT')
    expect(code).toContain('editionInfo.backendArgs')
    expect(code).toContain('ensureBackendConfigSeeded')
    expect(code).toContain('!fs.existsSync(destPath)')
    expect(code).toMatch(/editionInfo\.edition\s*===\s*'real'/)
  })

  it('updater.js 按当前版本设置 autoUpdater.channel', () => {
    const code = stripComments(fs.readFileSync(UPDATER_PATH, 'utf8'), { html: true })
    expect(code).toContain('autoUpdater.channel = editionInfo.edition')
  })
})

describe('NSIS 与双版本 electron-builder 配置隔离', () => {
  it('installer-check.nsh 仅关闭当前版本 exe 与 $INSTDIR 内的 scada-backend.exe', () => {
    const nsh = fs.readFileSync(NSH_PATH, 'utf8')
    expect(nsh).not.toContain('SmartSCADA.exe')
    expect(nsh).not.toMatch(/taskkill\s+\/IM\s+scada-backend\.exe/i)
    expect(nsh).toContain('${APP_EXECUTABLE_FILENAME}')
    expect(nsh).toContain('SCADA_INSTDIR')
    expect(nsh).toContain('Win32_Process')
  })

  it('sim 与 real 构建配置在 appId/productName/exe/output/artifactName/channel 上零冲突且 filter 一致', () => {
    const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'))
    const sim = JSON.parse(fs.readFileSync(SIM_CFG_PATH, 'utf8'))
    const real = JSON.parse(fs.readFileSync(REAL_CFG_PATH, 'utf8'))

    expect(sim.appId).toBe('com.smartscada.sim')
    expect(real.appId).toBe('com.smartscada.real')
    expect(sim.appId).not.toBe(real.appId)

    expect(sim.productName).toBe('SmartSCADA-Sim')
    expect(real.productName).toBe('SmartSCADA-Real')
    expect(sim.executableName).toBe('SmartSCADA-Sim')
    expect(real.executableName).toBe('SmartSCADA-Real')

    expect(sim.extraMetadata.scadaEdition).toBe('simulator')
    expect(real.extraMetadata.scadaEdition).toBe('real')

    expect(sim.directories.output).toBe('release-sim')
    expect(real.directories.output).toBe('release-real')

    expect(sim.nsis.artifactName).toContain('SmartSCADA-Sim-Setup')
    expect(real.nsis.artifactName).toContain('SmartSCADA-Real-Setup')
    expect(sim.nsis.shortcutName).toBe('SmartSCADA-Sim')
    expect(real.nsis.shortcutName).toBe('SmartSCADA-Real')
    expect(sim.nsis.include).toBe('electron/installer-check.nsh')
    expect(real.nsis.include).toBe('electron/installer-check.nsh')

    expect(sim.publish[0].channel).toBe('simulator')
    expect(real.publish[0].channel).toBe('real')

    // extraResources 过滤口径必须与 package.json 保持完全一致
    expect(sim.extraResources[0].filter).toEqual(pkg.build.extraResources[0].filter)
    expect(real.extraResources[0].filter).toEqual(pkg.build.extraResources[0].filter)
  })
})
