import { existsSync, statSync } from 'fs';
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'path';
import { resolveIndexForwardTarget } from './indexForwardUtils';

/**
 * 根据当前文件名称，替换文件后缀，如果文件存在，则返回文件路径，否则返回空字符串
 * @param currentFile 当前文件路径
 * @param extensions 后缀名称
 */
export function quickJumpByExtensions(currentFile: string, extensions: string[]): string {
  const dirPath = dirname(currentFile);
  const fileName = basename(currentFile);

  const parts = fileName.split('.');
  const possibleFileNames: string[] = [];
  if (parts.length === 2) {
    // 只有一个 dot
    for (const extension of extensions) {
      possibleFileNames.push(`${parts[0]}${extension}`);
    }
  } else {
    // 有多个 dot，但我只尝试替换两次
    for (const extension of extensions) {
      possibleFileNames.push(parts.slice(0, -2).join('.') + extension);
    }

    for (const extension of extensions) {
      possibleFileNames.push(parts.slice(0, -1).join('.') + extension);
    }
  }

  // 检查所有可能的文件名
  for (const newFileName of possibleFileNames) {
    const newFilePath = `${dirPath}/${newFileName}`;
    if (existsSync(newFilePath)) {
      return newFilePath;
    }
  }

  return '';
}

export function quickJumpToJs(currentFile: string): string {
  return quickJumpByExtensions(currentFile, ['.ts', '.tsx', '.js', '.jsx']);
}

export function quickJumpToCss(currentFile: string): string {
  return quickJumpByExtensions(currentFile, ['.less', '.module.less', '.scss', '.module.scss', '.css', '.module.css']);
}

export function quickJumpToVue(currentFile: string): string {
  return quickJumpByExtensions(currentFile, ['.vue', '.html']);
}

/** 从当前文件所在目录逐层向上查找，包含工作区根目录或文件系统根目录。 */
export function quickJumpToPackageJson(currentFile: string, workspaceRoot?: string): string {
  let currentDir = dirname(resolve(currentFile));
  const root = workspaceRoot ? resolve(workspaceRoot) : parse(currentDir).root;
  let relativePath = relative(root, currentDir);

  while (relativePath !== '..' && !relativePath.startsWith(`..${sep}`) && !isAbsolute(relativePath)) {
    const packageJsonPath = join(currentDir, 'package.json');
    try {
      if (statSync(packageJsonPath).isFile()) {
        return packageJsonPath;
      }
    } catch (error) {
      const { code } = error as { code?: string };
      if (code !== 'ENOENT' && code !== 'ENOTDIR') {
        throw error;
      }
    }

    if (relativePath === '') {
      break;
    }

    currentDir = dirname(currentDir);
    relativePath = relative(root, currentDir);
  }

  return '';
}

export function quickJumpToIndex(currentFile: string, rootPath: string): string {
  const indexFileNames = ['index.ts', 'index.tsx', 'index.js', 'index.jsx', 'index.vue'];
  const root = resolve(rootPath);
  let currentDir = dirname(currentFile);
  const fileName = basename(currentFile).toLowerCase();

  if (indexFileNames.includes(fileName)) {
    currentDir = dirname(currentDir);
  }

  let relativePath = relative(root, currentDir);
  while (!relativePath.startsWith('..') && !isAbsolute(relativePath)) {
    for (const indexFileName of indexFileNames) {
      const indexFilePath = `${currentDir}/${indexFileName}`;
      if (existsSync(indexFilePath)) {
        // 当前目录入口保持原行为；只有外层入口才识别默认导出转发。
        return resolve(currentDir) === resolve(dirname(currentFile))
          ? indexFilePath
          : resolveIndexForwardTarget(indexFilePath, currentFile, root);
      }
    }

    if (resolve(currentDir) === root) {
      break;
    }

    currentDir = dirname(currentDir);
    relativePath = relative(root, currentDir);
  }

  return '';
}
