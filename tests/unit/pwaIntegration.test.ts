import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { isIOSUserAgent } from '../../src/hooks/usePWAInstall';

test('isIOSUserAgent detects iPhone/iPad/iPod user agents and ignores desktop/Android', () => {
  assert.equal(
    isIOSUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
    ),
    true,
  );
  assert.equal(
    isIOSUserAgent(
      'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
    ),
    true,
  );
  assert.equal(
    isIOSUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0',
    ),
    false,
  );
  assert.equal(
    isIOSUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'),
    false,
  );
});

test('vite-plugin-pwa configuration, TypeScript types, and HTML PWA tags comply with standards', () => {
  const root = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8')) as {
    devDependencies?: Record<string, string>;
  };
  assert.ok(pkg.devDependencies?.['vite-plugin-pwa']);
  assert.equal(pkg.devDependencies?.['next-pwa'], undefined);

  const tsconfig = JSON.parse(
    fs.readFileSync(path.join(root, 'tsconfig.json'), 'utf-8'),
  ) as {
    compilerOptions?: { types?: string[] };
  };
  assert.equal(
    tsconfig.compilerOptions?.types?.includes('vite-plugin-pwa/client'),
    true,
  );

  const viteConfig = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf-8');
  assert.match(viteConfig, /from\s+['"]vite-plugin-pwa['"]/);
  assert.match(viteConfig, /VitePWA\(/);
  assert.match(viteConfig, /short_name:\s*['"]TdyQuiz['"]/);
  assert.match(viteConfig, /navigateFallbackDenylist:\s*\[\/\^\\\/api/);
  assert.match(viteConfig, /devOptions:\s*\{\s*enabled:\s*true/s);

  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf-8');
  assert.match(indexHtml, /name="apple-mobile-web-app-capable"\s+content="yes"/);
  assert.match(
    indexHtml,
    /<link\s+rel="apple-touch-icon"[^>]*href="\/apple-touch-icon\.png"/,
  );

  // Static duplicate manifest must not coexist with vite-plugin-pwa generated manifest
  assert.equal(fs.existsSync(path.join(root, 'public/manifest.webmanifest')), false);
});
