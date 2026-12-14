# Change Log

## 2.3.0

### Minor Changes

- cce01c6: 新增「快速跳转至 package.json」命令，从当前文件所在目录向上查找并打开最近的 `package.json`。查找范围包含当前文件所属的工作区根目录；文件不属于工作区时，查到文件系统根目录。

## 2.2.1

### Patch Changes

- 优化外层 Index 跳转：对少于 10 行有效代码的 TS / TSX / JS / JSX 转发入口，优先打开默认导出对应的实现文件。
  - 当前目录的 Index 仍直接打开，不解析转发。
  - 支持默认导入后导出及 `export { default } from './文件'`，自动尝试常见扩展名和目录入口。
  - 仅追踪一次；目标不存在、指向当前文件或入口自身、超出工作区或无法解析时，回退 Index。
- 补充入口转发及路径安全测试，并限制 Vitest 只扫描源码测试，避免误执行构建产物。

## 2.2.0

### Minor Changes

- feat: 新增 quick-jump-to-index 命令，支持跳转到当前目录或外层目录的 index 文件

  - 新命令 `cbd-tools.quick-jump-to-index`，从当前文件所在目录开始向上查找 index 文件
  - 当前文件为 index 时，从父级目录开始查找
  - 查找范围限制在当前工作区根目录内

- 1ec0cf4: feat: 新增 toggle-bak-extension 命令，支持快速切换当前文件的 .bak 后缀

  - 新命令 `cbd-tools.toggle-bak-extension`，在当前编辑器文件上添加/移除 `.bak` 后缀
  - 默认快捷键：Mac `ctrl+shift+cmd+/`，Windows/Linux `ctrl+shift+alt+/`

## 2.1.6

### Patch Changes

- a72d96a: feat: add .module.css support

## 2.1.5

### Patch Changes

- a46bc68: fix: quickjump failed on windows

## 2.1.4

### Patch Changes

- 1f8ad4a: fix: quickJump 无法从 .d.ts 跳转至 .js 文件的问题

## 2.1.3

### Patch Changes

- e5cbd8f: chore: publish test

## 2.1.2

### Patch Changes

- 93c34e5: fix: quickJump 不能从 .d.ts 跳转至 .js 文件的问题

## 2.1.1

### Patch Changes

- 5156e04: fix: 修复模板创建中按 Esc 键无法取消创建的问题

## 2.1.0

### Minor Changes

- 7ca260c: feat: 新增内置模板&自定义模板文件功能

## 2.0.4

### Patch Changes

- 4be53b0: fix: vscodeignore 排除的异常

## 2.0.3

### Patch Changes

- 9b20aee: fix: dir path

## 2.0.2

### Patch Changes

- 2c78a0d: chore: 完善 README 并添加快捷键

## 2.0.1

### Patch Changes

- 725d72d: fix: TEMPLATE_ROOT 引用路径错误

## 2.0.0

### Major Changes

- 37abfde: 添加 quick-jump 命令, 并移除 cbd-cli 的依赖

All notable changes to the "cbd-tools" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [Unreleased]

- Initial release
