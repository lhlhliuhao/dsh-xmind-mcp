# XMind Ultimate MCP Server + Skill Design

**Date**: 2026-03-01
**Status**: Approved

## Goal

Build the most comprehensive XMind MCP Server for Claude Code, combining the best features from all existing projects, plus a Skill for best practices guidance.

## Reference Projects

| Project | Language | Key Features | Stars |
|---------|----------|--------------|-------|
| xmind-generator (official SDK) | TS | Core generation: topics, notes, labels, markers, relationships, summaries, images | 50 |
| xmindmark (official markup) | TS | Text→xmind, SVG rendering | 61 |
| BangyiZhang/xmind-generator-mcp | TS | Basic MCP create | 29 |
| Master-Frank/XmindMcp | Python | Read/write/analyze/convert/translate | 13 |
| xmindltd/mapify-mcp-server | TS | Cloud-based, multi-source input (requires API key) | - |

## Architecture

### Part 1: MCP Server (`xmind-ultimate-mcp`)

**Runtime**: TypeScript / Node.js
**Base**: `xmind-generator` (official SDK) + direct `content.json` manipulation for unsupported features

#### 8 MCP Tools

1. **create_mind_map** — Full-feature creation with ALL XMind elements
2. **create_from_text** — Markdown/XmindMark text → .xmind
3. **read_xmind** — Read .xmind file content as structured JSON
4. **analyze_xmind** — Structure analysis + optimization suggestions
5. **convert_to_xmind** — Word/Excel/CSV/JSON/YAML → .xmind
6. **translate_xmind** — Multi-language node title translation
7. **export_xmind** — .xmind → Markdown/JSON export
8. **list_xmind_files** — Directory scan for .xmind files

#### XMind Feature Coverage (100%)

**Via SDK** (xmind-generator):
- Hierarchical topics (attached children)
- Notes, Labels, Markers (Priority/Task/Arrow/Flag)
- Relationships (labeled connections between any two topics)
- Summaries (bracket grouping of siblings)
- Images (Buffer/ArrayBuffer/base64)
- Multiple sheets (multi-canvas)

**Via direct content.json** (SDK gaps):
- Boundaries (visual grouping boxes)
- Floating Topics (detached children with position)
- Callouts (annotation bubbles)
- Structure Classes: Mind Map, Logic Chart, Org Chart, Tree Chart, Fishbone, Timeline, Matrix
- Themes & Styles (colors, shapes, fonts)
- Markdown Notes (2024+ format)

#### Dependencies

```json
{
  "xmind-generator": "^1.0.1",
  "@modelcontextprotocol/sdk": "latest",
  "mammoth": "^1.6.0",
  "xlsx": "^0.18.5",
  "csv-parse": "^5.5.0",
  "yaml": "^2.3.0",
  "jszip": "^3.10.1"
}
```

### Part 2: Skill (`xmind`)

**Trigger**: "思维导图", "mind map", "xmind", "导图", "brainstorm map"
**Location**: `~/.claude/skills/xmind.md`

#### Content

- Scenario → Structure auto-matching (brainstorm→mindmap, project→orgchart, causality→fishbone, etc.)
- Node organization best practices (7±2 branches, max 4 levels, markers for priority)
- Style recommendations by use case
- Output path defaults and auto-open behavior
- XmindMark syntax quick reference

## File Structure

```
xmind-ultimate-mcp/
├── src/
│   ├── index.ts              # MCP server entry
│   ├── tools/
│   │   ├── create.ts         # create_mind_map
│   │   ├── create-from-text.ts # create_from_text (xmindmark parser)
│   │   ├── read.ts           # read_xmind
│   │   ├── analyze.ts        # analyze_xmind
│   │   ├── convert.ts        # convert_to_xmind (multi-format)
│   │   ├── translate.ts      # translate_xmind
│   │   ├── export.ts         # export_xmind
│   │   └── list.ts           # list_xmind_files
│   ├── core/
│   │   ├── xmind-io.ts       # .xmind ZIP read/write
│   │   ├── xmind-enhance.ts  # Post-process content.json for SDK gaps
│   │   ├── parser.ts         # xmindmark syntax parser
│   │   └── types.ts          # TypeScript interfaces
│   └── converters/
│       ├── markdown.ts
│       ├── word.ts
│       ├── excel.ts
│       ├── csv.ts
│       ├── json.ts
│       └── yaml.ts
├── package.json
├── tsconfig.json
└── README.md
```
