import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as attemptRepo from '../../worker/repositories/attemptRepository';
import * as businessBarrel from '../../worker/repositories/businessRepository';
import * as sharedRepo from '../../worker/repositories/businessRepositoryShared';
import * as classAccessRepo from '../../worker/repositories/classAccessRepository';
import * as questionBankRepo from '../../worker/repositories/questionBankRepository';

const REPO_INTERNAL_SHARED_EXPORTS = new Set([
  'CANONICAL_SBA_OPTION_IDS',
  'assertClassManagePermission',
  'assertTeacherCourseManagePermission',
  'assertTeacherTopicManagePermission',
  'resolveAccessibleCourseIds',
]);

test('businessRepository barrel re-exports all public symbols from domain repository modules', () => {
  const barrelKeys = new Set(Object.keys(businessBarrel));

  for (const key of Object.keys(classAccessRepo)) {
    assert.equal(
      barrelKeys.has(key),
      true,
      `Missing classAccessRepository export "${key}" in businessRepository barrel`,
    );
  }

  for (const key of Object.keys(questionBankRepo)) {
    assert.equal(
      barrelKeys.has(key),
      true,
      `Missing questionBankRepository export "${key}" in businessRepository barrel`,
    );
  }

  for (const key of Object.keys(attemptRepo)) {
    assert.equal(
      barrelKeys.has(key),
      true,
      `Missing attemptRepository export "${key}" in businessRepository barrel`,
    );
  }

  for (const key of Object.keys(sharedRepo)) {
    if (REPO_INTERNAL_SHARED_EXPORTS.has(key)) continue;
    assert.equal(
      barrelKeys.has(key),
      true,
      `Missing businessRepositoryShared public export "${key}" in businessRepository barrel`,
    );
  }
});

test('repository layout keeps docs categorized, student pages grouped, authSession in worker/auth, and no temp aistudio assets', () => {
  const root = process.cwd();

  // 1. docs/ root contains only categorized subdirectories (no stray files)
  const docsEntries = fs.readdirSync(path.join(root, 'docs'), { withFileTypes: true });
  const docsRootFiles = docsEntries.filter((e) => !e.isDirectory()).map((e) => e.name);
  assert.deepEqual(docsRootFiles, []);
  for (const dir of ['architecture', 'archive', 'go-live', 'runbooks', 'templates']) {
    assert.equal(
      fs.existsSync(path.join(root, 'docs', dir)),
      true,
      `Expected docs/${dir} directory to exist`,
    );
  }

  // 2. Every markdown link to docs/... in README.md resolves to an existing file
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf-8');
  const docLinkMatches = readme.matchAll(/\]\((docs\/[^)]+)\)/g);
  for (const match of docLinkMatches) {
    const relTarget = match[1];
    assert.equal(
      fs.existsSync(path.join(root, relTarget)),
      true,
      `Broken docs link in README.md: ${relTarget}`,
    );
  }

  // 3. authSession lives under worker/auth/ and not at worker root
  assert.equal(fs.existsSync(path.join(root, 'worker/auth/authSession.ts')), true);
  assert.equal(fs.existsSync(path.join(root, 'worker/authSession.ts')), false);

  // 4. Student pages live under src/pages/student/ and not directly under src/pages/
  for (const page of [
    'AttemptPage.tsx',
    'CatalogPage.tsx',
    'HistoryPage.tsx',
    'ResultPage.tsx',
    'StudentDashboardPage.tsx',
    'TopicPage.tsx',
  ]) {
    assert.equal(fs.existsSync(path.join(root, 'src/pages/student', page)), true);
    assert.equal(fs.existsSync(path.join(root, 'src/pages', page)), false);
  }

  // 5. Temp aistudio upload folder and unused devDependencies are removed
  assert.equal(fs.existsSync(path.join(root, 'public/assets/aistudio')), false);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8')) as {
    devDependencies?: Record<string, string>;
  };
  assert.equal(pkg.devDependencies?.autoprefixer, undefined);
  assert.equal(pkg.devDependencies?.esbuild, undefined);
});
