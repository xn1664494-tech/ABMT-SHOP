'use strict';

/**
 * Static check: phat hien viec GAN vao bien chua khai bao trong JS phia client
 * (src/public/js/**). Day la loai loi da lam hong nut "Xac nhan" o trang
 * Quan ly don hang: mot commit xoa nham `var dialog = null;` khien
 * `dialog = document.getElementById(...)` nem ReferenceError duoi 'use strict',
 * lam dung toan bo script va khong gan duoc bat ky click handler nao.
 *
 * Pham vi: chi bao loi khi DICH cua phep gan / ++ / -- / for-in / for-of la mot
 * Identifier khong duoc khai bao trong file. Khong bao loi khi doc bien global
 * (window, document, Chart, fetch...) de tranh false-positive.
 *
 * Dung lai parser da co san qua devDependencies (@babel/parser, fallback esprima)
 * de khong phai them dependency moi.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_TARGETS = [path.join(ROOT, 'src', 'public', 'js')];

let parser = null;
let parserName = '';
try {
  parser = require('@babel/parser');
  parserName = '@babel/parser';
} catch (_babelError) {
  try {
    parser = require('esprima');
    parserName = 'esprima';
  } catch (_esprimaError) {
    console.error(
      'check-js-scope: khong tim thay parser JS (@babel/parser hoac esprima). '
        + 'Hay chay `npm install` (devDependencies) truoc.',
    );
    process.exit(1);
  }
}

// Cac ten co the duoc gan hop le ma khong can khai bao trong file.
const GLOBAL_ASSIGNABLE = new Set([
  'window', 'document', 'globalThis', 'self', 'top', 'parent', 'frames', 'opener',
  'console', 'navigator', 'location', 'history', 'screen', 'localStorage', 'sessionStorage',
  'crypto', 'performance', 'fetch', 'undefined', 'NaN', 'Infinity', 'arguments', 'event',
  'global', 'module', 'exports', 'require',
]);

const ASSIGN_OPERATORS = new Set([
  '=', '+=', '-=', '*=', '/=', '%=', '**=', '<<=', '>>=', '>>>=',
  '&=', '|=', '^=', '&&=', '||=', '??=',
]);

function parseScript(code) {
  // esprima
  if (typeof parser.parseScript === 'function') {
    return parser.parseScript(code, { loc: true, comment: false, tolerant: false });
  }
  // @babel/parser
  return parser.parse(code, { sourceType: 'script', errorRecovery: false });
}

function parseErrorLine(error) {
  if (error && error.loc && typeof error.loc.line === 'number') return error.loc.line;
  if (error && typeof error.lineNumber === 'number') return error.lineNumber;
  return 0;
}

function walk(node, visitor) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visitor);
    return;
  }
  if (typeof node.type === 'string') visitor(node);
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end' || key === 'extra') continue;
    if (key.endsWith('Comments')) continue;
    walk(node[key], visitor);
  }
}

function collectPatternNames(node, set) {
  if (!node) return;
  switch (node.type) {
    case 'Identifier':
      set.add(node.name);
      break;
    case 'ObjectPattern':
      for (const property of node.properties) {
        collectPatternNames(property.type === 'RestElement' ? property.argument : property.value, set);
      }
      break;
    case 'ArrayPattern':
      for (const element of node.elements) collectPatternNames(element, set);
      break;
    case 'RestElement':
      collectPatternNames(node.argument, set);
      break;
    case 'AssignmentPattern':
      collectPatternNames(node.left, set);
      break;
    case 'Property':
    case 'ObjectProperty':
      collectPatternNames(node.value, set);
      break;
    default:
      break;
  }
}

function collectDeclaredNames(ast) {
  const declared = new Set();
  walk(ast, (node) => {
    switch (node.type) {
      case 'VariableDeclarator':
        collectPatternNames(node.id, declared);
        break;
      case 'FunctionDeclaration':
      case 'FunctionExpression':
        if (node.id) declared.add(node.id.name);
        for (const param of node.params || []) collectPatternNames(param, declared);
        break;
      case 'ArrowFunctionExpression':
        for (const param of node.params || []) collectPatternNames(param, declared);
        break;
      case 'ClassDeclaration':
      case 'ClassExpression':
        if (node.id) declared.add(node.id.name);
        break;
      case 'CatchClause':
        collectPatternNames(node.param, declared);
        break;
      case 'ImportDefaultSpecifier':
      case 'ImportSpecifier':
      case 'ImportNamespaceSpecifier':
        if (node.local) declared.add(node.local.name);
        break;
      default:
        break;
    }
  });
  return declared;
}

function checkFile(filePath) {
  const code = fs.readFileSync(filePath, 'utf8');

  let ast;
  try {
    ast = parseScript(code);
  } catch (error) {
    return [{
      line: parseErrorLine(error),
      name: '(parse error)',
      message: error && error.message ? error.message : String(error),
    }];
  }

  const declared = collectDeclaredNames(ast);
  const problems = [];

  walk(ast, (node) => {
    const report = (identifier, how) => {
      if (!identifier || identifier.type !== 'Identifier') return;
      if (declared.has(identifier.name) || GLOBAL_ASSIGNABLE.has(identifier.name)) return;
      problems.push({
        line: identifier.loc && identifier.loc.start ? identifier.loc.start.line : 0,
        name: identifier.name,
        message: 'gan vao bien chua khai bao (' + how + ')',
      });
    };

    if (node.type === 'AssignmentExpression' && ASSIGN_OPERATORS.has(node.operator)) {
      report(node.left, node.operator);
    } else if (node.type === 'UpdateExpression') {
      report(node.argument, node.operator);
    } else if (node.type === 'ForInStatement' || node.type === 'ForOfStatement') {
      report(node.left, 'for');
    }
  });

  return problems;
}

function listJsFiles(target) {
  const out = [];
  if (!fs.existsSync(target)) return out;
  const stat = fs.statSync(target);
  if (stat.isFile()) {
    if (target.endsWith('.js')) out.push(target);
    return out;
  }
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) out.push(...listJsFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

/**
 * Kiem tra tat ca file .js trong cac thu muc/duong dan cho truoc.
 * @returns {{ files: number, problems: Array<{file:string,line:number,name:string,message:string}> }}
 */
function check(targets = DEFAULT_TARGETS) {
  const files = [];
  for (const target of targets) files.push(...listJsFiles(target));

  const problems = [];
  for (const file of files) {
    for (const problem of checkFile(file)) {
      problems.push({ file: path.relative(ROOT, file).replace(/\\/g, '/'), ...problem });
    }
  }
  return { files: files.length, problems };
}

function runCli(argv) {
  const targets = argv.length ? argv.map((p) => path.resolve(p)) : DEFAULT_TARGETS;
  const { files, problems } = check(targets);

  for (const problem of problems) {
    console.error(
      `JS_UNDECLARED_ASSIGN ${problem.file}:${problem.line} '${problem.name}' - ${problem.message}`,
    );
  }

  if (problems.length === 0) {
    console.log(`check-js-scope: OK (${files} files, ${parserName})`);
    return;
  }
  console.error(`check-js-scope: FAIL (${problems.length} problem(s) in ${files} files)`);
  process.exitCode = 1;
}

if (require.main === module) {
  runCli(process.argv.slice(2));
}

module.exports = { check, checkFile, listJsFiles, DEFAULT_TARGETS };
