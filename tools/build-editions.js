#!/usr/bin/env node
/**
 * build-editions.js — 统一构建与校验双版本安装包（Simulator / Real）
 *
 * 用法：
 *   node tools/build-editions.js [--edition sim|real|both] [--dir] [--skip-pre] [--skip-verify]
 */
'use strict'

const { spawnSync } = require('child_process')
const path = require('path')

const REPO = path.resolve(__dirname, '..')
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const NPX = process.platform === 'win32' ? 'npx.cmd' : 'npx'

const TARGETS = {
  sim: {
    label: '模拟版 (SmartSCADA-Sim)',
    config: 'build/electron-builder.sim.json',
    verifyScript: 'verify:packaged:sim',
  },
  real: {
    label: '真实版 (SmartSCADA-Real)',
    config: 'build/electron-builder.real.json',
    verifyScript: 'verify:packaged:real',
  },
}

function parseArgs(argv) {
  let edition = 'both'
  let dirOnly = false
  let skipPre = false
  let skipVerify = false
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--edition' && argv[i + 1]) {
      edition = argv[++i]
    } else if (a === '--dir') {
      dirOnly = true
    } else if (a === '--skip-pre') {
      skipPre = true
    } else if (a === '--skip-verify') {
      skipVerify = true
    } else if (a === '--help' || a === '-h') {
      console.log('用法: node tools/build-editions.js [--edition sim|real|both] [--dir] [--skip-pre] [--skip-verify]')
      process.exit(0)
    }
  }
  if (!['sim', 'real', 'both'].includes(edition)) {
    throw new Error(`非法 --edition 参数: ${edition}（允许 sim | real | both）`)
  }
  return { edition, dirOnly, skipPre, skipVerify }
}

function runStep(cmd, args, label) {
  console.log(`\n[build-editions] >>> ${label}: ${cmd} ${args.join(' ')}`)
  const res = spawnSync(cmd, args, {
    cwd: REPO,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
  if (res.status !== 0) {
    throw new Error(`步骤失败 (${label}), exitCode=${res.status}`)
  }
}

function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  const list = opts.edition === 'both' ? ['sim', 'real'] : [opts.edition]

  if (!opts.skipPre) {
    runStep(NPM, ['run', 'verify:staging'], '校验暂存后端')
    runStep(NPM, ['run', 'build'], '前端类型检查与构建')
    runStep(NPM, ['run', 'verify:dist'], '校验 dist 完整性')
    runStep(NPM, ['run', 'verify:dist-runtime'], '校验 dist 运行时挂载')
  }

  for (const key of list) {
    const t = TARGETS[key]
    const builderArgs = ['electron-builder', '--win', '--config', t.config, '--publish', 'never']
    if (opts.dirOnly) builderArgs.splice(2, 0, '--dir')
    runStep(NPX, builderArgs, `打包 ${t.label}`)
  }

  if (!opts.skipVerify && !opts.dirOnly) {
    for (const key of list) {
      const t = TARGETS[key]
      runStep(NPM, ['run', t.verifyScript], `校验打包产物 ${t.label}`)
    }
  }

  console.log(`\n[build-editions] 全部完成 (${list.join(', ')})`)
  return 0
}

if (require.main === module) {
  try {
    process.exit(main())
  } catch (err) {
    console.error('[build-editions] FAIL:', err && err.message ? err.message : err)
    process.exit(1)
  }
}

module.exports = { parseArgs, TARGETS }
