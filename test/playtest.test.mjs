import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  devvitExecutable,
  isHelpRequest,
  projectDisplayName,
  requiresLogin,
} from '../lib/playtest.mjs';

test('recognizes the Devvit unauthenticated response', () => {
  assert.equal(requiresLogin('Error: Not currently logged in'), true);
  assert.equal(requiresLogin('Logged in as u/example'), false);
});

test('skips authentication for CLI help', () => {
  assert.equal(isHelpRequest(['--help']), true);
  assert.equal(isHelpRequest(['-h']), true);
  assert.equal(isHelpRequest(['tankard_brawl_dev']), false);
});

test('uses the project-local cross-platform executable', () => {
  assert.equal(
    devvitExecutable('/work/app', 'linux'),
    path.join('/work/app', 'node_modules', '.bin', 'devvit')
  );
  assert.equal(
    devvitExecutable('C:\\work\\app', 'win32'),
    path.join('C:\\work\\app', 'node_modules', '.bin', 'devvit.cmd')
  );
});

test('derives a readable project name without requiring package metadata', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'devvit-tools-name-'));
  try {
    fs.writeFileSync(
      path.join(root, 'package.json'),
      JSON.stringify({ name: 'my-devvit-app' })
    );
    assert.equal(projectDisplayName(root), 'my-devvit-app');
    assert.equal(projectDisplayName(path.join(root, 'missing')), 'Devvit app');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
