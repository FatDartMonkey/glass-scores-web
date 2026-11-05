'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const ignoredDirectories = new Set(['.git', 'node_modules', 'server-data', 'dist', 'coverage']);
function collectJavaScript(directory, output = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignoredDirectories.has(entry.name)) collectJavaScript(path.join(directory, entry.name), output);
      continue;
    }
    if (entry.isFile() && entry.name.endsWith('.js')) output.push(path.join(directory, entry.name));
  }
  return output;
}
const files = collectJavaScript(root).sort();
let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' });
  if (result.error) {
    console.error('Could not check ' + path.relative(root, file) + ': ' + result.error.message);
    failed++;
  } else if (result.status !== 0) failed++;
}
if (failed) {
  console.error('\\nJavaScript syntax check failed for ' + failed + ' file(s).');
  process.exitCode = 1;
} else {
  console.log('JavaScript syntax check passed for ' + files.length + ' project file(s).');
}
