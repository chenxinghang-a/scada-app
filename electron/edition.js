'use strict';
/**
 * edition.js — 双版本（模拟版 / 真实版）识别与配置解析（纯模块，可单测）
 *
 * 优先级（从高到低）：
 *   1. CLI 参数：`--edition=simulator|real`、`--edition simulator|real`、`--simulator`、`--real`
 *   2. 环境变量：`SCADA_EDITION`
 *   3. 打包 metadata：`package.json` 的 `scadaEdition`（由 electron-builder `extraMetadata` 注入）
 *   4. 回退默认值：`'simulator'`
 */

const fs = require('fs');
const path = require('path');

const EDITION_PROFILES = Object.freeze({
  simulator: Object.freeze({
    edition: 'simulator',
    appName: 'SmartSCADA-Sim',
    appId: 'com.smartscada.sim',
    displayName: 'SmartSCADA 模拟版',
    exeName: 'SmartSCADA-Sim.exe',
    shortcutName: 'SmartSCADA-Sim',
    startMenuDir: 'SmartSCADA-Sim',
    defaultPort: 5000,
    fallbackPorts: Object.freeze([5000]),
    backendArgs: Object.freeze(['--edition', 'simulator']),
  }),
  real: Object.freeze({
    edition: 'real',
    appName: 'SmartSCADA-Real',
    appId: 'com.smartscada.real',
    displayName: 'SmartSCADA 真实版',
    exeName: 'SmartSCADA-Real.exe',
    shortcutName: 'SmartSCADA-Real',
    startMenuDir: 'SmartSCADA-Real',
    defaultPort: 5001,
    fallbackPorts: Object.freeze([5001]),
    backendArgs: Object.freeze(['--edition', 'real']),
  }),
});

/**
 * 归一化版本名称。无效值返回 null。
 * @param {unknown} raw
 * @returns {'simulator'|'real'|null}
 */
function normalizeEdition(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  if (s === 'simulator' || s === 'sim') return 'simulator';
  if (s === 'real' || s === 'prod' || s === 'production') return 'real';
  return null;
}

/**
 * 从命令行参数中解析版本。
 * @param {string[]} argv
 * @returns {'simulator'|'real'|null}
 */
function readEditionFromArgv(argv) {
  if (!Array.isArray(argv)) return null;
  let found = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i] || '');
    if (arg.startsWith('--edition=')) {
      const parsed = normalizeEdition(arg.slice('--edition='.length));
      if (parsed) found = parsed;
    } else if (arg === '--edition' && i + 1 < argv.length) {
      const parsed = normalizeEdition(String(argv[i + 1] || ''));
      if (parsed) {
        found = parsed;
        i += 1;
      }
    } else if (arg === '--simulator') {
      found = 'simulator';
    } else if (arg === '--real') {
      found = 'real';
    }
  }
  return found;
}

/**
 * 读取 package.json 中的 `scadaEdition` 字段。
 * @param {string} [pkgPath]
 * @returns {Record<string, unknown>|null}
 */
function readPackageMetadata(pkgPath) {
  const target = pkgPath || path.join(__dirname, '..', 'package.json');
  try {
    return JSON.parse(fs.readFileSync(target, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * 解析当前运行的 edition（'simulator' | 'real'）。
 * @param {{argv?: string[], env?: Record<string, string|undefined>, pkg?: Record<string, unknown>|null, pkgPath?: string}} [opts]
 * @returns {'simulator'|'real'}
 */
function resolveEdition(opts = {}) {
  const argv = opts.argv !== undefined ? opts.argv : process.argv;
  const fromCli = readEditionFromArgv(argv);
  if (fromCli) return fromCli;

  const env = opts.env !== undefined ? opts.env : process.env;
  const fromEnv = env ? normalizeEdition(env.SCADA_EDITION) : null;
  if (fromEnv) return fromEnv;

  const pkg = opts.pkg !== undefined ? opts.pkg : readPackageMetadata(opts.pkgPath);
  const fromPkg = pkg && typeof pkg === 'object' ? normalizeEdition(pkg.scadaEdition) : null;
  if (fromPkg) return fromPkg;

  return 'simulator';
}

/**
 * 返回当前版本的完整配置对象（返回副本，避免外部修改污染常量）。
 * @param {{argv?: string[], env?: Record<string, string|undefined>, pkg?: Record<string, unknown>|null, pkgPath?: string}} [opts]
 * @returns {{
 *   edition: 'simulator'|'real',
 *   appName: string,
 *   appId: string,
 *   displayName: string,
 *   exeName: string,
 *   shortcutName: string,
 *   startMenuDir: string,
 *   defaultPort: number,
 *   fallbackPorts: number[],
 *   backendArgs: string[]
 * }}
 */
function getEditionProfile(opts = {}) {
  const edition = resolveEdition(opts);
  const profile = EDITION_PROFILES[edition];
  return {
    ...profile,
    fallbackPorts: [...profile.fallbackPorts],
    backendArgs: [...profile.backendArgs],
  };
}

module.exports = {
  EDITION_PROFILES,
  normalizeEdition,
  readEditionFromArgv,
  resolveEdition,
  getEditionProfile,
};
