#!/usr/bin/env node
/**
 * dsh-xmind-mcp 一键准备脚本。
 *
 *   node setup.mjs                 装依赖 → 构建 → 自检（默认动作）
 *   node setup.mjs --install       再加上「注册进 DSH profile」
 *   node setup.mjs --check         只自检：按 patch 的解析结果起一次服务器并握手
 *   node setup.mjs --no-link       不建运行目录链接（适合用 XMIND_MCP_HOME 指定别处）
 *
 * 脚本会保证 `<DSH_HOME>/data/xmind-ultimate-mcp` 指向本仓库：patch 里的 cwd 用的就是
 * 这个约定目录，于是 clone 到任何位置都能被 DSH 找到，不用改配置文件。
 *
 * 只依赖 Node 20+ 与 npm；不写全局环境变量，不改系统设置。
 */

import { spawn, spawnSync } from 'node:child_process'
import {
  copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync,
  symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = dirname(fileURLToPath(import.meta.url))
const PACKAGE = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'))
const PACKAGE_NAME = PACKAGE.name
const RUNTIME_DIRNAME = 'xmind-ultimate-mcp'
const ENTRY = join('dist', 'index.js')
const EXPECTED_TOOLS = 8

/* ---------------------------------------------------------------- 输出小工具 */

const step = message => process.stdout.write(`\n▶ ${message}\n`)
const info = message => process.stdout.write(`  ${message}\n`)
const warn = message => process.stdout.write(`  ! ${message}\n`)

function fail(message) {
  process.stderr.write(`\n✗ ${message}\n`)
  process.exit(1)
}

/* ---------------------------------------------------------------- 参数解析 */

function parseArgs(argv) {
  const options = {
    install: false, check: false, link: true, force: false,
    skipInstall: false, skipBuild: false, profile: undefined, runtime: undefined, help: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    switch (arg) {
      case '--install': options.install = true; break
      case '--check': options.check = true; break
      case '--no-link': options.link = false; break
      case '--force': options.force = true; break
      case '--skip-install': options.skipInstall = true; break
      case '--skip-build': options.skipBuild = true; break
      case '--profile': options.profile = argv[++i]; break
      case '--runtime': options.runtime = argv[++i]; break
      case '--help':
      case '-h': options.help = true; break
      default:
        if (arg.startsWith('--')) fail(`未知参数：${arg}（用 --help 查看用法）`)
    }
  }
  return options
}

const options = parseArgs(process.argv.slice(2))

if (options.help) {
  process.stdout.write(`${PACKAGE_NAME} 部署助手

用法：node setup.mjs [选项]

  --install          注册到 DSH profile（调用 dsh plugin add 并写入 bundle 列表）
  --profile <名字>   注册到哪个 profile，默认取 $DSH_PROFILE，再退回 web
  --check            只做自检，不安装、不构建
  --runtime <目录>   覆盖运行目录，默认 <DSH_HOME>/data/${RUNTIME_DIRNAME}
  --no-link          不创建运行目录链接（目录需自己准备好，或用 XMIND_MCP_HOME 指定）
  --force            重新装依赖；并允许覆盖已存在的运行目录链接
  --skip-install     跳过 npm install
  --skip-build       跳过 npm run build
`)
  process.exit(0)
}

/* ---------------------------------------------------------------- 路径解析 */

const dshHome = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh')
const runtimeDir = resolve(
  options.runtime?.trim() || process.env.XMIND_MCP_HOME?.trim() || join(dshHome, 'data', RUNTIME_DIRNAME),
)
const nodeCommand = process.env.XMIND_MCP_NODE?.trim() || process.execPath

/* ---------------------------------------------------------------- 命令执行 */

function run(command, args, cwd, shell = false) {
  info(`$ ${[command, ...args].join(' ')}`)
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell })
  if (result.error) fail(`${command} 启动失败：${result.error.message}`)
  if (result.status !== 0) fail(`${command} 退出码 ${result.status}`)
}

/** 调 npm：Windows 上 npm 是 .cmd，直接 spawn 会 ENOENT，优先用同目录下的 npm-cli.js。 */
function runNpm(args, cwd) {
  const npmCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
  if (existsSync(npmCli)) return run(process.execPath, [npmCli, ...args], cwd)
  if (process.platform === 'win32') return run(`npm ${args.join(' ')}`, [], cwd, true)
  return run('npm', args, cwd)
}

/* ---------------------------------------------------------------- 运行目录链接 */

/** 目标是否是目录链接（POSIX 符号链接，或 Windows junction / 目录符号链接）。 */
function linkTarget(target) {
  try {
    lstatSync(target)
    return readlinkSync(target)
  } catch {
    return undefined
  }
}

function prepareRuntimeDir() {
  if (!options.link) {
    info(`跳过链接（--no-link），运行目录按 XMIND_MCP_HOME 解析：${runtimeDir}`)
    return
  }

  const target = linkTarget(runtimeDir)
  const samePath = resolve(REPO_ROOT) === resolve(runtimeDir)

  if (samePath) {
    info('本仓库就在运行目录上，无需链接')
    return
  }

  if (target !== undefined) {
    const current = resolve(runtimeDir, target)
    if (resolve(current) === resolve(REPO_ROOT)) {
      info(`运行目录已指向本仓库：${runtimeDir}`)
      return
    }
    if (!options.force) {
      fail(
        `运行目录已被链接到别处：${runtimeDir} → ${target}\n`
        + '  确认要改指向本仓库请加 --force；或改用 XMIND_MCP_HOME 指定别的目录。',
      )
    }
    step('移除旧的运行目录链接')
    unlinkSync(runtimeDir)
  } else if (existsSync(runtimeDir)) {
    if (existsSync(join(runtimeDir, 'package.json'))) {
      info(`运行目录已是完整的仓库副本：${runtimeDir}`)
      return
    }
    fail(
      `运行目录已存在且不是本仓库：${runtimeDir}\n`
      + '  请先移走它，或用 --runtime / XMIND_MCP_HOME 指定别的目录。',
    )
  }

  step(`建立运行目录链接：${runtimeDir} → ${REPO_ROOT}`)
  mkdirSync(dirname(runtimeDir), { recursive: true })
  symlinkSync(REPO_ROOT, runtimeDir, process.platform === 'win32' ? 'junction' : 'dir')
  info('已创建链接；以后在这个 clone 里 npm run build 就自动生效')
}

/* ---------------------------------------------------------------- 自检 */

function probeServer(command, cwd) {
  return new Promise((resolvePromise) => {
    const child = spawn(command, [ENTRY.replaceAll('\\', '/')], { cwd, stdio: ['pipe', 'pipe', 'pipe'] })
    let buffer = ''
    let settled = false
    const finish = (ok, message, tools = []) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      child.kill()
      resolvePromise({ ok, message, tools })
    }
    const timer = setTimeout(() => finish(false, '20 秒内没有响应'), 20_000)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      buffer += chunk
      let index
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim()
        buffer = buffer.slice(index + 1)
        if (!line) continue
        let message
        try {
          message = JSON.parse(line)
        } catch {
          continue
        }
        if (message.id === 1) {
          if (message.error) return finish(false, `initialize 失败：${JSON.stringify(message.error)}`)
          child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} })}\n`)
          child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })}\n`)
        } else if (message.id === 2) {
          const tools = (message.result?.tools ?? []).map(tool => tool.name)
          finish(tools.length > 0, `${tools.length} 个工具：${tools.join(', ')}`, tools)
        }
      }
    })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString().trim()
      if (text) info(`[server] ${text}`)
    })
    child.on('error', error => finish(false, `无法启动 ${command}：${error.message}`))
    child.on('exit', code => finish(false, `服务器进程提前退出，退出码 ${code}`))
    child.stdin.write(`${JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'setup', version: '1' } },
    })}\n`)
  })
}

async function selfCheck() {
  step('自检：按 patch 的解析结果启动服务器并握手')
  info(`command = ${nodeCommand}`)
  info(`cwd     = ${runtimeDir}`)

  if (!existsSync(join(runtimeDir, ENTRY))) {
    fail(`没找到构建产物：${join(runtimeDir, ENTRY)}\n  先不带 --check 跑一次本脚本完成构建。`)
  }

  const result = await probeServer(nodeCommand, runtimeDir)
  if (!result.ok) {
    fail(
      `自检失败：${result.message}\n`
      + '  排查：1) npm run build 是否成功  2) node_modules 是否完整（npm install）\n'
      + '        3) 若改了运行目录，启动 DSH 前设置 XMIND_MCP_HOME 指向同一条路径',
    )
  }
  info(`✓ 握手成功，暴露 ${result.message}`)

  if (result.tools.length !== EXPECTED_TOOLS) {
    warn(`预期 ${EXPECTED_TOOLS} 个工具，实际 ${result.tools.length} 个（上游工具集变了就更新本脚本的 EXPECTED_TOOLS）`)
  }
}

/* ---------------------------------------------------------------- 注册到 profile */

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function registerIntoProfile(profile) {
  const profileDir = join(dshHome, 'profiles', profile)
  const profilePackage = join(profileDir, 'package.json')

  if (!existsSync(profilePackage)) {
    fail(
      `没有找到 profile：${profileDir}\n`
      + '  先用 dsh --profile <名字> 启动一次让 profile 初始化，或换 --profile。',
    )
  }

  step(`注册到 DSH profile：${profile}`)

  const spec = `link:${REPO_ROOT.replaceAll('\\', '/')}`
  const dshCmd = process.platform === 'win32' ? 'dsh.cmd' : 'dsh'
  const hasDsh = spawnSync(`${dshCmd} --version`, { shell: true, stdio: 'ignore' }).status === 0

  if (hasDsh) {
    run(`dsh plugin --profile ${profile} add "${spec}"`, [], profileDir, true)
  } else {
    warn('PATH 上没有 dsh，改用 pnpm 直接装进 profile')
    run(`pnpm add "${spec}"`, [], profileDir, true)
  }

  const manifest = readJson(profilePackage)
  manifest.dsh ??= {}
  manifest.dsh.profile ??= {}
  const bundles = manifest.dsh.profile.bundles ??= []
  if (bundles.includes(PACKAGE_NAME)) {
    info(`bundle 列表已包含 ${PACKAGE_NAME}`)
  } else {
    const backup = `${profilePackage}.bak-${Date.now()}`
    copyFileSync(profilePackage, backup)
    bundles.push(PACKAGE_NAME)
    writeFileSync(profilePackage, `${JSON.stringify(manifest, null, 2)}\n`)
    info(`已把 ${PACKAGE_NAME} 加入 dsh.profile.bundles（备份：${backup}）`)
  }

  info('重启 DSH 后生效：模型侧会出现 mcp__xmind__* 工具')
}

/* ---------------------------------------------------------------- 主流程 */

process.stdout.write(`\n${PACKAGE_NAME} 部署助手\n`)
process.stdout.write(`  仓库：${REPO_ROOT}\n`)
process.stdout.write(`  运行目录：${runtimeDir}\n`)
process.stdout.write(`  DSH home：${dshHome}\n`)

if (!existsSync(runtimeDir)) mkdirSync(dirname(runtimeDir), { recursive: true })

if (options.check) {
  await selfCheck()
  process.exit(0)
}

prepareRuntimeDir()

if (!options.link && !existsSync(join(runtimeDir, 'package.json'))) {
  fail(
    `--no-link 表示运行目录已准备好，但 ${runtimeDir} 里没有 package.json。\n`
    + '  把仓库拷到该目录，或去掉 --no-link 让本脚本创建链接。',
  )
}

const runtimeIsRepo = resolve(realpathSafe(runtimeDir)) === resolve(realpathSafe(REPO_ROOT))
const installCwd = runtimeIsRepo ? REPO_ROOT : runtimeDir

if (!options.skipInstall && (options.force || !existsSync(join(installCwd, 'node_modules')))) {
  step('安装依赖（npm install）')
  runNpm(['install', '--no-audit', '--no-fund'], installCwd)
} else {
  info('依赖已存在，跳过 npm install（要重装加 --force）')
}

if (!options.skipBuild) {
  step('构建（npm run build）')
  runNpm(['run', 'build'], installCwd)
}

await selfCheck()

if (options.install) {
  registerIntoProfile(options.profile?.trim() || process.env.DSH_PROFILE?.trim() || 'web')
} else {
  process.stdout.write(
    '\n下一步（二选一）：\n'
    + `  · 让本脚本代劳：node setup.mjs --install\n`
    + '  · 或打开 DSH：插件 → 添加插件 → 选择本仓库目录\n',
  )
}

process.stdout.write(`\n✓ ${PACKAGE_NAME} 已就绪\n\n`)

function realpathSafe(path) {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}
