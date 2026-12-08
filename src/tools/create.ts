import { writeXMindFile } from '../core/xmind-io.js';
import { buildSheet } from '../core/xmind-enhance.js';
import type { CreateMindMapInput } from '../core/types.js';
import { defaultFilename, expandUser, getDefaultOutputPath } from '../core/utils.js';
import { execSync } from 'node:child_process';
import { join } from 'node:path';

/**
 * 用系统默认程序打开生成的文件。
 *
 * 上游只写了 macOS 的 `open`，在 Windows / Linux 上会静默失败；
 * 这里按平台选择命令，失败仍然忽略（没装 XMind 不该让建图失败）。
 */
function openWithSystemViewer(filepath: string): void {
  try {
    if (process.platform === 'win32') {
      // `start` 是 cmd 内建命令，必须经 cmd.exe；第一个空参数是窗口标题占位
      execSync(`cmd /c start "" "${filepath}"`, { stdio: 'ignore' });
    } else if (process.platform === 'darwin') {
      execSync(`open "${filepath}"`, { stdio: 'ignore' });
    } else {
      execSync(`xdg-open "${filepath}"`, { stdio: 'ignore' });
    }
  } catch {
    // 没装 XMind 或没有图形会话时忽略
  }
}

export async function createMindMap(input: CreateMindMapInput): Promise<string> {
  if (!input.title || input.title.trim() === '') {
    throw new Error('Mind map title is required');
  }
  if (!input.topics || input.topics.length === 0) {
    throw new Error('At least one topic is required');
  }

  // Build sheet using the full-featured builder from xmind-enhance
  // This handles ALL features: themes, summaries, boundaries, callouts,
  // floating topics, relationships, markers, styles, folding, etc.
  const sheet = buildSheet(input);

  const outputDir = expandUser(input.outputPath || getDefaultOutputPath());
  const filename = input.filename || defaultFilename(input.title);
  const filepath = join(outputDir, `${filename}.xmind`);

  await writeXMindFile([sheet], filepath);

  if (input.autoOpen !== false) {
    openWithSystemViewer(filepath);
  }

  return JSON.stringify({
    success: true,
    filepath,
    title: input.title,
    topics: input.topics.length,
    relationships: input.relationships?.length ?? 0,
  });
}
