import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const requiresLogin = (output) =>
  output.includes('Not currently logged in');

export const isHelpRequest = (args) =>
  args.includes('--help') || args.includes('-h');

export const devvitExecutable = (
  projectRoot,
  platform = process.platform
) =>
  join(
    projectRoot,
    'node_modules',
    '.bin',
    platform === 'win32' ? 'devvit.cmd' : 'devvit'
  );

export function projectDisplayName(projectRoot) {
  try {
    const packageJson = JSON.parse(
      readFileSync(join(projectRoot, 'package.json'), 'utf8')
    );
    return packageJson.displayName ?? packageJson.name ?? 'Devvit app';
  } catch {
    return 'Devvit app';
  }
}

const runCaptured = (command, args, cwd) =>
  new Promise((resolveResult, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';

    child.stdout.on('data', (chunk) => {
      output += chunk;
    });
    child.stderr.on('data', (chunk) => {
      output += chunk;
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      resolveResult({ code, signal, output });
    });
  });

const runInteractive = (command, args, cwd) =>
  new Promise((resolveResult, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: process.env,
      stdio: 'inherit',
    });
    const onSigint = () => child.kill('SIGINT');
    const onSigterm = () => child.kill('SIGTERM');

    process.once('SIGINT', onSigint);
    process.once('SIGTERM', onSigterm);
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      process.off('SIGINT', onSigint);
      process.off('SIGTERM', onSigterm);
      resolveResult({ code, signal });
    });
  });

const resultExitCode = ({ code, signal }) => {
  if (typeof code === 'number') return code;
  return signal === 'SIGINT' ? 130 : 1;
};

export async function main(
  args = process.argv.slice(2),
  { projectRoot = process.cwd(), output = console } = {}
) {
  const devvit = devvitExecutable(projectRoot);

  if (!existsSync(devvit)) {
    output.error(
      'Project-local Devvit CLI not found. Install @devvit/cli in this project first.'
    );
    return 1;
  }

  if (!isHelpRequest(args)) {
    const identity = await runCaptured(devvit, ['whoami'], projectRoot);

    if (identity.code !== 0 && requiresLogin(identity.output)) {
      output.log('Devvit login is required. Opening Reddit authentication...');
      const login = await runInteractive(devvit, ['login'], projectRoot);
      if (login.code !== 0) return resultExitCode(login);
    } else if (identity.code !== 0) {
      output.error(identity.output.trim());
      return resultExitCode(identity);
    } else {
      output.log(identity.output.trim());
    }
  }

  output.log(
    `Starting ${projectDisplayName(projectRoot)} playtest. Press Ctrl-C to stop watching.`
  );
  const playtest = await runInteractive(
    devvit,
    ['playtest', ...args],
    projectRoot
  );
  return resultExitCode(playtest);
}
