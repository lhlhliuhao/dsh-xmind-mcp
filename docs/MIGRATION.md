# 从上游源码到 dsh-xmind-mcp：改造记录

> 记录把 `Genius-Cai/xmind-ultimate-mcp`（上游，基线提交 `4e71591`）改造成
> 可以直接安装进 DeepSeek Harness（DSH）的独立仓库 `dsh-xmind-mcp` 所做的事。
> 结论先行：**服务器业务逻辑基本没动**，改造集中在「打包成 DSH bundle」和
> 「消除机器相关的硬编码」两件事上。

## 1. 起点：上游是什么

上游是一个面向 Claude Code 的 MCP 服务器，`src/` 下用 TypeScript 实现了 8 个工具，
通过 stdio 输出 JSON-RPC，用 `jszip` 直接读写 `.xmind`（本质是 ZIP + `content.json`）：

| 文件 | 职责 |
|---|---|
| `src/index.ts` | MCP 入口：工具声明（`TOOLS` bul 大 JSON Schema）、`tools/list`、`tools/call` 分发 |
| `src/tools/*.ts` | 8 个工具的实现，每个返回 JSON 字符串 |
| `src/core/xmind-io.ts` | 读写 `.xmind`（`content.json` / `manifest.json` / `metadata.json`） |
| `src/core/xmind-enhance.ts` | 主题构建器：结构、主题、边界、关系线、摘要、标注、浮动主题、折叠 |
| `src/core/parser.ts` | XMindMark 缩进语法解析 |
| `src/converters/*.ts` | 格式转换器（Markdown / Word / Excel / CSV / JSON / YAML） |

上游 README 给的部署方式是：`npm install` → `npm run build` → `claude mcp add ...`。
它在 Claude Code 里能用，但拿到 DSH 里有两类问题：

1. **没有可安装的形态**：DSH 认的是 bundle（`package.json` 里 `dsh.bundle.patch`
   + 一份 `cordis.patch.yml`），上游只有「纯 MCP 服务器」。
2. **路径写死**：`claude mcp add` 那一行需要绝对路径，换机器就得手改。

## 2. 第一步：把包改成 DSH bundle

DSH 的 MCP 由 `@deepseek-ai/dsh-mcp-client` 这一行插件负责，它按配置起子进程、
把服务器工具注册成 `mcp__<serverName>__<tool>`。于是新增：

```yaml
# cordis.patch.yml
- insert:
    - id: xmind-mcp
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: xmind
        transport: stdio
        command: !!js process.env.XMIND_MCP_NODE ?? process.execPath
        args: [dist/index.js]
        cwd: !!js process.env.XMIND_MCP_HOME ?? dshHomePath('data', 'xmind-ultimate-mcp')
        toolCallTimeoutMs: 120000
        startupTimeoutMs: 30000
        failOnStartupError: true
```

要点：

- `!!js` 是 Cordis Loader 的表达式标签，在插件 context 里求值，可用 `process` 与
  `dshHomePath`/`dshPath`；**不可用** `require` / `import.meta`（实测 `with(ctx){eval}` 语义）。
  所以路径只能用 `process.execPath`、环境变量、`dshHomePath` 这几样拼出来。
- `args` 是相对 `cwd` 交给 node 的，入口因此也不需要绝对路径。
- `failOnStartupError: true`：服务器起不来就让这一行激活失败，便于暴露问题，
  而不是静默地"没有工具"。

同时补齐 bundle 的展示与工程文件：`locale/en.json`、`locale/zh.json`（插件页标题与描述）、
`icon.svg`、`package.json` 里的 `dsh.bundle.patch` 与 `exports`/`files`。

## 3. 第二步：源码可移植性修复

上游代码里有两处 macOS 假设，在 Windows 上会静默出错，顺手修掉：

### 3.1 `autoOpen` 只认 macOS

```ts
// 上游 src/tools/create.ts
execSync(`open "${filepath}"`, { stdio: 'ignore' });   // Windows 上是 crab，静默失败
```

改成按平台分派，失败仍然吞掉（没装 XMind 不该让建图失败）：

```ts
if (process.platform === 'win32') {
  execSync(`start "" "${filepath}"`, { stdio: 'ignore', shell: true });
} else if (process.platform === 'darwin') {
  execSync(`open "${filepath}"`, { stdio: 'ignore' });
} else {
  execSync(`xdg-open "${filepath}"`, { stdio: 'ignore' });
}
```

### 3.2 中文标题会生成 `------.xmind`

```ts
// 上游：非 ASCII 全部变横杠
const filename = input.filename || input.title.replace(/[^a-z0-9]/gi, '-').toLowerCase();
```

「项目管理」→ `----`。现在抽成 `src/core/utils.ts` 的 `defaultFilename()`：
先折叠成 slug，**长度不足 2 就回退成 `mindmap-YYYYMMDD-HHmmss`**，
`create_mind_map` 与 `create_from_text` 都用它。

## 4. 第三步：合成单仓库 + 一键部署

上游是「源码仓库」、bundle 是「另一个目录」——两份东西容易走散。现在合成**一个 npm 包**：

- 同一个 `package.json` 既是 npm 包（`bin`/`files`/`exports`），又是 DSH bundle（`dsh.bundle.patch`）；
- 同一个 `dist/` 既是 MCP 服务器入口，也是 patch 里 `args` 指向的入口；
- 新增 `setup.mjs` 与 `tests/smoke.mjs`。

`setup.mjs` 解决「clone 到任何路径都能被 patch 找到」：

```mermaid
flowchart LR
  A["git clone 到任意目录"] --> B["node setup.mjs"]
  B --> C["链接到 DSH_HOME/data/xmind-ultimate-mcp"]
  C --> D["npm install + npm run build"]
  D --> E["自检：起服务器、握手、列工具"]
  E --> F["--install：写进 profile 的 dsh.profile.bundles"]
  F --> G["重启 DSH → mcp__xmind__* 可用"]
```

自检不是走过场：它把「patch 里那三个值（node / 相对入口 / cwd）」真的解析一遍并起进程，
所以它失败就等价于 DSH 会失败。`node setup.mjs --check` 可以单独重跑。

## 5. 验证记录

| 项目 | 结果 |
|---|---|
| `npm install` / `npm run build` | 退出码 0（TypeScript 5.9，产物 `dist/index.js`） |
| `tools/list` | 8 个工具，JSON Schema 合计约 7.1 KB |
| 7 个工具功能 | `create_mind_map` / `create_from_text` / `read_xmind` / `analyze_xmind` / `translate_xmind` / `export_xmind` / `list_xmind_files` 均正常 |
| 生成的 `.xmind` | XMind 26.4 打开正常：标题样式、优先级标记、标签、关系线、主题配色都完整 |
| DSH 端到端 | 装进 web profile 后，另一个会话里真实调用 `mcp__xmind__create_mind_map` → `read_xmind` → `analyze_xmind` 全部成功 |
| `npm test` | 握手 / 工具集 / 纯中文标题回退 / 建图读回 / 错误处理 全通过 |

## 6. 与上游的差异清单

| 文件 | 动作 |
|---|---|
| `package.json` | 合并：加 `dsh.bundle.patch`、`exports`/`files`/`scripts`/`engines`，依赖集合不变 |
| `cordis.patch.yml` | 新增：插入 `dsh-mcp-client` 行 |
| `setup.mjs` | 新增：一键部署助手（链接 / 安装 / 构建 / 自检 / 注册） |
| `tests/smoke.mjs` | 新增：不依赖 DSH 的冒烟测试 |
| `locale/en.json`、`locale/zh.json`、`icon.svg` | 新增：插件页展示信息 |
| `src/core/utils.ts` | 修改：新增 `defaultFilename()` |
| `src/tools/create.ts` | 修改：跨平台 `autoOpen`、用 `defaultFilename()` |
| `src/tools/create-from-text.ts` | 修改：用 `defaultFilename()` |
| `README.md` | 重写：面向「clone 后一键部署」 |
| `docs/MIGRATION.md`（本文件） | 新增 |
| `NOTICE.md`、`LICENSE` | 新增：上游归属与 MIT 许可 |
| `skill/xmind.md` → `docs/skill/xmind.md` | 移动：作为参考资料，不再是 Claude Code 的 skill 安装步骤 |
| 其余 `src/**`、`docs/plans`、`docs/assets` | 未改动 |

## 7. 没动的地方与已知坑

- `convert_to_xmind` 的转换质量仍是上游水平：简单 CSV 对，Markdown 不解析标题层级，
  JSON/YAML 只摊平顶层键值；`word.ts`/`excel.ts` 写好了但没接线（传 `.docx`/`.xlsx` 会报
  `Unsupported file format`）。想修的话从 `src/tools/convert.ts` 的 format 分派入手。
- `.xmind` 文件关联通常没注册，双击打不开；`autoOpen` 只是尽力而为。
- 8 个工具的模式每次请求都会带上（约 7 KB / 近 2000 token）；
  上下文敏感时可给 `dsh-mcp-client` 行加 `toolLoading: on-demand`。

## 8. 怎么跟上游同步

```bash
git remote add upstream https://github.com/Genius-Cai/xmind-ultimate-mcp.git
git fetch upstream
git diff --src-prefix=a/ --dst-prefix=b/ HEAD:src upstream/master:src   # 先看差异
git checkout upstream/master -- src/core src/converters                 # 只取源码改动
npm run build && npm test
```

不要整仓 merge：上游的 `package.json`、`README.md`、`tsconfig.json` 会被覆盖回 Claude Code 版本。
