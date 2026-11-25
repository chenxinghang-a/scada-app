/**
 * 防止 `@/api` 桶文件引发跨 chunk 循环依赖的静态守卫。
 *
 * 背景：request.ts 依赖 router 与 useAuthStore，而 stores/auth/app 及认证相关视图
 * 若经由 `@/api`（src/api/index.ts）间接引入 authApi/systemApi，Rollup 会把
 * auth.ts/system.ts 留在入口 chunk，同时让 index.ts 单独成 chunk 并反向依赖入口，
 * 产生跨 chunk 循环依赖风险（同 Bug 6 白屏类故障）。
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

const REPO = process.cwd()
const SRC = path.join(REPO, 'src')

function collectFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...collectFiles(full))
    else if (/\.(ts|vue)$/.test(entry.name)) out.push(full)
  }
  return out
}

describe('禁止在关键入口/auth路径经由 @/api 桶文件引入 API', () => {
  it('stores、router 与认证/用户视图应直接引用具体模块（如 @/api/auth）', () => {
    const guarded = [
      ...collectFiles(path.join(SRC, 'stores')),
      ...collectFiles(path.join(SRC, 'router')),
      path.join(SRC, 'components', 'MainLayout.vue'),
      path.join(SRC, 'views', 'ForceChangePassword.vue'),
      path.join(SRC, 'views', 'Users.vue'),
    ]
    const hits: string[] = []
    const barrelRe = /(?:from|import\s*\()\s*['"]@\/api['"]/
    for (const file of guarded) {
      const content = fs.readFileSync(file, 'utf8')
      if (barrelRe.test(content)) {
        hits.push(path.relative(REPO, file).replace(/\\/g, '/'))
      }
    }
    expect(hits).toEqual([])
  })
})
