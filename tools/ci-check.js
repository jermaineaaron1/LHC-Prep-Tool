'use strict';
// Runs `npm run check` one command at a time, the way a CI log wants to read it.
//
// WHY THIS EXISTS
// `npm run check` is one long `a && b && c` chain of about 150 commands. Run
// as it stands, a CI log is a single wall of text: npm prints the whole chain
// once at the top and nothing says which harness is speaking, so a failure
// three thousand lines down has to be traced back by its wording. This runs
// the SAME commands, read from package.json every time -- there is no second
// list here to fall out of step -- and around each one it prints its name,
// folds its output into a section the GitHub log can open and shut, times
// it, and at the end lists what failed. It also splits the chain in two so
// CI can run the mutation test beside the harnesses rather than after them.
//
// Locally nothing changes: `npm run check` is still THE check, and this file
// is not part of it.
//
// WHAT IT REFUSES
// The chain is split on `&&`, which is only right while every command in it
// is a plain `node tools/x.js` or `python tools/x.py --flag`. Anything else --
// a quote, a pipe, an `||`, a `;` -- would be split wrongly and run as
// something other than what `npm run check` runs, so it stops and says so
// instead. A part with nothing in it stops too: a mutation job that ran no
// mutation test would otherwise report green.
//
// DIFFERENCES FROM THE && CHAIN, ON PURPOSE
//   - It goes on after a failure and reports every one at the end (--bail
//     stops at the first, as && does). In CI one broken harness should not
//     hide a second.
//   - Each command is run with LHC_CHECK_PROGRESS=1, which only makes the
//     mutation test print how far it has got while it runs.
//
// USAGE
//   node tools/ci-check.js                    # every command
//   node tools/ci-check.js --part=harnesses   # all but the mutation test
//   node tools/ci-check.js --part=mutations   # only the mutation test
//   node tools/ci-check.js --list             # print the commands, run none
//   node tools/ci-check.js --bail             # stop at the first failure
//
// Inside GitHub Actions (GITHUB_ACTIONS=true) it also writes ::group:: and
// ::error:: lines and a table to the job's summary page.
//
// Exit code 0 = everything passed, 1 = something failed, 2 = it could not
// work out what to run.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { StringDecoder } = require('string_decoder');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const PART = (args.find(a => a.indexOf('--part=') === 0) || '--part=all').slice(7);
const LIST = args.includes('--list');
const BAIL = args.includes('--bail');
const GHA = process.env.GITHUB_ACTIONS === 'true';
const NL = String.fromCharCode(10);

// The one command that is the mutation test. Everything else is a harness
// (or a harness-like check: the inline-script parse, the route mutations).
const IS_MUTATION = c => /(^|\s)tools\/mutation-test\.js(\s|$)/.test(c);
// What a command in the chain may look like. Deliberately narrow.
const SIMPLE = /^(node|python3?) [A-Za-z0-9_./=-]+( [A-Za-z0-9_./=-]+)*$/;

function stop(msg) {
  console.error(msg);
  if (GHA) console.log('::error title=tools/ci-check.js::' + esc(msg));
  process.exit(2);
}

// GitHub's workflow commands end at a newline, and read % specially.
function esc(s) {
  return String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

function readChain() {
  let pkg;
  try { pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')); }
  catch (e) { stop('Could not read package.json: ' + e.message); }
  const script = pkg && pkg.scripts && pkg.scripts.check;
  if (!script) stop('package.json has no "check" script.');
  const cmds = script.split('&&').map(s => s.trim());
  const odd = cmds.filter(c => !SIMPLE.test(c));
  if (odd.length) {
    stop('The "check" script is no longer a plain chain of `node tools/x.js` commands joined by &&, ' +
         'so it cannot be split safely. Odd piece(s): ' + odd.map(c => JSON.stringify(c)).join(', ') +
         '. Update tools/ci-check.js to match.');
  }
  return cmds;
}

function pick(cmds) {
  if (PART === 'all') return cmds;
  if (PART === 'harnesses') return cmds.filter(c => !IS_MUTATION(c));
  if (PART === 'mutations') return cmds.filter(IS_MUTATION);
  stop('Unknown --part=' + PART + ' (all, harnesses or mutations).');
}

function secs(ms) {
  const s = ms / 1000;
  if (s < 60) return s.toFixed(1) + 's';
  const m = Math.floor(s / 60);
  return m + 'm ' + String(Math.round(s - m * 60)).padStart(2, '0') + 's';
}

// How much of a failing command's output to show again, expanded, after its
// folded section: the end is where a harness says what went wrong.
const TAIL_LINES = 120;

// Each command writes into a FILE, which this then reads as it grows and
// copies to the log. Not a pipe: a process that prints a lot and then calls
// process.exit() loses whatever is still queued for a pipe the reader has
// not emptied yet. The first CI run lost the last 1,500 lines of the
// mutation test that way, verdicts and summary included. Writes to a file
// are synchronous in Node, so nothing a command prints can go missing.
function runOne(cmd, i, n) {
  return new Promise(resolve => {
    const label = '[' + (i + 1) + '/' + n + '] ' + cmd;
    console.log(GHA ? '::group::' + label : NL + '=== ' + label);
    const t0 = Date.now();
    let tail = '';
    const file = path.join(os.tmpdir(), 'lhc-ci-check-' + process.pid + '-' + i + '.log');
    const wfd = fs.openSync(file, 'w');
    const rfd = fs.openSync(file, 'r');
    const dec = new StringDecoder('utf8');
    let pos = 0;
    // Both streams into the one file, so the log shows them in the order they came.
    const child = spawn(cmd, {
      cwd: ROOT,
      shell: true,
      env: Object.assign({}, process.env, { LHC_CHECK_PROGRESS: '1' }),
      stdio: ['ignore', wfd, wfd],
    });
    fs.closeSync(wfd);
    const pump = () => {
      for (;;) {
        const buf = Buffer.alloc(65536);
        const got = fs.readSync(rfd, buf, 0, buf.length, pos);
        if (!got) return;
        pos += got;
        const chunk = buf.subarray(0, got);
        process.stdout.write(chunk);
        tail += dec.write(chunk);
        if (tail.length > 200000) tail = tail.slice(-100000);
      }
    };
    const timer = setInterval(pump, 250);
    child.on('error', e => { tail += NL + 'could not start: ' + e.message; });
    child.on('close', (code, signal) => {
      clearInterval(timer);
      pump();
      tail += dec.end();
      try { fs.closeSync(rfd); fs.unlinkSync(file); } catch (e) { /* tmp is the OS's to clear */ }
      const ms = Date.now() - t0;
      if (GHA) console.log('::endgroup::');
      const ok = code === 0;
      const how = ok ? 'ok' : (signal ? 'killed by ' + signal : 'exit ' + code);
      console.log((ok ? '  ok    ' : '  FAIL  ') + secs(ms).padStart(8) + '  ' + cmd + (ok ? '' : '  (' + how + ')'));
      if (!ok) {
        if (GHA) console.log('::error title=' + esc(cmd).replace(/:/g, '%3A').replace(/,/g, '%2C') + '::' + esc(cmd + ' failed (' + how + ')'));
        const lines = tail.replace(/\r\n/g, NL).split(NL);
        while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
        console.log('  ---- the last ' + Math.min(TAIL_LINES, lines.length) + ' lines of its output ----');
        console.log(lines.slice(-TAIL_LINES).map(l => '  | ' + l).join(NL));
        console.log('  ----');
      }
      resolve({ cmd, ok, how, ms });
    });
  });
}

function summary(results, total, ms) {
  const failed = results.filter(r => !r.ok);
  const passed = results.length - failed.length;
  const notRun = total - results.length;
  console.log(NL + '='.repeat(66));
  console.log('part: ' + PART + ' -- ' + passed + ' passed, ' + failed.length + ' failed' +
              (notRun ? ', ' + notRun + ' not run (--bail)' : '') + ', in ' + secs(ms));
  failed.forEach(r => console.log('  FAIL  ' + r.cmd + '  (' + r.how + ')'));

  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const md = [];
  md.push('### npm run check: ' + PART);
  md.push('');
  md.push('**' + passed + ' passed, ' + failed.length + ' failed**' +
          (notRun ? ', ' + notRun + ' not run' : '') + ', in ' + secs(ms) + '.');
  md.push('');
  if (failed.length) {
    md.push('| Failed | How | Time |');
    md.push('|---|---|---|');
    failed.forEach(r => md.push('| `' + r.cmd + '` | ' + r.how + ' | ' + secs(r.ms) + ' |'));
    md.push('');
  }
  const slow = results.slice().sort((a, b) => b.ms - a.ms).slice(0, 15);
  md.push('<details><summary>Slowest ' + slow.length + '</summary>');
  md.push('');
  md.push('| Command | Time |');
  md.push('|---|---|');
  slow.forEach(r => md.push('| `' + r.cmd + '` | ' + secs(r.ms) + ' |'));
  md.push('');
  md.push('</details>');
  md.push('');
  try { fs.appendFileSync(file, md.join(NL) + NL); } catch (e) { /* the log still has it */ }
}

(async () => {
  const cmds = pick(readChain());
  if (!cmds.length) stop('--part=' + PART + ' holds no commands from the "check" script.');
  if (LIST) { cmds.forEach(c => console.log(c)); return; }

  console.log('npm run check, part "' + PART + '": ' + cmds.length + ' command(s), read from package.json' +
              (process.env.LHC_MUTATION_SHARD ? ' (mutation shard ' + process.env.LHC_MUTATION_SHARD + ')' : ''));
  const t0 = Date.now();
  const results = [];
  for (let i = 0; i < cmds.length; i++) {
    const r = await runOne(cmds[i], i, cmds.length);
    results.push(r);
    if (!r.ok && BAIL) break;
  }
  summary(results, cmds.length, Date.now() - t0);
  // exitCode, not exit(): this file's own output goes to a pipe too.
  process.exitCode = results.every(r => r.ok) && results.length === cmds.length ? 0 : 1;
})();
