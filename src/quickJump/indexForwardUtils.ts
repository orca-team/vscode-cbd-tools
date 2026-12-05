import { accessSync, constants, readFileSync, realpathSync, statSync } from 'fs';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'path';
import * as ts from 'typescript';

const SCRIPT_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx'];
const MAX_EFFECTIVE_LINES = 10;

function isWithinRoot(filePath: string, rootPath: string): boolean {
  const relativePath = relative(rootPath, filePath);
  return relativePath !== '..' && !relativePath.startsWith(`..${sep}`) && !isAbsolute(relativePath);
}

/** 统计包含非注释 token 的行，忽略空行及纯注释行。 */
function isShortEntry(sourceFile: ts.SourceFile): boolean {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, sourceFile.text);
  const lines = new Set<number>();
  while (scanner.scan() !== ts.SyntaxKind.EndOfFileToken) {
    const start = sourceFile.getLineAndCharacterOfPosition(scanner.getTokenPos()).line;
    const end = sourceFile.getLineAndCharacterOfPosition(scanner.getTextPos() - 1).line;
    for (let line = start; line <= end; line += 1) {
      lines.add(line);
      if (lines.size >= MAX_EFFECTIVE_LINES) {
        return false;
      }
    }
  }
  return true;
}

/** 只识别声明/再导出构成的入口，不跳过包含实际执行逻辑的文件。 */
function getForwardModule(sourceFile: ts.SourceFile): string | undefined {
  const imports = new Map<string, string>();
  let defaultBinding: string | undefined;
  let defaultModule: string | undefined;
  let defaultCount = 0;

  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      if (!clause || !ts.isStringLiteral(statement.moduleSpecifier)) {
        return undefined; // 副作用导入
      }
      if (!clause.isTypeOnly && !clause.name && clause.namedBindings &&
        ts.isNamedImports(clause.namedBindings) && clause.namedBindings.elements.length === 0) {
        return undefined; // import {} from './setup' 同样只执行副作用
      }
      if (!clause.isTypeOnly) {
        const moduleName = statement.moduleSpecifier.text;
        if (clause.name) {
          imports.set(clause.name.text, moduleName);
        }
        if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
          for (const binding of clause.namedBindings.elements) {
            if (!binding.isTypeOnly) {
              imports.set(binding.name.text, moduleName);
            }
          }
        }
      }
    } else if (ts.isExportAssignment(statement)) {
      if (statement.isExportEquals || !ts.isIdentifier(statement.expression)) {
        return undefined;
      }
      defaultCount += 1;
      defaultBinding = statement.expression.text;
    } else if (ts.isExportDeclaration(statement)) {
      if (statement.moduleSpecifier && !ts.isStringLiteral(statement.moduleSpecifier)) {
        return undefined;
      }
      if (statement.exportClause && ts.isNamedExports(statement.exportClause)) {
        for (const binding of statement.exportClause.elements) {
          if (binding.name.text === 'default') {
            // 仅支持明确的默认导出转发；类型导出不是运行时组件。
            if (!statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier) ||
              statement.isTypeOnly || binding.isTypeOnly ||
              (binding.propertyName?.text ?? binding.name.text) !== 'default') {
              return undefined;
            }
            defaultCount += 1;
            defaultModule = statement.moduleSpecifier.text;
          }
        }
      }
    } else if (!ts.isInterfaceDeclaration(statement) && !ts.isTypeAliasDeclaration(statement)) {
      return undefined;
    }
  }

  if (defaultCount !== 1) {
    return undefined;
  }
  return defaultModule ?? (defaultBinding ? imports.get(defaultBinding) : undefined);
}

/** 外层 index 的单次转发解析；任何不确定或不安全的情况均回退 index。 */
export function resolveIndexForwardTarget(indexFile: string, currentFile: string, rootPath: string): string {
  if (!SCRIPT_EXTENSIONS.includes(extname(indexFile).toLowerCase())) {
    return indexFile;
  }

  try {
    const sourceFile = ts.createSourceFile(indexFile, readFileSync(indexFile, 'utf8'), ts.ScriptTarget.Latest, true);
    // Compiler API 在 SourceFile 上保留语法诊断，但未在公开接口声明该字段。
    const { parseDiagnostics } = sourceFile as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] };
    if (parseDiagnostics.length > 0 || !isShortEntry(sourceFile)) {
      return indexFile;
    }
    const moduleName = getForwardModule(sourceFile);
    if (!moduleName || (!moduleName.startsWith('./') && !moduleName.startsWith('../'))) {
      return indexFile;
    }

    const target = resolve(dirname(indexFile), moduleName);
    const root = resolve(rootPath);
    if (!isWithinRoot(indexFile, root) || !isWithinRoot(target, root)) {
      return indexFile;
    }
    let candidates: string[] = [];
    if (!extname(target)) {
      candidates = [
        ...SCRIPT_EXTENSIONS.map(extension => `${target}${extension}`),
        ...SCRIPT_EXTENSIONS.map(extension => resolve(target, `index${extension}`)),
      ];
    } else if (SCRIPT_EXTENSIONS.includes(extname(target).toLowerCase())) {
      candidates = [target];
    }
    const realRoot = realpathSync(root);
    const realIndex = realpathSync(indexFile);
    const realCurrent = realpathSync(currentFile);
    if (!isWithinRoot(realIndex, realRoot)) {
      return indexFile;
    }
    for (const candidate of candidates) {
      try {
        if (statSync(candidate).isFile()) {
          const realTarget = realpathSync(candidate);
          if (!isWithinRoot(realTarget, realRoot) || realTarget === realIndex || realTarget === realCurrent) {
            return indexFile;
          }
          accessSync(candidate, constants.R_OK);
          return candidate;
        }
      } catch {
        // 文件不存在或无法读取时继续尝试其他扩展名。
      }
    }
  } catch {
    // 读取、语法解析或真实路径解析失败，不影响原有 index 跳转。
  }
  return indexFile;
}
