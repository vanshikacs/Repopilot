import { basename, extname } from './paths.js';

export type FileKind = 'source' | 'test' | 'config' | 'doc' | 'other';

const LANGUAGE_BY_EXT: Record<string, string> = {
  '.js': 'JavaScript', '.mjs': 'JavaScript', '.cjs': 'JavaScript', '.jsx': 'JavaScript',
  '.ts': 'TypeScript', '.tsx': 'TypeScript', '.mts': 'TypeScript', '.cts': 'TypeScript',
  '.py': 'Python', '.go': 'Go', '.rs': 'Rust', '.java': 'Java', '.rb': 'Ruby', '.php': 'PHP',
  '.cs': 'C#', '.c': 'C', '.h': 'C', '.cpp': 'C++', '.hpp': 'C++', '.kt': 'Kotlin', '.swift': 'Swift',
  '.json': 'JSON', '.yml': 'YAML', '.yaml': 'YAML', '.toml': 'TOML', '.md': 'Markdown', '.html': 'HTML',
  '.css': 'CSS', '.scss': 'SCSS', '.sh': 'Shell', '.sql': 'SQL'
};

const SOURCE_EXTS = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.py', '.go', '.rs', '.java', '.rb', '.php', '.cs', '.c', '.h', '.cpp', '.hpp', '.kt', '.swift']);
const TEXT_EXTS = new Set([...SOURCE_EXTS, '.json', '.yml', '.yaml', '.toml', '.md', '.txt', '.html', '.css', '.scss', '.sh', '.sql', '.cfg', '.ini', '.env.example', '.rst']);
const BINARY_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.svg', '.pdf', '.zip', '.gz', '.tar', '.tgz', '.woff', '.woff2', '.ttf', '.eot', '.mp3', '.mp4', '.mov', '.wasm', '.exe', '.dll', '.so', '.dylib', '.class', '.jar', '.pyc', '.bin', '.lock']);

const IGNORED_DIRS = ['node_modules/', 'vendor/', 'dist/', 'build/', '.git/', '.next/', 'coverage/', '__pycache__/', '.venv/', 'venv/', 'target/', 'third_party/', '.idea/', '.vscode/'];
const MANIFESTS = new Set(['package.json', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'go.mod', 'pom.xml', 'build.gradle', 'Gemfile', 'composer.json', 'setup.py', 'setup.cfg']);
const LOCKFILES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'Cargo.lock', 'poetry.lock', 'Gemfile.lock', 'composer.lock', 'go.sum']);

export function languageOf(path: string): string {
  return LANGUAGE_BY_EXT[extname(path)] ?? 'Unknown';
}

export function isIgnoredPath(path: string): boolean {
  const p = path.endsWith('/') ? path : `${path}`;
  const withSlash = `/${p}`;
  return IGNORED_DIRS.some((d) => withSlash.includes(`/${d}`)) || LOCKFILES.has(basename(path)) || /\.min\.(js|css)$/.test(path);
}

export function isBinaryPath(path: string): boolean {
  return BINARY_EXTS.has(extname(path));
}

export function isTextPath(path: string): boolean {
  const b = basename(path);
  if (MANIFESTS.has(b) || /^(readme|license|makefile|dockerfile)/i.test(b)) return true;
  return TEXT_EXTS.has(extname(path));
}

export function isTestPath(path: string): boolean {
  return /(^|\/)(tests?|__tests__|spec)\//i.test(path) || /\.(test|spec)\.[a-z]+$/i.test(path) || /(^|\/)test_[^/]+\.py$/.test(path) || /_test\.(py|go)$/.test(path);
}

export function isManifest(path: string): boolean {
  return MANIFESTS.has(basename(path));
}

export function isReadme(path: string): boolean {
  return /^readme(\.[a-z]+)?$/i.test(basename(path));
}

export function classifyFile(path: string): FileKind {
  if (isReadme(path) || extname(path) === '.md' || extname(path) === '.rst') return 'doc';
  if (isTestPath(path)) return 'test';
  if (isManifest(path) || /\.(json|ya?ml|toml|ini|cfg)$/.test(path) || /^\./.test(basename(path))) return 'config';
  if (SOURCE_EXTS.has(extname(path))) return 'source';
  return 'other';
}

const ENTRY_NAMES = /^(index|main|app|server|cli|__main__|manage|run)\.[a-z]+$/i;

export function isEntryPointName(path: string): boolean {
  return ENTRY_NAMES.test(basename(path));
}

/** Higher score = fetch earlier. Returns null for files that must never be fetched. */
export function fetchPriority(path: string, size: number, maxFileBytes: number): number | null {
  if (isIgnoredPath(path) || isBinaryPath(path) || !isTextPath(path)) return null;
  if (size > maxFileBytes) return null;
  const depth = path.split('/').length - 1;
  let score = 10 - Math.min(depth, 6);
  if (isReadme(path) && depth === 0) score += 100;
  if (isManifest(path)) score += depth === 0 ? 90 : 40;
  if (isEntryPointName(path)) score += 50;
  const kind = classifyFile(path);
  if (kind === 'source') score += 30;
  if (kind === 'test') score += 20;
  if (kind === 'config') score += 5;
  if (kind === 'doc') score += depth === 0 ? 8 : -5;
  if (kind === 'other') score -= 10;
  if (/(^|\/)src\//.test(path)) score += 10;
  return score;
}
