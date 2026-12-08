# dsh-xmind-mcp

把 [XMind Ultimate MCP](https://github.com/Genius-Cai/xmind-ultimate-mcp) 打包成一个
**可直接装进 [DeepSeek Harness](https://github.com/deepseek-ai)**（DSH）的 bundle：
仓库里既有 MCP 服务器源码，也有 DSH 的插件清单与一键部署脚本。装好后模型侧会多出
8 个 `mcp__xmind__*` 工具，用一句话就能生成、读取、翻译、导出 `.xmind` 思维导图。

```
git clone https://github.com/lhlhliuhao/dsh-xmind-mcp.git dsh-xmind-mcp && cd dsh-xmind-mcp && node setup.mjs --install
```

<div align="center">
  <img src="docs/assets/demo-sdlc.png" width="720" alt="由本服务器生成的 SDLC 思维导图">
</div>

## 一键部署

前置：Node.js 20+、npm。要把插件注册进 DSH 还需要 `dsh` 在 PATH 上。

```bash
git clone https://github.com/lhlhliuhao/dsh-xmind-mcp.git
cd dsh-xmind-mcp
node setup.mjs --install
```

`setup.mjs` 会依次：

1. 把 `<DSH_HOME>/data/xmind-ultimate-mcp` **链接**到本仓库（Windows 用 junction，macOS/Linux 用 symlink），
   这样 clone 到任何位置都能被 patch 里的约定路径找到，配置文件不用改；
2. `npm install` 安装依赖；
3. `npm run build`（tsc）产出 `dist/index.js`；
4. 自检：真的以 stdio 起一次服务器、握手、列出工具，确认 8 个工具齐全；
5. `--install` 时再调用 `dsh plugin add` 并把 `dsh-xmind-mcp` 写进 profile 的 `dsh.profile.bundles`。

重启 DSH 后即可使用。**不想自动注册**就省掉 `--install`，然后在 DSH 里
**插件 → 添加插件 → 选择本仓库目录**。

需要代理时照常带上环境变量：`HTTPS_PROXY=http://127.0.0.1:10808 node setup.mjs --install`。

### 常用参数

| 参数 | 作用 |
|---|---|
| `--install` | 注册进 DSH profile（默认 profile 取 `$DSH_PROFILE`，退回 `web`） |
| `--profile <名字>` | 指定注册到哪个 profile |
| `--check` | 只自检，不安装不构建 |
| `--runtime <目录>` | 覆盖运行目录（默认 `<DSH_HOME>/data/xmind-ultimate-mcp`） |
| `--no-link` | 不建链接，运行目录自己准备好 |
| `--force` | 重装依赖；覆盖已存在的运行目录链接 |
| `--skip-install` / `--skip-build` | 跳过对应步骤 |

## 提供的工具

| 模型侧工具 | 作用 |
|---|---|
| `mcp__xmind__create_mind_map` | 全功能建图：层级主题、边界、关系线、摘要、标注、浮动主题、标记、标签、笔记、样式、4 套主题、10 种结构 |
| `mcp__xmind__create_from_text` | 缩进大纲 → `.xmind`（每 4 个空格一级） |
| `mcp__xmind__read_xmind` | 把 `.xmind` 读成文本或 JSON |
| `mcp__xmind__analyze_xmind` | 节点数、深度、分支度、不均衡度 + 优化建议 |
| `mcp__xmind__convert_to_xmind` | CSV / Markdown / JSON / YAML → `.xmind` |
| `mcp__xmind__translate_xmind` | 按映射表翻译节点标题，另存新文件 |
| `mcp__xmind__export_xmind` | `.xmind` → Markdown / JSON |
| `mcp__xmind__list_xmind_files` | 扫描目录中的 `.xmind` |

## 用法

直接说人话即可：

```
帮我做一个项目启动会的思维导图，存到 D:\XMind\输出
把这个 CSV 转成思维导图
读一下 D:\XMind\输出\xxx.xmind，看看结构合不合理
```

几个约定：

- **输出目录**：不传 `outputPath` 时写到 `~/Desktop/XMind`，目录自动创建。
- **文件名**：不传 `filename` 时由标题推导；纯中文标题会回退成 `mindmap-<日期>-<时间>.xmind`，
  不会出现一串横杠。想固定名字就显式传 `filename`。
- **打开文件**：`autoOpen` 默认 `true`，Windows 走 `start`、macOS 走 `open`、Linux 走 `xdg-open`；
  没装 XMind 时静默忽略，不影响建图。

## 配置

`cordis.patch.yml` 里没有任何绝对路径，靠两组环境变量与一个约定目录：

| 变量 | 含义 | 默认 |
|---|---|---|
| `XMIND_MCP_HOME` | 服务器运行目录（`cwd`） | `<DSH_HOME>/data/xmind-ultimate-mcp` |
| `XMIND_MCP_NODE` | 运行服务器的 node | 跑 DSH 的那个 node（`process.execPath`） |
| `DSH_HOME` | DSH 用户目录 | `~/.dsh` |
| `DSH_PROFILE` | 注册到哪个 profile | `web` |

patch 的写法（`!!js` 是 Cordis Loader 的表达式标签）：

```yaml
command: !!js process.env.XMIND_MCP_NODE ?? process.execPath
args:
  - dist/index.js
cwd: !!js process.env.XMIND_MCP_HOME ?? dshHomePath('data', 'xmind-ultimate-mcp')
```

## 目录结构

```
dsh-xmind-mcp/
├── cordis.patch.yml     # DSH bundle 补丁：插入 dsh-mcp-client 行
├── package.json         # 单包同时是 npm 包、MCP 服务器与 DSH bundle
├── setup.mjs            # 一键部署助手
├── src/                 # MCP 服务器源码（8 个工具 + 转换器）
├── tests/smoke.mjs      # 不起 DSH 的冒烟测试
├── locale/              # 插件页文案（en / zh）
├── icon.svg
├── docs/
│   ├── MIGRATION.md     # 从上游源码到本仓库的改造记录
│   ├── assets/          # demo 截图
│   ├── plans/           # 上游设计稿
│   └── skill/xmind.md   # 上游 XMind 最佳实践速查
├── NOTICE.md            # 来源与许可归属
└── LICENSE
```

## 开发

```bash
npm install
npm run build      # tsc → dist/
npm test           # 冒烟测试：握手 + 建图 + 读回 + 错误处理
npm run check      # 按 DSH 的解析结果做一次端到端自检
npm run dev        # tsc --watch
```

改了源码后重新 `npm run build`，再在 DSH 里重新启用 `xmind-mcp` 这一行（或重启 DSH）即可生效。

## 已知限制

- `convert_to_xmind` 偏弱：简单 CSV 正确，Markdown 不解析标题层级，JSON/YAML 只摊平顶层键值；
  `.docx`/`.xlsx` 尚未接线（上游 Roadmap 已注明）。
- `.xmind` 通常没有注册文件关联，双击打不开时用 XMind 的「文件 → 打开」。
- 8 个工具的模式会进入每次模型请求（约 7 KB），在意上下文时可在
  `dsh-mcp-client` 行上改用 `toolLoading: on-demand`。

## 来源与许可

见 [NOTICE.md](NOTICE.md)：MCP 服务器实现派生自 Genius-Cai/xmind-ultimate-mcp（MIT），
本仓库在其上增加了 DSH bundle 打包层与可移植性修复，改造过程记录在
[docs/MIGRATION.md](docs/MIGRATION.md)。整体沿用 MIT 许可。
