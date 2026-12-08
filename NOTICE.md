# 来源与归属

本仓库的 MCP 服务器实现（`src/`、`docs/assets/`、`docs/plans/`、`docs/skill/xmind.md`）
派生自 [Genius-Cai/xmind-ultimate-mcp](https://github.com/Genius-Cai/xmind-ultimate-mcp)，
基线为提交 `4e71591`（"add README, skill, and demo screenshots"）。上游 README 声明以
MIT 许可发布；本仓库沿用该许可（见 `LICENSE`），并保留原始 demo 截图与设计稿。

本仓库新增的部分：

- DSH bundle 打包层：`cordis.patch.yml`、`locale/`、`icon.svg`、`setup.mjs`、`tests/smoke.mjs`
- 可移植性修复（见 `docs/MIGRATION.md`）：跨平台打开文件、纯中文标题的默认文件名回退
- 工程化调整：`package.json` 合并为单包、`.gitignore`、README 与迁移说明

如果上游后续更新，可以把它加为远程仓库后合并：

```bash
git remote add upstream https://github.com/Genius-Cai/xmind-ultimate-mcp.git
git fetch upstream
# 只挑需要的源码改动，避免把上游的 package.json / README 覆盖回来
git checkout upstream/master -- src/core src/converters
```

> 发布到自己的仓库前，请把 `LICENSE` 里的版权行改成你希望的署名主体。
