import { homedir } from 'node:os';

export function expandUser(path: string): string {
  if (path.startsWith('~')) {
    return homedir() + path.slice(1);
  }
  return path;
}

export function getDefaultOutputPath(): string {
  return '~/Desktop/XMind';
}

const pad = (value: number): string => String(value).padStart(2, '0');

/**
 * 由标题推导默认文件名。
 *
 * ASCII 字母数字以外的字符会被折叠成 `-`，因此纯中文标题会得到空串——
 * 这时退回带时间戳的名字，而不是写出 `------.xmind` 这种文件。
 */
export function defaultFilename(title: string): string {
  const slug = title
    .replace(/[^a-z0-9]/gi, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  if (slug.length >= 2) {
    return slug.toLowerCase();
  }

  const now = new Date();
  return `mindmap-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
    + `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}
