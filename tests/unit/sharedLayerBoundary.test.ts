import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import * as sharedCsv from '../../shared/domain/csv';
import * as sharedEmail from '../../shared/domain/email';
import * as sharedLesson from '../../shared/domain/lesson';
import * as sharedQuiz from '../../shared/domain/quiz';
import * as sharedScoring from '../../shared/domain/scoring';
import * as legacyCsv from '../../src/utils/csvParser';
import * as legacyEmail from '../../src/utils/email';
import * as legacyLesson from '../../src/utils/lessonParser';
import * as legacyQuiz from '../../src/utils/quiz';
import * as legacyScoring from '../../src/utils/scoring';
import * as workerLessonAdapter from '../../worker/utils/lessonParser';

const require = createRequire(import.meta.url);
const babelParser = require('@babel/parser') as {
  parse: (
    code: string,
    options: {
      sourceType: 'module';
      plugins: Array<'typescript' | 'jsx'>;
    },
  ) => AstNode;
};

interface AstNode {
  type: string;
  loc?: { start?: { line: number; column: number } } | null;
  value?: unknown;
  name?: string;
  computed?: boolean;
  importKind?: string;
  exportKind?: string;
  source?: AstNode | null;
  callee?: AstNode | null;
  arguments?: AstNode[];
  property?: AstNode | null;
  key?: AstNode | null;
  id?: AstNode | null;
  params?: AstNode[];
  [key: string]: unknown;
}

interface ModuleEdge {
  fromFile: string;
  line: number;
  kind: 'import' | 'import type' | 'export' | 'export type' | 'dynamic import';
  specifier: string;
  resolvedPath: string | null;
  isRelative: boolean;
}

const ROOT = process.cwd();
const LAYER_DIRS = ['shared', 'src', 'worker'] as const;

const FORBIDDEN_SHARED_EXTERNAL_MODULES: ReadonlyArray<(spec: string) => boolean> = [
  (s) => s === 'react' || s.startsWith('react/') || s === 'react-dom' || s.startsWith('react-dom/'),
  (s) => s === 'firebase' || s.startsWith('firebase/') || s.startsWith('@firebase/'),
  (s) => s === 'jose' || s.startsWith('jose/'),
  (s) => s === 'marked' || s.startsWith('marked/'),
  (s) => s === 'wrangler' || s.startsWith('wrangler/') || s === 'miniflare',
  (s) => s.startsWith('@cloudflare/') || s.startsWith('cloudflare:'),
  (s) => s.startsWith('node:'),
];

const FORBIDDEN_SHARED_RUNTIME_GLOBALS = new Set([
  'window',
  'document',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'DOMParser',
  'navigator',
  'D1Database',
  'D1DatabaseLike',
  'ApiHttpError',
  'Request',
  'Response',
  'Headers',
]);

function walkTsFiles(dirRel: string, out: string[] = []): string[] {
  const fullDir = path.join(ROOT, dirRel);
  if (!fs.existsSync(fullDir)) {
    return out;
  }
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    const rel = path.join(dirRel, entry.name).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      walkTsFiles(rel, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(rel);
    }
  }
  return out;
}

function parseAst(fileRel: string): AstNode {
  const code = fs.readFileSync(path.join(ROOT, fileRel), 'utf8');
  return babelParser.parse(code, {
    sourceType: 'module',
    plugins: fileRel.endsWith('.tsx') ? ['typescript', 'jsx'] : ['typescript'],
  });
}

function resolveRelativeModule(fromFileRel: string, specifier: string): string | null {
  const fromDir = path.dirname(path.join(ROOT, fromFileRel));
  const target = path.resolve(fromDir, specifier);
  const candidates = [
    target,
    `${target}.ts`,
    `${target}.tsx`,
    path.join(target, 'index.ts'),
    path.join(target, 'index.tsx'),
  ];
  const hit = candidates.find(
    (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
  );
  return hit ? path.relative(ROOT, hit).replace(/\\/g, '/') : null;
}

function walkAst(
  node: AstNode | null | undefined,
  parent: AstNode | null,
  parentKey: string | null,
  visitor: (node: AstNode, parent: AstNode | null, parentKey: string | null) => boolean | void,
): void {
  if (!node || typeof node !== 'object' || typeof node.type !== 'string') {
    return;
  }
  const shouldDescend = visitor(node, parent, parentKey);
  if (shouldDescend === false) {
    return;
  }
  for (const key of Object.keys(node)) {
    if (
      key === 'loc' ||
      key === 'start' ||
      key === 'end' ||
      key === 'leadingComments' ||
      key === 'trailingComments' ||
      key === 'innerComments'
    ) {
      continue;
    }
    const val = node[key];
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item && typeof item === 'object' && typeof (item as AstNode).type === 'string') {
          walkAst(item as AstNode, node, key, visitor);
        }
      }
    } else if (val && typeof val === 'object' && typeof (val as AstNode).type === 'string') {
      walkAst(val as AstNode, node, key, visitor);
    }
  }
}

function collectModuleEdges(fileRel: string, ast: AstNode): ModuleEdge[] {
  const edges: ModuleEdge[] = [];
  walkAst(ast, null, null, (node) => {
    let spec: string | null = null;
    let kind: ModuleEdge['kind'] | null = null;

    if (
      node.type === 'ImportDeclaration' &&
      node.source?.type === 'StringLiteral' &&
      typeof node.source.value === 'string'
    ) {
      spec = node.source.value;
      kind = node.importKind === 'type' ? 'import type' : 'import';
    } else if (
      (node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') &&
      node.source?.type === 'StringLiteral' &&
      typeof node.source.value === 'string'
    ) {
      spec = node.source.value;
      kind = node.exportKind === 'type' ? 'export type' : 'export';
    } else if (
      node.type === 'CallExpression' &&
      node.callee?.type === 'Import' &&
      Array.isArray(node.arguments) &&
      node.arguments[0]?.type === 'StringLiteral' &&
      typeof node.arguments[0].value === 'string'
    ) {
      spec = node.arguments[0].value;
      kind = 'dynamic import';
    }

    if (spec !== null && kind !== null) {
      const isRelative = spec.startsWith('.');
      edges.push({
        fromFile: fileRel,
        line: node.loc?.start?.line ?? 0,
        kind,
        specifier: spec,
        resolvedPath: isRelative ? resolveRelativeModule(fileRel, spec) : null,
        isRelative,
      });
    }
  });
  return edges;
}

function isDeclarationBindingIdentifier(node: AstNode, parent: AstNode | null, parentKey: string | null): boolean {
  if (!parent) return false;
  if (
    (parent.type === 'VariableDeclarator' ||
      parent.type === 'FunctionDeclaration' ||
      parent.type === 'FunctionExpression' ||
      parent.type === 'ClassDeclaration' ||
      parent.type === 'ClassExpression') &&
    parentKey === 'id'
  ) {
    return true;
  }
  if (
    (parent.type === 'FunctionDeclaration' ||
      parent.type === 'FunctionExpression' ||
      parent.type === 'ArrowFunctionExpression' ||
      parent.type === 'ObjectMethod' ||
      parent.type === 'ClassMethod') &&
    parentKey === 'params'
  ) {
    return true;
  }
  if (
    (parent.type === 'MemberExpression' || parent.type === 'OptionalMemberExpression') &&
    parentKey === 'property' &&
    parent.computed === false
  ) {
    return true;
  }
  if (
    (parent.type === 'ObjectProperty' || parent.type === 'ObjectMethod' || parent.type === 'ClassProperty' || parent.type === 'ClassMethod') &&
    parentKey === 'key' &&
    parent.computed === false
  ) {
    return true;
  }
  return false;
}

test('worker/ has zero AST imports or re-exports from src/ and resolves all relative imports cleanly', () => {
  const workerFiles = walkTsFiles('worker').sort();
  assert.ok(workerFiles.length > 0, 'Expected worker/*.ts files to exist');

  const violations: string[] = [];
  const unresolved: string[] = [];

  for (const fileRel of workerFiles) {
    const ast = parseAst(fileRel);
    for (const edge of collectModuleEdges(fileRel, ast)) {
      if (!edge.isRelative) continue;
      if (!edge.resolvedPath) {
        unresolved.push(`${fileRel}:${edge.line} -> ${edge.specifier}`);
        continue;
      }
      if (edge.resolvedPath.startsWith('src/')) {
        violations.push(`${fileRel}:${edge.line} (${edge.kind}) -> ${edge.resolvedPath}`);
      }
    }
  }

  assert.deepEqual(unresolved, [], `Unresolved relative imports in worker/: ${unresolved.join('; ')}`);
  assert.deepEqual(violations, [], `Forbidden worker/ -> src/ imports: ${violations.join('; ')}`);
});

test('shared/ is runtime-agnostic with zero imports to src/, worker/, React, DOM, Firebase, or Cloudflare APIs', () => {
  const sharedFiles = walkTsFiles('shared').sort();
  assert.ok(sharedFiles.length >= 10, 'Expected shared/ modules to exist');

  const layerViolations: string[] = [];
  const unresolved: string[] = [];
  const forbiddenExternal: string[] = [];
  const forbiddenGlobals: string[] = [];

  for (const fileRel of sharedFiles) {
    const ast = parseAst(fileRel);

    for (const edge of collectModuleEdges(fileRel, ast)) {
      if (edge.isRelative) {
        if (!edge.resolvedPath) {
          unresolved.push(`${fileRel}:${edge.line} -> ${edge.specifier}`);
        } else if (edge.resolvedPath.startsWith('src/') || edge.resolvedPath.startsWith('worker/')) {
          layerViolations.push(`${fileRel}:${edge.line} (${edge.kind}) -> ${edge.resolvedPath}`);
        }
      } else if (FORBIDDEN_SHARED_EXTERNAL_MODULES.some((pred) => pred(edge.specifier))) {
        forbiddenExternal.push(`${fileRel}:${edge.line} -> ${edge.specifier}`);
      }
    }

    // Walk runtime AST only (skip TS* type nodes, Import/Export declarations, and comments/strings)
    walkAst(ast, null, null, (node, parent, parentKey) => {
      if (
        node.type.startsWith('TS') ||
        node.type === 'ImportDeclaration' ||
        node.type === 'ExportNamedDeclaration' && node.source ||
        node.type === 'ExportAllDeclaration'
      ) {
        return false;
      }
      if (node.type === 'Identifier' && typeof node.name === 'string') {
        if (
          FORBIDDEN_SHARED_RUNTIME_GLOBALS.has(node.name) &&
          !isDeclarationBindingIdentifier(node, parent, parentKey)
        ) {
          forbiddenGlobals.push(`${fileRel}:${node.loc?.start?.line ?? 0} -> ${node.name}`);
        }
      }
      return undefined;
    });
  }

  assert.deepEqual(unresolved, [], `Unresolved relative imports in shared/: ${unresolved.join('; ')}`);
  assert.deepEqual(layerViolations, [], `Forbidden shared/ -> src/|worker/ imports: ${layerViolations.join('; ')}`);
  assert.deepEqual(forbiddenExternal, [], `Forbidden external deps in shared/: ${forbiddenExternal.join('; ')}`);
  assert.deepEqual(forbiddenGlobals, [], `Forbidden runtime globals in shared/: ${forbiddenGlobals.join('; ')}`);
});

test('module dependency graph across shared/, src/, and worker/ has zero circular dependencies', () => {
  const allFiles = LAYER_DIRS.flatMap((dir) => walkTsFiles(dir)).sort();
  const adjacency = new Map<string, string[]>();

  for (const fileRel of allFiles) {
    const ast = parseAst(fileRel);
    const deps = collectModuleEdges(fileRel, ast)
      .filter((e) => e.isRelative && e.resolvedPath)
      .map((e) => e.resolvedPath as string);
    adjacency.set(fileRel, deps);
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const cycles: string[] = [];

  function dfs(node: string, stack: string[]): void {
    visiting.add(node);
    stack.push(node);
    for (const dep of adjacency.get(node) ?? []) {
      if (visiting.has(dep)) {
        const startIdx = stack.indexOf(dep);
        cycles.push(stack.slice(startIdx).concat(dep).join(' -> '));
      } else if (!visited.has(dep) && adjacency.has(dep)) {
        dfs(dep, stack);
      }
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
  }

  for (const fileRel of allFiles) {
    if (!visited.has(fileRel)) {
      dfs(fileRel, []);
    }
  }

  assert.deepEqual(cycles, [], `Circular dependencies detected: ${cycles.join(' | ')}`);
});

test('compatibility barrels in src/ and Worker adapters preserve exact public exports', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'worker/utils/csvParser.ts')), false);

  for (const key of Object.keys(sharedCsv)) {
    assert.equal(key in legacyCsv, true, `Missing csv compatibility export "${key}" in src/utils/csvParser.ts`);
  }
  for (const key of Object.keys(sharedEmail)) {
    assert.equal(key in legacyEmail, true, `Missing email compatibility export "${key}" in src/utils/email.ts`);
  }
  for (const key of Object.keys(sharedQuiz)) {
    assert.equal(key in legacyQuiz, true, `Missing quiz compatibility export "${key}" in src/utils/quiz.ts`);
  }
  for (const key of Object.keys(sharedScoring)) {
    assert.equal(key in legacyScoring, true, `Missing scoring compatibility export "${key}" in src/utils/scoring.ts`);
  }
  for (const key of Object.keys(sharedLesson)) {
    assert.equal(key in legacyLesson, true, `Missing lesson compatibility export "${key}" in src/utils/lessonParser.ts`);
    assert.equal(key in workerLessonAdapter, true, `Missing lesson export "${key}" in worker/utils/lessonParser.ts`);
  }

  assert.equal(typeof workerLessonAdapter.parseLessonLinesOrThrow, 'function');
  assert.equal(typeof workerLessonAdapter.parseStudentMemberLinesOrThrow, 'function');
  assert.equal(typeof workerLessonAdapter.parseStudentRoster4ColOrThrow, 'function');

  const domainBarrelSrc = fs.readFileSync(path.join(ROOT, 'src/types/domain.ts'), 'utf8');
  assert.match(domainBarrelSrc, /export interface AuthSession\b/);
  assert.match(domainBarrelSrc, /export \* from ['"]\.\.\/\.\.\/shared\/types['"]/);

  const dataServiceSrc = fs.readFileSync(path.join(ROOT, 'src/services/interfaces/dataService.ts'), 'utf8');
  assert.match(dataServiceSrc, /export type \{[^}]*BulkAddAllowlistResult[^}]*QuestionListFilter[^}]*\}/);
});
