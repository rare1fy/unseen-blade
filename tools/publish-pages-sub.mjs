// Publish a branch build to a SUBFOLDER of GitHub Pages without touching the main page:
//   node tools/publish-pages-sub.mjs dist/index.html art [label]
//   → https://rare1fy.github.io/unseen-blade/art/
// User 2026-12-06 (art workstream): 「你们做了的东西，就把分支打包上传github page，我好随时随地可以验证」.
// The root index.html on gh-pages is the released dev build (tools/publish-pages.mjs, owned by the release session) and
// must stay as it is, so this takes the tree currently on origin/gh-pages, replaces only <subdir>/index.html, and pushes
// an orphan commit (gh-pages keeps no history, same as publish-pages.mjs) with --force-with-lease on the head it read:
// if someone else published in between, the push is refused instead of clobbering them — just run it again.
// Note: publish-pages.mjs writes a tree with only index.html, so a main release removes the subfolder until the next
// run of this script.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const [file, sub, label0] = process.argv.slice(2);
if (!file || !fs.existsSync(file) || !sub || !/^[a-z0-9][a-z0-9_-]*$/.test(sub)) {
  console.error('usage: node tools/publish-pages-sub.mjs <built index.html> <subdir, e.g. art> [label]');
  process.exit(1);
}
const git = (args, input) => execFileSync('git', args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] }).trim();
const tryGit = (args) => { try { return git(args); } catch { return ''; } };

git(['fetch', '--quiet', 'origin', 'gh-pages']);
const head = git(['rev-parse', 'FETCH_HEAD']);
const html = git(['hash-object', '-w', '--no-filters', file]);   // byte-exact, no eol conversion
const subTree = git(['mktree'], `100644 blob ${html}\tindex.html\n`);
const keep = git(['ls-tree', `${head}^{tree}`]).split('\n').filter((l) => l && !l.endsWith(`\t${sub}`));
if (!keep.some((l) => l.endsWith('\tindex.html'))) { console.error('gh-pages has no root index.html — refusing to publish over an unexpected tree'); process.exit(1); }
const tree = git(['mktree'], [...keep, `040000 tree ${subTree}\t${sub}`].join('\n') + '\n');
const label = label0 || tryGit(['rev-parse', '--short', 'HEAD']);
const stamp = new Date().toLocaleString('sv-SE').slice(0, 16);
const was = git(['log', '-1', '--format=%s', head]);
const msg = `Pages: ${was.replace(/^Pages: /, '').replace(/ \+ .*$/, '')} + ${sub}/ ${label} (${stamp}, ${(fs.statSync(file).size / 1e6).toFixed(1)} MB)\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`;
const commit = git(['commit-tree', tree, '-m', msg]);
git(['push', `--force-with-lease=gh-pages:${head}`, 'origin', `${commit}:refs/heads/gh-pages`]);
console.log(`gh-pages ← ${commit.slice(0, 7)} (${sub}/ = ${label}; root page unchanged). Live in ~1 min: https://rare1fy.github.io/unseen-blade/${sub}/`);
