// Checks that the built dist folder resolves under strict Node.js ESM rules
// (which bundlers like webpack 5 also apply to packages with "type": "module").
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const distDir = resolve(import.meta.dirname, '..', 'dist');

const resolutionErrorCodes = [
  'ERR_MODULE_NOT_FOUND',
  'ERR_UNSUPPORTED_DIR_IMPORT',
  'ERR_PACKAGE_PATH_NOT_EXPORTED',
  'ERR_UNKNOWN_FILE_EXTENSION'
];

const files = readdirSync(distDir, { recursive: true })
  .map(file => join(distDir, file));

if (!files.some(file => file.endsWith('.js'))) {
  console.error(`No JavaScript files found in ${distDir}, run "npm run build:dist" first.`);
  process.exit(1);
}

let failed = false;

for (const file of files.filter(f => f.endsWith('.js'))) {
  try {
    await import(pathToFileURL(file).href);
  } catch (error) {
    // Runtime errors (e.g. missing browser globals) are not packaging issues.
    if (resolutionErrorCodes.includes(error.code) || error instanceof SyntaxError) {
      console.error(`${relative(distDir, file)}: ${error.message}`);
      failed = true;
    } else {
      console.warn(`${relative(distDir, file)}: ignoring runtime error: ${error.message}`);
    }
  }
}

const specifierRegex = /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]*)['"]/g;

for (const file of files.filter(f => f.endsWith('.d.ts'))) {
  for (const [, specifier] of readFileSync(file, 'utf8').matchAll(specifierRegex)) {
    const target = resolve(dirname(file), specifier.replace(/\.js$/, '.d.ts'));
    if (!specifier.endsWith('.js') || !existsSync(target)) {
      console.error(`${relative(distDir, file)}: cannot resolve '${specifier}'`);
      failed = true;
    }
  }
}

if (failed) {
  process.exit(1);
}

console.log('dist resolves under Node.js ESM.');
