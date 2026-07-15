import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { validateDevvitSurface } from '../lib/surface-check.mjs';

function fixture(patch = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'devvit-surface-'));
  const write = (relativePath, contents) => {
    const filePath = path.join(root, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, contents);
  };
  const config = {
    post: {
      dir: 'dist/client',
      entrypoints: { default: { entry: 'index.html' } },
    },
    server: { dir: 'dist/server', entry: 'index.cjs' },
    permissions: { reddit: { enable: true, asUser: ['SUBMIT_COMMENT'] } },
    scripts: { build: 'vite build', dev: 'vite build --watch' },
    ...patch.config,
  };
  write('devvit.json', JSON.stringify(config));
  write('package.json', JSON.stringify({ scripts: { build: 'vite build' } }));
  write(
    'src/client/index.html',
    '<meta name="viewport" content="width=device-width, initial-scale=1"><script src="./index.js"></script>'
  );
  write('src/client/index.js', 'window.devvit?.requestExpandedMode();');
  write(
    'src/server/index.ts',
    `reddit.submitComment({ runAs: 'USER', text: 'hello' });`
  );
  write('dist/client/index.html', '<!doctype html>');
  write('dist/server/index.cjs', 'module.exports = {}');
  for (const [relativePath, contents] of Object.entries(patch.files ?? {})) {
    write(relativePath, contents);
  }
  return root;
}

test('accepts a coherent Devvit Web release surface', () => {
  const root = fixture();
  try {
    assert.deepEqual(validateDevvitSurface(root), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('finds permission, entrypoint, zoom, and build drift together', () => {
  const root = fixture({
    config: {
      post: {
        dir: 'dist/client',
        entrypoints: { default: { entry: 'missing.html', inline: true } },
      },
      server: { dir: 'dist/server', entry: 'missing.cjs' },
      permissions: { reddit: { enable: true, asUser: [] } },
      scripts: { build: 'other build', dev: 'vite build' },
    },
  });
  try {
    const errors = validateDevvitSurface(root);
    assert.ok(errors.some((error) => error.includes('drifted apart')));
    assert.ok(errors.some((error) => error.includes('watch command')));
    assert.ok(errors.some((error) => error.includes('deprecated inline')));
    assert.ok(errors.some((error) => error.includes('missing source file')));
    assert.ok(errors.some((error) => error.includes('SUBMIT_COMMENT')));
    assert.ok(errors.some((error) => error.includes('missing server entry')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('checks zoom, local scripts, expanded entrypoints, media, and size budget', () => {
  const root = fixture({
    config: {
      post: {
        dir: 'dist/client',
        entrypoints: { default: { entry: 'index.html' } },
      },
      server: { dir: 'dist/server', entry: 'index.cjs' },
      permissions: { reddit: { enable: true, asUser: ['SUBMIT_COMMENT'] } },
      scripts: { build: 'vite build', dev: 'vite build --watch' },
    },
    files: {
      'src/client/index.html':
        '<meta name="viewport" content="maximum-scale=1"><script src="./gone.js"></script>',
      'src/client/index.js': `window.devvit?.requestExpandedMode({ expandedEntrypoint = 'game' });`,
      'src/server/index.ts': `media.upload(file); reddit.submitPost({ runAs: 'USER' });`,
      'dist/client/big.bin': Buffer.alloc(2048),
    },
  });
  try {
    const errors = validateDevvitSurface(root, { budgetMb: 0.001 });
    assert.ok(errors.some((error) => error.includes('browser zoom')));
    assert.ok(errors.some((error) => error.includes('missing script')));
    assert.ok(errors.some((error) => error.includes('undeclared entrypoint')));
    assert.ok(errors.some((error) => error.includes('SUBMIT_POST')));
    assert.ok(errors.some((error) => error.includes('permissions.media')));
    assert.ok(errors.some((error) => error.includes('submitted as USER')));
    assert.ok(errors.some((error) => error.includes('budget is 0.001 MB')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
