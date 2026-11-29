const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..');
const ARTIFACT_DIR = path.join(ROOT, 'docs', 'reports', 'artifacts', 'T7-4-3');
const pkg = require('../package.json');

const pct = (covered, total) =>
  total > 0 ? Number(((covered / total) * 100).toFixed(2)) : 100;

const countOf = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);

const sanitize = (value) =>
  String(value)
    .replace(/mongodb(?:\+srv)?:\/\/[^\s'"<>]+/gi, 'mongodb://<redacted>')
    .replace(/(password|passwd|secret|token)=[^\s'"<>]+/gi, '$1=<redacted>')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '<email>');

const filesFrom = (command, prefix) =>
  command
    .slice(command.indexOf(prefix) + prefix.length)
    .trim()
    .split(/\s+/)
    .filter(Boolean);

const parseStats = (output) => {
  const read = (label) => {
    const match = output.match(new RegExp(`ℹ\\s+${label}\\s+(\\d+)`));
    return match ? Number(match[1]) : null;
  };
  return {
    tests: read('tests'),
    pass: read('pass'),
    fail: read('fail'),
    skipped: read('skipped'),
  };
};

const summarize = (files) => {
  const rows = Array.from(files.entries())
    .map(([file, data]) => {
      const lineTotal = data.lines.size;
      const lineCovered = Array.from(data.lines.values()).filter((value) => value > 0).length;
      const branchTotal = data.branches.size;
      const branchCovered = Array.from(data.branches.values()).filter((value) => value > 0).length;
      const functionTotal = data.functions.size;
      const functionCovered = Array.from(data.functions.values()).filter((value) => value > 0).length;
      return {
        file,
        lines: { total: lineTotal, covered: lineCovered, pct: pct(lineCovered, lineTotal) },
        branches: {
          total: branchTotal,
          covered: branchCovered,
          pct: pct(branchCovered, branchTotal),
        },
        functions: {
          total: functionTotal,
          covered: functionCovered,
          pct: pct(functionCovered, functionTotal),
        },
        uncoveredLines: Array.from(data.lines.entries())
          .filter(([, value]) => value === 0)
          .map(([line]) => Number(line))
          .sort((a, b) => a - b),
      };
    })
    .sort((a, b) => a.file.localeCompare(b.file));

  const totals = rows.reduce(
    (acc, row) => {
      acc.lines.total += row.lines.total;
      acc.lines.covered += row.lines.covered;
      acc.branches.total += row.branches.total;
      acc.branches.covered += row.branches.covered;
      acc.functions.total += row.functions.total;
      acc.functions.covered += row.functions.covered;
      return acc;
    },
    {
      lines: { total: 0, covered: 0 },
      branches: { total: 0, covered: 0 },
      functions: { total: 0, covered: 0 },
    },
  );

  totals.lines.pct = pct(totals.lines.covered, totals.lines.total);
  totals.branches.pct = pct(totals.branches.covered, totals.branches.total);
  totals.functions.pct = pct(totals.functions.covered, totals.functions.total);

  return { files, rows, totals };
};

const parseLcov = (content) => {
  const files = new Map();

  for (const record of content.split('end_of_record')) {
    const source = record.match(/^SF:(.+)$/m);
    if (!source) continue;

    const file = source[1].trim().replace(/\\/g, '/');
    const data = {
      lines: new Map(),
      branches: new Map(),
      functions: new Map(),
    };

    for (const line of record.split(/\r?\n/)) {
      let match;
      if ((match = line.match(/^DA:(\d+),(\d+)/))) {
        data.lines.set(match[1], (data.lines.get(match[1]) || 0) + countOf(match[2]));
      } else if ((match = line.match(/^BRDA:(\d+),(\d+),(\d+),(\S+)/))) {
        const key = `${match[1]}:${match[2]}:${match[3]}`;
        const value = match[4] === '-' ? 0 : countOf(match[4]);
        data.branches.set(key, (data.branches.get(key) || 0) + value);
      } else if ((match = line.match(/^FNDA:(\d+),(.+)$/))) {
        const name = match[2];
        data.functions.set(name, (data.functions.get(name) || 0) + countOf(match[1]));
      }
    }

    files.set(file, data);
  }

  return summarize(files);
};

const mergeCoverage = (...coverages) => {
  const files = new Map();

  for (const coverage of coverages) {
    for (const [file, data] of coverage.files.entries()) {
      const merged = files.get(file) || {
        lines: new Map(),
        branches: new Map(),
        functions: new Map(),
      };
      for (const [key, value] of data.lines) {
        merged.lines.set(key, (merged.lines.get(key) || 0) + value);
      }
      for (const [key, value] of data.branches) {
        merged.branches.set(key, (merged.branches.get(key) || 0) + value);
      }
      for (const [key, value] of data.functions) {
        merged.functions.set(key, (merged.functions.get(key) || 0) + value);
      }
      files.set(file, merged);
    }
  }

  return summarize(files);
};

const runSuite = (name, files, extraArgs = []) => {
  const lcovName = `${name}.lcov`;
  const lcovPath = path.join(ARTIFACT_DIR, lcovName);
  const args = [
    '--test',
    ...extraArgs,
    '--experimental-test-coverage',
    '--test-reporter=spec',
    '--test-reporter-destination=stdout',
    '--test-reporter=lcov',
    `--test-reporter-destination=${lcovPath}`,
    ...files,
  ];
  const result = spawnSync(process.execPath, args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, NODE_ENV: 'test' },
  });
  const output = `${result.stdout || ''}${result.stderr || ''}`;
  const lcov = fs.existsSync(lcovPath) ? fs.readFileSync(lcovPath, 'utf8') : '';

  return {
    name,
    command: `node ${args.join(' ')}`.replace(lcovPath, lcovName),
    exitCode: result.status,
    stats: parseStats(output),
    coverage: parseLcov(lcov),
    output,
  };
};

const metricCell = (metric) =>
  metric.total === 0 ? '-' : `${metric.pct.toFixed(2)}% (${metric.covered}/${metric.total})`;

const renderHtml = (summary) => {
  const cards = ['unit', 'integration', 'combined']
    .map((key) => {
      const target = key === 'combined' ? summary.combined.totals : summary.suites[key].totals;
      return `
        <article class="card">
          <h2>${key === 'unit' ? 'Unit (npm test)' : key === 'integration' ? 'Integration' : 'Combined'}</h2>
          <p><strong>${target.lines.pct.toFixed(2)}%</strong> lines</p>
          <p>${target.branches.pct.toFixed(2)}% branches</p>
          <p>${target.functions.pct.toFixed(2)}% functions</p>
        </article>`;
    })
    .join('');

  const runRows = ['unit', 'integration']
    .map((key) => {
      const suite = summary.suites[key];
      return `
        <tr>
          <td>${escapeHtml(key)}</td>
          <td>${suite.stats.tests ?? '-'}</td>
          <td>${suite.stats.pass ?? '-'}</td>
          <td>${suite.stats.fail ?? '-'}</td>
          <td>${suite.stats.skipped ?? '-'}</td>
          <td>${suite.exitCode}</td>
        </tr>`;
    })
    .join('');

  const fileRows = summary.combined.rows
    .map(
      (row) => `
        <tr>
          <td class="path">${escapeHtml(row.file)}</td>
          <td>${metricCell(row.lines)}</td>
          <td>${metricCell(row.branches)}</td>
          <td>${metricCell(row.functions)}</td>
          <td>${row.uncoveredLines.length ? escapeHtml(row.uncoveredLines.join(', ')) : '-'}</td>
        </tr>`,
    )
    .join('');

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <title>T7-4-3 - Coverage evidence</title>
  <style>
    body { font-family: Segoe UI, Arial, sans-serif; margin: 32px; color: #17202a; background: #f7f9fb; }
    h1 { font-size: 26px; margin-bottom: 4px; }
    h2 { font-size: 18px; margin: 0 0 12px; }
    .meta { color: #5d6d7e; margin-bottom: 24px; }
    section { background: #fff; border: 1px solid #dfe6ec; border-radius: 8px; padding: 20px; margin-bottom: 20px; }
    .cards { display: flex; gap: 16px; }
    .card { flex: 1; border: 1px solid #d5dbdb; border-radius: 8px; padding: 16px; background: #fbfcfd; }
    .card p { margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { border-bottom: 1px solid #e5e9ec; padding: 8px 10px; text-align: left; }
    th { background: #eef3f7; }
    .path { font-family: Consolas, monospace; word-break: break-all; }
    .note { color: #5d6d7e; font-size: 13px; }
  </style>
</head>
<body>
  <h1>T7-4-3 - Báo cáo độ phủ test</h1>
  <p class="meta">Generated ${escapeHtml(summary.generatedAt)} - Node ${escapeHtml(summary.node)} - scope ${escapeHtml(summary.scope)}</p>
  <section id="summary">
    <h2>Tổng hợp</h2>
    <div class="cards">${cards}</div>
  </section>
  <section id="runs">
    <h2>Kết quả chạy</h2>
    <table>
      <thead><tr><th>Suite</th><th>Tests</th><th>Pass</th><th>Fail</th><th>Skip</th><th>Exit</th></tr></thead>
      <tbody>${runRows}</tbody>
    </table>
    <p class="note">Integration suite giữ lại 2 fail có sẵn trên main; coverage vẫn được ghi từ toàn bộ file chạy.</p>
  </section>
  <section id="files">
    <h2>Độ phủ theo file (combined)</h2>
    <table>
      <thead><tr><th>File</th><th>Lines</th><th>Branches</th><th>Functions</th><th>Uncovered lines</th></tr></thead>
      <tbody>${fileRows}</tbody>
    </table>
  </section>
  <section id="commands">
    <h2>Lệnh</h2>
    <pre>${escapeHtml(summary.suites.unit.command)}\n${escapeHtml(summary.suites.integration.command)}</pre>
  </section>
</body>
</html>`;
};

const captureScreenshots = async () => {
  const htmlPath = path.join(ARTIFACT_DIR, 'coverage.html');
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
    await page.goto(`file:///${htmlPath.replace(/\\/g, '/')}`, { waitUntil: 'networkidle0' });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'coverage-report.png'), fullPage: true });
    const summary = await page.$('#summary');
    if (summary) {
      await summary.screenshot({ path: path.join(ARTIFACT_DIR, 'coverage-summary.png') });
    }
    const files = await page.$('#files');
    if (files) {
      await files.screenshot({ path: path.join(ARTIFACT_DIR, 'coverage-files.png') });
    }
  } finally {
    await browser.close();
  }
};

const main = async () => {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

  const unit = runSuite('unit', filesFrom(pkg.scripts.test, 'node --test '));
  const integration = runSuite(
    'integration',
    filesFrom(pkg.scripts['test:integration'], 'node --test --test-concurrency=1 '),
    ['--test-concurrency=1'],
  );
  const combined = mergeCoverage(unit.coverage, integration.coverage);

  const summary = {
    task: 'T7-4-3',
    generatedAt: new Date().toISOString(),
    node: process.version,
    scope: 'src files loaded by unit and integration suites',
    suites: {
      unit: {
        command: unit.command,
        exitCode: unit.exitCode,
        stats: unit.stats,
        totals: unit.coverage.totals,
      },
      integration: {
        command: integration.command,
        exitCode: integration.exitCode,
        stats: integration.stats,
        totals: integration.coverage.totals,
      },
    },
    combined: {
      totals: combined.totals,
      rows: combined.rows,
    },
  };

  const html = renderHtml(summary);
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'coverage.json'), `${JSON.stringify(summary, null, 2)}\n`);
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'coverage.html'), html);
  fs.writeFileSync(
    path.join(ARTIFACT_DIR, 'terminal.log'),
    [
      'T7-4-3 coverage evidence',
      `generatedAt=${summary.generatedAt}`,
      `node=${summary.node}`,
      `scope=${summary.scope}`,
      '',
      `--- unit ---`,
      `command: ${unit.command}`,
      `exitCode: ${unit.exitCode}`,
      sanitize(unit.output),
      '',
      `--- integration ---`,
      `command: ${integration.command}`,
      `exitCode: ${integration.exitCode}`,
      sanitize(integration.output),
      '',
      `combined=${combined.totals.lines.pct}% lines, ${combined.totals.branches.pct}% branches, ${combined.totals.functions.pct}% functions`,
      '',
    ].join('\n'),
  );

  await captureScreenshots();

  console.log(
    `T7-4-3 coverage: ${combined.totals.lines.pct}% lines, ${combined.totals.branches.pct}% branches, ${combined.totals.functions.pct}% functions`,
  );
  console.log(`Artifacts: ${path.relative(ROOT, ARTIFACT_DIR)}`);
};

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
