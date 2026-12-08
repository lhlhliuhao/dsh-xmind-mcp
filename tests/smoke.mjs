#!/usr/bin/env node
/**
 * 冒烟测试：不需要 DSH，直接以 stdio 客户端身份跑一遍服务器。
 *
 *   node tests/smoke.mjs
 *
 * 覆盖：initialize 握手、tools/list 工具集、中文标题的默认文件名回退、
 * create_from_text → read_xmind 往返。全部通过退出码 0。
 */

import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const ENTRY = join(ROOT, 'dist', 'index.js')
const EXPECTED_TOOLS = [
  'create_mind_map', 'create_from_text', 'read_xmind', 'analyze_xmind',
  'convert_to_xmind', 'translate_xmind', 'export_xmind', 'list_xmind_files',
]

let failures = 0
function check(condition, label, detail = '') {
  if (condition) {
    process.stdout.write(`  ✓ ${label}\n`)
  } else {
    failures++
    process.stdout.write(`  ✗ ${label}${detail ? ` — ${detail}` : ''}\n`)
  }
}

if (!existsSync(ENTRY)) {
  process.stderr.write(`✗ 缺少构建产物 ${ENTRY}，先执行 npm run build\n`)
  process.exit(1)
}

class Client {
  #child
  #buffer = ''
  #pending = new Map()
  #nextId = 1

  constructor(entry, cwd) {
    this.#child = spawn(process.execPath, [entry], { cwd, stdio: ['pipe', 'pipe', 'pipe'] })
    this.#child.stdout.setEncoding('utf8')
    this.#child.stdout.on('data', (chunk) => {
      this.#buffer += chunk
      let index
      while ((index = this.#buffer.indexOf('\n')) >= 0) {
        const line = this.#buffer.slice(0, index).trim()
        this.#buffer = this.#buffer.slice(index + 1)
        if (!line) continue
        let message
        try {
          message = JSON.parse(line)
        } catch {
          continue
        }
        const resolve = this.#pending.get(message.id)
        if (resolve) {
          this.#pending.delete(message.id)
          resolve(message)
        }
      }
    })
    this.stderr = ''
    this.#child.stderr.setEncoding('utf8')
    this.#child.stderr.on('data', (chunk) => { this.stderr += chunk })
  }

  request(method, params) {
    const id = this.#nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${method} 超时`)), 20_000)
      this.#pending.set(id, (message) => { clearTimeout(timer); resolve(message) })
      this.#child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
    })
  }

  notify(method, params) {
    this.#child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`)
  }

  async call(name, args) {
    const response = await this.request('tools/call', { name, arguments: args })
    if (response.error) throw new Error(response.error.message)
    return response.result?.content?.[0]?.text ?? ''
  }

  close() {
    this.#child.kill()
  }
}

const workDir = mkdtempSync(join(tmpdir(), 'dsh-xmind-mcp-'))
const client = new Client(ENTRY, ROOT)

try {
  process.stdout.write('握手\n')
  const init = await client.request('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'smoke', version: '1' },
  })
  client.notify('notifications/initialized', {})
  check(init.result?.serverInfo?.name === 'xmind-ultimate-mcp', 'initialize 返回 serverInfo', JSON.stringify(init.error ?? init.result))

  process.stdout.write('工具集\n')
  const tools = await client.request('tools/list', {})
  const names = (tools.result?.tools ?? []).map(tool => tool.name).sort()
  check(
    JSON.stringify(names) === JSON.stringify([...EXPECTED_TOOLS].sort()),
    `暴露 ${EXPECTED_TOOLS.length} 个工具`,
    names.join(', '),
  )

  process.stdout.write('中文标题的默认文件名\n')
  const created = JSON.parse(await client.call('create_from_text', {
    content: '项目管理\n    启动\n    计划\n    收尾\n',
    outputPath: workDir,
  }))
  const basename = created.filepath.split(/[\\/]/).pop()
  check(created.success === true, 'create_from_text 成功', JSON.stringify(created))
  check(
    /^mindmap-\d{8}-\d{6}\.xmind$/.test(basename),
    '纯中文标题回退为 mindmap-<时间戳>.xmind',
    basename,
  )

  process.stdout.write('读回内容\n')
  const read = await client.call('read_xmind', { filepath: created.filepath, format: 'text' })
  check(read.includes('项目管理') && read.includes('计划'), 'read_xmind 读回主题层级', read.slice(0, 120))

  process.stdout.write('文件与目录\n')
  const files = readdirSync(workDir)
  check(files.length === 1, '输出目录只有生成的文件', files.join(', '))
  check(statSync(created.filepath).size > 0, '文件非空')

  process.stdout.write('错误处理\n')
  const missing = await client.request('tools/call', {
    name: 'read_xmind',
    arguments: { filepath: join(workDir, 'not-exists.xmind') },
  })
  check(Boolean(missing.error), '读取不存在的文件返回错误而不是假成功')
} catch (error) {
  failures++
  process.stdout.write(`  ✗ 异常：${error.message}\n`)
  if (client.stderr) process.stdout.write(`  server stderr: ${client.stderr.trim()}\n`)
} finally {
  client.close()
  rmSync(workDir, { recursive: true, force: true })
}

process.stdout.write(failures === 0 ? '\n全部通过\n' : `\n${failures} 项失败\n`)
process.exit(failures === 0 ? 0 : 1)
