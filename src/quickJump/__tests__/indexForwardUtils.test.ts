import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import { tmpdir } from 'os';
import { basename, dirname, join, resolve } from 'path';
import { resolveIndexForwardTarget } from '../indexForwardUtils';
import { quickJumpToIndex } from '../quickJumpUtils';

describe('resolveIndexForwardTarget', () => {
  let tempDir: string;
  let rootPath: string;
  let indexFile: string;
  let currentFile: string;

  function writeFile(relativePath: string, content = 'export default function HomePage() {}'): string {
    const filePath = join(rootPath, relativePath);
    fs.mkdirSync(dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
    return filePath;
  }

  function forward(content: string, extension = '.ts'): string {
    indexFile = writeFile(`index${extension}`, content);
    return resolveIndexForwardTarget(indexFile, currentFile, rootPath);
  }

  beforeEach(() => {
    tempDir = fs.mkdtempSync(join(tmpdir(), 'cbd-index-forward-test-'));
    rootPath = join(tempDir, 'workspace');
    currentFile = writeFile('child/current.tsx');
    indexFile = join(rootPath, 'index.ts');
  });

  afterEach(() => {
    // Only remove the exact fixture directory created above, never a derived source path.
    const cleanupPath = resolve(tempDir);
    if (cleanupPath !== tempDir ||
      dirname(cleanupPath) !== resolve(tmpdir()) ||
      !basename(cleanupPath).startsWith('cbd-index-forward-test-') ||
      !fs.lstatSync(cleanupPath).isDirectory() ||
      fs.lstatSync(cleanupPath).isSymbolicLink()) {
      throw new Error(`Refusing unsafe fixture cleanup: ${cleanupPath}`);
    }
    fs.rmSync(cleanupPath, { recursive: true, force: true });
  });

  describe('forwarding syntax', () => {
    it.each([
      'import HomePage from \'./HomePage\';\nexport default HomePage;',
      'import Page from \'./HomePage\';\nexport default Page;',
      'import HomePage from \'./HomePage\';\nexport { HomePage };\nexport default HomePage;',
      'import { HomePage } from \'./HomePage\';\nexport default HomePage;',
      'import { HomePage as Page } from \'./HomePage\';\nexport default Page;',
      'import { default as Page } from \'./HomePage\';\nexport default Page;',
      'export { default } from \'./HomePage\';',
      'export { default as default } from \'./HomePage\';',
    ])('resolves a forwarding entry: %s', (content) => {
      const target = writeFile('HomePage.tsx');
      expect(forward(content)).toBe(target);
    });

    it('permits other imports, reexports and type declarations', () => {
      const target = writeFile('HomePage.tsx');
      expect(forward([
        'import HomePage from \'./HomePage\';',
        'import { helper } from \'./helpers\';',
        'import type { Props } from \'./types\';',
        'export { helper } from \'./helpers\';',
        'export * from \'./types\';',
        'type PageProps = Props;',
        'interface ExtraProps { title: string }',
        'export default HomePage;',
      ].join('\n'))).toBe(target);
    });

    it('permits a value binding alongside a type-only named binding', () => {
      const target = writeFile('HomePage.tsx');
      expect(forward('import { type Props, HomePage } from \'./HomePage\';\nexport default HomePage;')).toBe(target);
    });

    it('follows exactly one hop, even when the target is another forwarding entry', () => {
      const target = writeFile('HomePage.ts', 'export { default } from \'./ActualPage\';');
      writeFile('ActualPage.tsx');
      expect(forward('export { default } from \'./HomePage\';')).toBe(target);
    });
  });

  describe('supported file resolution', () => {
    it.each(['.ts', '.tsx', '.js', '.jsx'])('analyzes an index with %s extension', (extension) => {
      const target = writeFile('HomePage.tsx');
      expect(forward('export { default } from \'./HomePage\';', extension)).toBe(target);
    });

    it.each(['.ts', '.tsx', '.js', '.jsx'])('resolves an extensionless %s target', (extension) => {
      const target = writeFile(`HomePage${extension}`);
      expect(forward('export { default } from \'./HomePage\';')).toBe(target);
    });

    it.each(['.ts', '.tsx', '.js', '.jsx'])('resolves an explicit %s target', (extension) => {
      const target = writeFile(`HomePage${extension}`);
      expect(forward(`export { default } from './HomePage${extension}';`)).toBe(target);
    });

    it.each(['.ts', '.tsx', '.js', '.jsx'])('resolves a directory index%s target', (extension) => {
      const target = writeFile(`HomePage/index${extension}`);
      expect(forward('export { default } from \'./HomePage\';')).toBe(target);
    });

    it('prefers file candidates in TS, TSX, JS, JSX order before directory indexes', () => {
      const candidates = ['HomePage.ts', 'HomePage.tsx', 'HomePage.js', 'HomePage.jsx', 'HomePage/index.ts'];
      candidates.forEach((candidate) => { writeFile(candidate); });
      expect(forward('export { default } from \'./HomePage\';')).toBe(join(rootPath, 'HomePage.ts'));
    });

    it('prefers TS over other directory index variants', () => {
      ['HomePage/index.tsx', 'HomePage/index.js', 'HomePage/index.jsx'].forEach((candidate) => { writeFile(candidate); });
      const target = writeFile('HomePage/index.ts');
      expect(forward('export { default } from \'./HomePage\';')).toBe(target);
    });

    it('resolves relative imports from the index directory, not the current file directory', () => {
      const target = writeFile('pages/HomePage.tsx');
      indexFile = writeFile('pages/index.ts', 'export { default } from \'./HomePage\';');
      expect(resolveIndexForwardTarget(indexFile, currentFile, rootPath)).toBe(target);
    });

    it('allows parent-relative targets that remain within the workspace', () => {
      const target = writeFile('HomePage.tsx');
      indexFile = writeFile('pages/index.ts', 'export { default } from \'../HomePage\';');
      expect(resolveIndexForwardTarget(indexFile, currentFile, rootPath)).toBe(target);
    });

    it.each(['.vue', '.json', '.mjs', '.cjs'])('does not follow unsupported explicit %s targets', (extension) => {
      writeFile(`HomePage${extension}`);
      expect(forward(`export { default } from './HomePage${extension}';`)).toBe(indexFile);
    });

    it('does not analyze a Vue index', () => {
      writeFile('HomePage.tsx');
      expect(forward('export { default } from \'./HomePage\';', '.vue')).toBe(indexFile);
    });

    it('requires a regular file rather than a directory with a file-like name', () => {
      fs.mkdirSync(join(rootPath, 'HomePage.tsx'));
      expect(forward('export { default } from \'./HomePage.tsx\';')).toBe(indexFile);
    });

    it('returns the original path if the index itself is missing', () => {
      expect(resolveIndexForwardTarget(indexFile, currentFile, rootPath)).toBe(indexFile);
    });

    it('returns the original path if the index itself is a directory', () => {
      fs.mkdirSync(indexFile);
      expect(resolveIndexForwardTarget(indexFile, currentFile, rootPath)).toBe(indexFile);
    });
  });

  describe('effective line threshold and parsing', () => {
    it('excludes blank lines and both line and block comments from the threshold', () => {
      const target = writeFile('HomePage.tsx');
      const comments = Array.from({ length: 12 }, (_, i) => `// comment ${i}`).join('\n');
      expect(forward(`${comments}\n\n/*\nblock comment\nwith several lines\n*/\nimport HomePage from './HomePage'; // inline comment\n\nexport default HomePage;`)).toBe(target);
    });

    it('accepts nine effective lines', () => {
      const target = writeFile('HomePage.tsx');
      const declarations = Array.from({ length: 7 }, (_, i) => `type T${i} = string;`);
      expect(forward(['import HomePage from \'./HomePage\';', ...declarations, 'export default HomePage;'].join('\n'))).toBe(target);
    });

    it('rejects exactly ten effective lines', () => {
      writeFile('HomePage.tsx');
      const declarations = Array.from({ length: 8 }, (_, i) => `type T${i} = string;`);
      expect(forward(['import HomePage from \'./HomePage\';', ...declarations, 'export default HomePage;'].join('\n'))).toBe(indexFile);
    });

    it('does not mistake comment markers inside a string for actual comments', () => {
      const target = writeFile('Home//Page.tsx');
      expect(forward('export { default } from \'./Home//Page\';')).toBe(target);
    });

    it.each([
      'import HomePage from \'./HomePage\';\nexport default ;',
      'import HomePage from \'./HomePage\'\nexport default HomePage;\nconst = ;',
      'export { default } from \'./HomePage',
      '/* unclosed comment\nexport { default } from \'./HomePage\';',
      'import HomePage from \'./HomePage\';\nexport default HomePage;\n}',
    ])('falls back for malformed syntax: %s', (content) => {
      writeFile('HomePage.tsx');
      expect(forward(content)).toBe(indexFile);
    });
  });

  describe('non-forwarding entries', () => {
    it.each([
      '',
      '// export { default } from \'./HomePage\';',
      'export { HomePage } from \'./HomePage\';',
      'export * from \'./HomePage\';',
      'import HomePage from \'./HomePage\';',
      'export default HomePage;',
      'import HomePage from \'./HomePage\';\nexport default memo(HomePage);',
      'import HomePage from \'./HomePage\';\nexport default () => HomePage;',
      'import HomePage from \'./HomePage\';\nconst Page = HomePage;\nexport default Page;',
      'import HomePage from \'./HomePage\';\nexport const answer = 42;\nexport default HomePage;',
      'import HomePage from \'./HomePage\';\nfunction setup() {}\nexport default HomePage;',
      'import HomePage from \'./HomePage\';\nclass Setup {}\nexport default HomePage;',
      'import HomePage from \'./HomePage\';\nconsole.log(\'setup\');\nexport default HomePage;',
      'import HomePage from \'./HomePage\';\nif (true) {}\nexport default HomePage;',
      'import HomePage from \'./HomePage\';\nimport \'./setup\';\nexport default HomePage;',
      'import HomePage from \'./HomePage\';\nimport {} from \'./setup\';\nexport default HomePage;',
      'import type HomePage from \'./HomePage\';\nexport default HomePage;',
      'import type { HomePage } from \'./HomePage\';\nexport default HomePage;',
      'import { type HomePage } from \'./HomePage\';\nexport default HomePage;',
      'export type { default } from \'./HomePage\';',
      'export { type default } from \'./HomePage\';',
    ])('keeps the original index: %s', (content) => {
      writeFile('HomePage.tsx');
      expect(forward(content)).toBe(indexFile);
    });
  });

  describe('quickJumpToIndex integration', () => {
    it('opens a current-directory index without following its forward', () => {
      writeFile('child/HomePage.tsx');
      const localIndex = writeFile('child/index.ts', 'export { default } from \'./HomePage\';');
      expect(quickJumpToIndex(currentFile, rootPath)).toBe(localIndex);
    });

    it.each(['.ts', '.tsx', '.js', '.jsx'])('follows an outer index%s to its implementation', (extension) => {
      const target = writeFile('HomePage.tsx');
      writeFile(`index${extension}`, 'import HomePage from \'./HomePage\';\nexport default HomePage;');
      expect(quickJumpToIndex(currentFile, rootPath)).toBe(target);
    });

    it('skips the active index directory and follows the parent index', () => {
      currentFile = writeFile('child/index.ts', 'export { default } from \'./OwnPage\';');
      writeFile('child/OwnPage.tsx');
      const target = writeFile('HomePage.tsx');
      writeFile('index.ts', 'export { default } from \'./HomePage\';');
      expect(quickJumpToIndex(currentFile, rootPath)).toBe(target);
    });

    it('falls back to the parent index when it forwards back to the active index', () => {
      currentFile = writeFile('child/index.ts');
      const parentIndex = writeFile('index.ts', 'export { default } from \'./child/index\';');
      expect(quickJumpToIndex(currentFile, rootPath)).toBe(parentIndex);
    });

    it('falls back to the nearest outer index instead of continuing farther outward', () => {
      currentFile = writeFile('pages/child/current.tsx');
      const nearestIndex = writeFile('pages/index.ts', 'export { default } from \'./MissingPage\';');
      writeFile('index.ts', 'export { default } from \'./HomePage\';');
      writeFile('HomePage.tsx');
      expect(quickJumpToIndex(currentFile, rootPath)).toBe(nearestIndex);
    });
  });

  describe('workspace and identity safety', () => {
    it.each(['./MissingPage', 'some-package', '@/HomePage'])('falls back for an unresolved or non-relative source: %s', (source) => {
      writeFile('HomePage.tsx');
      expect(forward(`export { default } from '${source}';`)).toBe(indexFile);
    });

    it('does not follow an absolute import', () => {
      const target = writeFile('HomePage.tsx');
      expect(forward(`export { default } from '${target}';`)).toBe(indexFile);
    });

    it('rejects a lexical target outside the workspace even with a similar path prefix', () => {
      const outsideDir = join(tempDir, 'workspace-other');
      fs.mkdirSync(outsideDir);
      fs.writeFileSync(join(outsideDir, 'HomePage.tsx'), 'export default 1;');
      expect(forward('export { default } from \'../workspace-other/HomePage\';')).toBe(indexFile);
    });

    it('rejects an index outside the workspace', () => {
      indexFile = join(tempDir, 'outside-index.ts');
      fs.writeFileSync(indexFile, 'export { default } from \'./workspace/HomePage\';');
      writeFile('HomePage.tsx');
      expect(resolveIndexForwardTarget(indexFile, currentFile, rootPath)).toBe(indexFile);
    });

    it('does not forward to the current active file', () => {
      expect(forward('export { default } from \'./child/current\';')).toBe(indexFile);
    });

    it('does not forward to the index itself', () => {
      expect(forward('export { default } from \'./index\';')).toBe(indexFile);
    });

    it('normalizes dot segments before checking current-file identity', () => {
      expect(forward('export { default } from \'./child/../child/current.tsx\';')).toBe(indexFile);
    });

    it('rejects a symlink target that escapes the real workspace boundary', () => {
      const outside = join(tempDir, 'outside.tsx');
      fs.writeFileSync(outside, 'export default 1;');
      fs.symlinkSync(outside, join(rootPath, 'HomePage.tsx'));
      expect(forward('export { default } from \'./HomePage\';')).toBe(indexFile);
    });

    it('rejects a directory symlink that escapes the workspace', () => {
      const outsideDir = join(tempDir, 'outside');
      fs.mkdirSync(outsideDir);
      fs.writeFileSync(join(outsideDir, 'index.ts'), 'export default 1;');
      fs.symlinkSync(outsideDir, join(rootPath, 'HomePage'), 'dir');
      expect(forward('export { default } from \'./HomePage\';')).toBe(indexFile);
    });

    it('rejects a target symlink pointing to the current file', () => {
      fs.symlinkSync(currentFile, join(rootPath, 'HomePage.tsx'));
      expect(forward('export { default } from \'./HomePage\';')).toBe(indexFile);
    });

    it('rejects a target symlink pointing to the index itself', () => {
      fs.symlinkSync(indexFile, join(rootPath, 'HomePage.ts'));
      expect(forward('export { default } from \'./HomePage\';')).toBe(indexFile);
    });

    it('checks current-file identity when the active file uses a symlink path', () => {
      const target = writeFile('HomePage.tsx');
      const currentAlias = join(rootPath, 'child/current-alias.tsx');
      fs.symlinkSync(target, currentAlias);
      currentFile = currentAlias;
      expect(forward('export { default } from \'./HomePage\';')).toBe(indexFile);
    });

    it('rejects an index whose real path is outside the workspace', () => {
      const outsideIndex = join(tempDir, 'outside-index.ts');
      fs.writeFileSync(outsideIndex, 'export { default } from \'./HomePage\';');
      writeFile('HomePage.tsx');
      fs.symlinkSync(outsideIndex, indexFile);
      expect(resolveIndexForwardTarget(indexFile, currentFile, rootPath)).toBe(indexFile);
    });

    it('allows a target symlink to a different regular file inside the workspace', () => {
      const target = writeFile('ActualPage.tsx');
      const alias = join(rootPath, 'HomePage.tsx');
      fs.symlinkSync(target, alias);
      const result = forward('export { default } from \'./HomePage\';');
      expect(fs.realpathSync(result)).toBe(fs.realpathSync(target));
    });

    it('falls back for a dangling target symlink', () => {
      fs.symlinkSync(join(rootPath, 'missing.tsx'), join(rootPath, 'HomePage.tsx'));
      expect(forward('export { default } from \'./HomePage\';')).toBe(indexFile);
    });
  });
});
