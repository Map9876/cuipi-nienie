// CNB -> GitHub 实时镜像：使用 GIT_PASSWORD 确保仓库存在并同步 main 与 gh-pages。
import { execFileSync } from 'node:child_process';

const token = process.env.GIT_PASSWORD;
const target = process.env.GH_TARGET || 'https://github.com/Map9876/cuipi-nienie.git';
if (!token) {
  console.error('github-sync: GIT_PASSWORD missing');
  process.exit(1);
}

const run = (args, opts = {}) => execFileSync(args[0], args.slice(1), {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: process.env, ...opts
});
const tryRun = (args, opts = {}) => {
  try { return run(args, opts); } catch (e) {
    const msg = String(e.stderr || e.message)
      .replace(new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '***')
      .replace(/https:\/\/x-access-token:[^@]*@/g, 'https://***@');
    throw new Error(`${args.join(' ')}: ${msg}`);
  }
};

const m = target.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?$/);
if (!m) throw new Error(`unsupported GH_TARGET: ${target}`);
const [, owner, repo] = m;
const api = (method, path, body) => {
  const args = ['curl', '-sS', '-m', '20', '-o', '/dev/null', '-w', '%{http_code}',
    '-X', method, '-H', 'Accept: application/vnd.github+json',
    '-H', `Authorization: Bearer ${token}`];
  if (body) args.push('-H', 'Content-Type: application/json', '-d', JSON.stringify(body));
  args.push(`https://api.github.com${path}`);
  return tryRun(args).trim();
};

// 首次运行时创建 GitHub 镜像仓库
if (api('GET', `/repos/${owner}/${repo}`) === '404') {
  const code = api('POST', '/user/repos', {
    name: repo,
    description: '啊捏 · Squish Lab — WebGL2 捏胶玩具原型（CNB kfc50/nienie 实时镜像）',
    homepage: 'https://cnb.cool/kfc50/nienie',
    private: false
  });
  if (code !== '201') throw new Error(`create GitHub repo failed: HTTP ${code}`);
  console.log(`github-sync: created https://github.com/${owner}/${repo}`);
}

const url = target.replace(/^https:\/\//, `https://x-access-token:${token}@`);
const sha = tryRun(['git', 'rev-parse', 'HEAD']).trim();

try {
  run(['git', 'remote', 'get-url', 'github-sync']);
  tryRun(['git', 'remote', 'set-url', 'github-sync', url]);
} catch {
  tryRun(['git', 'remote', 'add', 'github-sync', url]);
}
try {
  tryRun(['git', 'fetch', 'github-sync', '+refs/heads/gh-pages:refs/remotes/github-sync/gh-pages']);
} catch {
  // gh-pages 首次不存在，后续 push 会创建
}
tryRun(['git', 'push', '--force', 'github-sync', 'HEAD:refs/heads/main']);
tryRun(['git', 'push', '--force', 'github-sync', 'HEAD:refs/heads/gh-pages']);

// 开启 GitHub Pages（已开启则跳过）
const pages = api('GET', `/repos/${owner}/${repo}/pages`);
if (pages === '404') {
  const code = api('POST', `/repos/${owner}/${repo}/pages`, {
    source: { branch: 'gh-pages', path: '/' }
  });
  if (code !== '201') console.log(`github-sync: enable Pages returned HTTP ${code}`);
}
console.log(`github-sync: pushed ${sha} to main and gh-pages`);
