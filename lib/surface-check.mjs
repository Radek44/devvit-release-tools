import fs from 'node:fs';
import path from 'node:path';

const SOURCE_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.ts', '.tsx']);

function readJson(filePath, errors, label) {
  if (!fs.existsSync(filePath)) {
    errors.push(`Missing ${label}: ${path.relative(process.cwd(), filePath)}.`);
    return undefined;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    errors.push(`Invalid ${label}: ${error.message}`);
    return undefined;
  }
}

function sourceFiles(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory, { recursive: true })
    .filter((relativePath) =>
      SOURCE_EXTENSIONS.has(path.extname(String(relativePath)))
    )
    .map((relativePath) => path.join(directory, String(relativePath)));
}

function directoryBytes(directory) {
  if (!fs.existsSync(directory)) return 0;
  return fs
    .readdirSync(directory, { recursive: true })
    .map((relativePath) => path.join(directory, String(relativePath)))
    .reduce(
      (total, filePath) =>
        total + (fs.statSync(filePath).isFile() ? fs.statSync(filePath).size : 0),
      0
    );
}

export function validateDevvitSurface(
  projectRoot = process.cwd(),
  {
    clientSource = 'src/client',
    serverSource = 'src/server',
    budgetMb = 13,
    requireBuild = true,
  } = {}
) {
  const root = path.resolve(projectRoot);
  const errors = [];
  const config = readJson(path.join(root, 'devvit.json'), errors, 'devvit.json');
  const packageJson = readJson(
    path.join(root, 'package.json'),
    errors,
    'package.json'
  );
  if (!config || !packageJson) return errors;

  const scripts = packageJson.scripts ?? {};
  if (
    config.scripts?.build &&
    scripts.build &&
    config.scripts.build !== scripts.build
  ) {
    errors.push('Devvit and package build scripts have drifted apart.');
  }
  if (!config.scripts?.dev || !/watch/i.test(config.scripts.dev)) {
    errors.push(
      'devvit.json scripts.dev should be a watch command so playtest rebuilds changed files.'
    );
  }

  const entrypoints = config.post?.entrypoints ?? {};
  const entrypointNames = new Set(Object.keys(entrypoints));
  if (entrypointNames.size === 0) {
    errors.push('devvit.json does not declare a post entrypoint.');
  }

  const clientSourceRoot = path.resolve(root, clientSource);
  const builtClientRoot = path.resolve(root, config.post?.dir ?? 'dist/client');
  for (const [name, definition] of Object.entries(entrypoints)) {
    if (!definition || typeof definition !== 'object') {
      errors.push(`Entrypoint ${name} has an invalid definition.`);
      continue;
    }
    if ('inline' in definition) {
      errors.push(`Entrypoint ${name} uses deprecated inline configuration.`);
    }
    if (typeof definition.entry !== 'string') {
      errors.push(`Entrypoint ${name} does not declare an HTML entry.`);
      continue;
    }

    const sourceHtmlPath = path.join(clientSourceRoot, definition.entry);
    if (!fs.existsSync(sourceHtmlPath)) {
      errors.push(
        `Entrypoint ${name} targets missing source file ${path.relative(root, sourceHtmlPath)}.`
      );
    } else {
      const html = fs.readFileSync(sourceHtmlPath, 'utf8');
      if (/user-scalable\s*=\s*no|(?:maximum|minimum)-scale\s*=/i.test(html)) {
        errors.push(`${definition.entry} interferes with browser zoom.`);
      }
      for (const match of html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)) {
        const source = match[1];
        if (/^(?:https?:)?\/\//.test(source)) continue;
        const scriptPath = path.resolve(path.dirname(sourceHtmlPath), source);
        if (!fs.existsSync(scriptPath)) {
          errors.push(`${definition.entry} loads missing script ${source}.`);
        }
      }
    }

    if (requireBuild) {
      const builtHtmlPath = path.join(builtClientRoot, definition.entry);
      if (!fs.existsSync(builtHtmlPath)) {
        errors.push(`Production build is missing ${definition.entry}.`);
      }
    }
  }

  const clientText = sourceFiles(clientSourceRoot)
    .map((filePath) => fs.readFileSync(filePath, 'utf8'))
    .join('\n');
  for (const match of clientText.matchAll(
    /expandedEntrypoint\s*=\s*["']([^"']+)["']/g
  )) {
    if (!entrypointNames.has(match[1])) {
      errors.push(`Client requests undeclared entrypoint ${match[1]}.`);
    }
  }

  const serverText = sourceFiles(path.resolve(root, serverSource))
    .map((filePath) => fs.readFileSync(filePath, 'utf8'))
    .join('\n');
  const userScopes = Array.isArray(config.permissions?.reddit?.asUser)
    ? config.permissions.reddit.asUser
    : [];
  const submitsCommentsAsUser =
    /submitComment\s*\(\s*\{[^}]{0,800}?runAs\s*:\s*["']USER["']/.test(
      serverText
    );
  const submitsPostsAsUser =
    /submitPost\s*\(\s*\{[^}]{0,800}?runAs\s*:\s*["']USER["']/.test(
      serverText
    );
  const uploadsMedia = /media\.upload\s*\(/.test(serverText);

  if (submitsCommentsAsUser && !userScopes.includes('SUBMIT_COMMENT')) {
    errors.push(
      'Comments submitted as USER require permissions.reddit.asUser to include SUBMIT_COMMENT.'
    );
  }
  if (submitsPostsAsUser && !userScopes.includes('SUBMIT_POST')) {
    errors.push(
      'Posts submitted as USER require permissions.reddit.asUser to include SUBMIT_POST.'
    );
  }
  if (uploadsMedia && config.permissions?.media !== true) {
    errors.push('Reddit media uploads require permissions.media to be true.');
  }
  if (uploadsMedia && submitsPostsAsUser) {
    errors.push(
      'App-uploaded Reddit media cannot be attached to a post submitted as USER.'
    );
  }

  if (requireBuild && config.server?.dir && config.server?.entry) {
    const builtServerEntry = path.resolve(
      root,
      config.server.dir,
      config.server.entry
    );
    if (!fs.existsSync(builtServerEntry)) {
      errors.push(`Production build is missing server entry ${config.server.entry}.`);
    }
  }

  const bytes = directoryBytes(builtClientRoot);
  const budgetBytes = budgetMb * 1024 * 1024;
  if (bytes > budgetBytes) {
    errors.push(
      `Client artifact is ${(bytes / 1024 / 1024).toFixed(1)} MB; budget is ${budgetMb} MB.`
    );
  }

  return errors;
}

export function parseArgs(args) {
  const options = {};
  let root = process.cwd();
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--root') root = args[++index];
    else if (arg === '--client-src') options.clientSource = args[++index];
    else if (arg === '--server-src') options.serverSource = args[++index];
    else if (arg === '--budget-mb') options.budgetMb = Number(args[++index]);
    else if (arg === '--allow-unbuilt') options.requireBuild = false;
    else if (arg !== '--help' && arg !== '-h') {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!root) throw new Error('--root requires a path.');
  if (options.budgetMb !== undefined && !(options.budgetMb > 0)) {
    throw new Error('--budget-mb must be a positive number.');
  }
  return { root: path.resolve(root), options };
}

const HELP = `Usage: devvit-surface-check [options]

Options:
  --root PATH        Devvit project root (default: current directory)
  --client-src PATH  Client source directory (default: src/client)
  --server-src PATH  Server source directory (default: src/server)
  --budget-mb N      Built client size budget (default: 13)
  --allow-unbuilt    Skip checks for built entrypoint files
  -h, --help         Show this help`;

export function main(args = process.argv.slice(2), output = console) {
  if (args.includes('--help') || args.includes('-h')) {
    output.log(HELP);
    return 0;
  }
  try {
    const { root, options } = parseArgs(args);
    const errors = validateDevvitSurface(root, options);
    if (errors.length > 0) {
      output.error(errors.map((error) => `- ${error}`).join('\n'));
      return 1;
    }
    output.log('Devvit release surface is coherent.');
    return 0;
  } catch (error) {
    output.error(error.message);
    return 1;
  }
}
