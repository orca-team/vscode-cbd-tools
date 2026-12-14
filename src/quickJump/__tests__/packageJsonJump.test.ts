import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { quickJumpToPackageJson } from '../quickJumpUtils';

describe('quickJumpToPackageJson', () => {
  let tempRoot: string;
  let workspaceRoot: string;

  function writeFile(...parts: string[]): string {
    const filePath = join(tempRoot, ...parts);
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, '{}');
    return filePath;
  }

  beforeEach(() => {
    tempRoot = mkdtempSync(join(tmpdir(), 'cbd-package-jump-'));
    workspaceRoot = join(tempRoot, 'workspace');
  });

  afterEach(() => {
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it('prefers a manifest alongside the active file', () => {
    const currentFile = writeFile('workspace', 'src', 'app.ts');
    const manifest = writeFile('workspace', 'src', 'package.json');
    writeFile('workspace', 'package.json');

    expect(quickJumpToPackageJson(currentFile, workspaceRoot)).toBe(manifest);
  });

  it('finds the nearest parent manifest in a monorepo', () => {
    const currentFile = writeFile('workspace', 'packages', 'ui', 'src', 'button.ts');
    const manifest = writeFile('workspace', 'packages', 'ui', 'package.json');
    writeFile('workspace', 'package.json');

    expect(quickJumpToPackageJson(currentFile, workspaceRoot)).toBe(manifest);
  });

  it('includes the workspace root and skips a directory named package.json', () => {
    const currentFile = writeFile('workspace', 'src', 'app.ts');
    mkdirSync(join(workspaceRoot, 'src', 'package.json'));
    const manifest = writeFile('workspace', 'package.json');

    expect(quickJumpToPackageJson(currentFile, workspaceRoot)).toBe(manifest);
  });

  it('does not search above the workspace root', () => {
    const currentFile = writeFile('workspace', 'src', 'app.ts');
    writeFile('package.json');

    expect(quickJumpToPackageJson(currentFile, workspaceRoot)).toBe('');
  });

  it('searches parent directories for a file opened outside a workspace', () => {
    const currentFile = writeFile('standalone', 'src', 'app.ts');
    const manifest = writeFile('package.json');

    expect(quickJumpToPackageJson(currentFile)).toBe(manifest);
  });
});
