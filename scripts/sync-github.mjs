// CNB -> GitHub 实时镜像：使用 GIT_PASSWORD 推送 main 与 gh-pages。
import { execFileSync } from 'node:child_process';

const token = process.env.GIT_PASSWORD;
const target = process.env.GH_TARGET || 'https://github.com/Map9876/cuipi-nienie.git';
if (!token) {
  console.error('github-sync: GIT_PASSWORD missing');
  process.exit(1);
}
const run = (args) => execFileSync('git', args, {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: process.env
});
const tryRun = (args) => {
  try { return run(args); } catch (e) {
    const msg = String(e.stderr || e.message).replace(/https:\/\/x-access-token:[^@]*@/g, 'https://***@');
    throw new Error(`git ${args.join(' ')}: ${msg}`);
  }
};
const url = target.replace(/^https:\/\//, `https://x-access-token:${token}@`);
const sha = run(['rev-parse', 'HEAD']).trim();

try {
  run(['remote', 'get-url', 'github-sync']);
  tryRun(['remote', 'set-url', 'github-sync', url]);
} catch {
  tryRun(['remote', 'add', 'github-sync', url]);
}
try {
  tryRun(['fetch', 'github-sync', '+refs/heads/gh-pages:refs/remotes/github-sync/gh-pages']);
} catch {
  // gh-pages 首次不存在，后续 push 会创建
}
tryRun(['push', '--force', 'github-sync', 'HEAD:refs/heads/main']);
tryRun(['push', '--force', 'github-sync', 'HEAD:refs/heads/gh-pages']);
console.log(`github-sync: pushed ${sha} to main and gh-pages`);
