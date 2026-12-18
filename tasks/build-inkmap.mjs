import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { applyPatch, parsePatch } from 'diff';
import { build } from 'esbuild';

export const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const inkmapRoot = path.dirname(require.resolve('@camptocamp/inkmap/package.json'));
const patchRoot = path.join(root, 'patches');

/** Use pristine installed sources, never patch node_modules (also safe for parallel builds). */
export async function withPatchedInkmap(callback) {
  const { version } = JSON.parse(await readFile(path.join(inkmapRoot, 'package.json'), 'utf8'));
  assert.equal(version, '2.0.0', 'Review the Inkmap patches before upgrading');
  const temporary = await mkdtemp(path.join(tmpdir(), 'mapfish-inkmap-'));
  try {
    await cp(path.join(inkmapRoot, 'src'), path.join(temporary, 'src'), { recursive: true });
    for (const name of (await readdir(patchRoot)).filter(name => name.endsWith('.patch')).sort()) {
      for (const patch of parsePatch(await readFile(path.join(patchRoot, name), 'utf8'), { strict: true })) {
        const prefix = 'node_modules/@camptocamp/inkmap/';
        const oldName = patch.oldFileName.replace(/^a\//, '');
        const newName = patch.newFileName.replace(/^b\//, '');
        assert.equal(oldName, newName);
        assert.ok(oldName.startsWith(`${prefix}src/`));
        const target = path.resolve(temporary, oldName.slice(prefix.length));
        assert.ok(target.startsWith(`${temporary}${path.sep}src${path.sep}`));
        const patched = applyPatch(await readFile(target, 'utf8'), patch, { fuzzFactor: 0 });
        assert.notEqual(patched, false, `Inkmap patch no longer applies: ${name}`);
        await writeFile(target, patched);
      }
    }
    return await callback(temporary);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

export async function buildInkmap(outdir = path.join(root, 'dist/renderer')) {
  return withPatchedInkmap(async source => {
    await mkdir(outdir, { recursive: true });
    const result = await build({
      stdin: {
        contents: `export { queuePrint, getJobStatus, cancelJob } from './main/index.js';`,
        resolveDir: path.join(source, 'src'),
        sourcefile: 'inkmap-entry.js'
      },
      outfile: path.join(outdir, 'inkmap.js'),
      bundle: true,
      format: 'esm',
      platform: 'browser',
      target: 'es2022',
      minify: true,
      nodePaths: [path.join(root, 'node_modules')],
      // Share OL constructors/projections, the style parsers and other substantial dependencies.
      external: ['ol', 'ol/*', 'ol-mapbox-style', 'geostyler-openlayers-parser', 'rxjs', 'rxjs/*', 'proj4', 'lodash'],
      plugins: [{
        name: 'shared-runtime-imports',
        setup(builder) {
          // Unlike the source package, our output is strict ESM for Webpack consumers too.
          builder.onResolve({ filter: /^lodash\// }, args => ({
            path: args.path.endsWith('.js') ? args.path : `${args.path}.js`,
            external: true
          }));
          // The upstream barrel imports its legend renderer even though we expose no legend API.
          builder.onResolve({ filter: /^geostyler-legend\// }, args => ({
            path: args.path,
            external: true,
            sideEffects: false
          }));
        }
      }],
      sourcemap: true,
      sourcesContent: true,
      legalComments: 'linked',
      metafile: true,
      banner: { js: '/* Patched Inkmap 2.0.0 (CeCILL-C). See THIRD_PARTY_NOTICES.txt and inkmap.js.map for source. */' }
    });
    // Fail rather than accidentally ship another OL runtime, unpatched Inkmap, or an undeclared package.
    for (const input of Object.keys(result.metafile.inputs)) {
      assert.ok(!input.includes('node_modules'), `Unexpected bundled dependency: ${input}`);
    }
    const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
    for (const output of Object.values(result.metafile.outputs)) {
      for (const dependency of output.imports.filter(item => item.external)) {
        const name = dependency.path.startsWith('@') ? dependency.path.split('/').slice(0, 2).join('/') :
          dependency.path.split('/')[0];
        assert.ok(pkg.dependencies[name] || pkg.peerDependencies[name], `Undeclared renderer dependency: ${name}`);
        assert.notEqual(name, '@camptocamp/inkmap');
      }
    }
    // Keep published source URLs reproducible; do not expose ephemeral build directory names.
    const mapPath = path.join(outdir, 'inkmap.js.map');
    const sourceMap = JSON.parse(await readFile(mapPath, 'utf8'));
    sourceMap.sources = sourceMap.sources.map(name => `inkmap-2.0.0/${name.slice(name.lastIndexOf('/src/') + 1)}`);
    await writeFile(mapPath, `${JSON.stringify(sourceMap)}\n`);
    await cp(path.join(root, 'src/renderer/inkmap.d.ts'), path.join(outdir, 'inkmap.d.ts'));
    await cp(path.join(inkmapRoot, 'LICENSE.txt'), path.join(outdir, 'INKMAP_LICENSE.txt'));
    await cp(patchRoot, path.join(outdir, 'patches'), { recursive: true });
    await writeFile(path.join(outdir, 'THIRD_PARTY_NOTICES.txt'), [
      '@camptocamp/inkmap 2.0.0 — Copyright Camptocamp and contributors.',
      'License: CeCILL-C (full original license in INKMAP_LICENSE.txt).',
      'Upstream: https://github.com/camptocamp/inkmap; npm package @camptocamp/inkmap@2.0.0.',
      'Modified by @terrestris/mapfish-print-manager contributors:',
      '- vector tile declutter/deferred rendering, backgrounds and optional/inline resource URLs;',
      '- main-thread-only printer: no service worker registration or consumer worker assets;',
      '- private mapfish-print-manager.inkmap.toMain/toPrinter event channels, isolated from standalone Inkmap.',
      '- exchange-channel debug logging removed to avoid logging print specifications and status payloads.',
      'Package license expression: MIT AND CECILL-C; manager own sources remain MIT, this renderer is CeCILL-C.',
      'Exact modifications are included in patches/. Readable bundled source is embedded in inkmap.js.map',
      '(sourcesContent); retain this source map, license and notices when redistributing the renderer.',
      'Other libraries are external dependencies, not embedded copies, and retain their own licenses.',
      ''
    ].join('\n'));
    return result;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await buildInkmap();
}