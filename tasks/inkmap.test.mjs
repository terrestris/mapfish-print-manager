import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { build } from 'esbuild';
import { firstValueFrom } from 'rxjs';
import { filter } from 'rxjs/operators';

import { buildInkmap, root, withPatchedInkmap } from './build-inkmap.mjs';

let temporary;
let layers;
let renderer;
const upstreamLayers = path.join(root, 'node_modules/@camptocamp/inkmap/src/printer/layers.js');

before(async () => {
  // Keep generated test modules inside the project so native ESM resolves shared dependencies.
  const { mkdir } = await import('node:fs/promises');
  await mkdir(path.join(root, 'build'), { recursive: true });
  temporary = await mkdtemp(path.join(root, 'build/inkmap-test-'));
  renderer = path.join(temporary, 'renderer');
  await buildInkmap(renderer);
  await withPatchedInkmap(async source => {
    await build({
      stdin: {
        contents: `export { createLayer } from './printer/layers.js'; export { state } from 'test-state';`,
        resolveDir: path.join(source, 'src')
      },
      outfile: path.join(temporary, 'layers.mjs'),
      bundle: true,
      packages: 'external',
      platform: 'browser',
      format: 'esm',
      // Only environment/OL boundaries are mocked. All Inkmap logic comes from the same
      // isolated patched sources as the published bundle, never a copied rendering snippet.
      plugins: [{
        name: 'render-boundaries',
        setup(builder) {
          const mocks = {
            'test-state': 'export const state = { calls: [], options: [], styles: [] };',
            'ol/dom.js': 'export const createCanvasContext2D = () => ({ canvas: { style: {} } });',
            'ol/source/VectorTile.js': `export default class {
              on() {} setTileLoadFunction() {}
            }`,
            'ol/layer/VectorTile.js': `import { state } from 'test-state';
              export default class {
                constructor(options) { this.options = options; state.options.push(options); }
                setSource(source) { this.source = source; }
                getSource() { return this.source; }
                getDeclutter() { return this.options.declutter; }
                getRenderer() { return { renderFrame: frame => {
                  state.calls.push('frame');
                  if (state.calls.length === 2) state.finalFrame = frame;
                } }; }
                renderDeclutter(frame, layerState) {
                  state.calls.push('declutter'); state.layerState = layerState;
                }
                renderDeferred() { state.calls.push('deferred'); }
              }`,
            'printer-utils': `export const useContainer = () => {};
              export const generateGetFeatureUrl = () => {};
              export const makeLayerFrameState = () => ({
                layerStatesArray: [{ opacity: 1 }],
                tileQueue: {
                  queuedElements_: { tile: true }, reprioritize() {},
                  loadMoreTiles() { delete this.queuedElements_.tile; }, getTilesLoading() { return 0; }
                }
              });`,
            'geostyler-openlayers-parser': 'export default class {}',
            'ol-mapbox-style': `import { state } from 'test-state';
              import Source from 'ol/source/VectorTile.js';
              export const applyBackground = async (layer, style) => { state.calls.push('background'); };
              export const applyStyle = async (layer, style) => {
                state.calls.push('style'); state.styles.push(style); layer.setSource(new Source());
              };`
          };
          builder.onResolve({ filter: /./ }, args => {
            const name = args.path === './utils.js' && args.importer.endsWith('/printer/layers.js') ?
              'printer-utils' : args.path;
            return name in mocks ? { path: name, namespace: 'mock' } : undefined;
          });
          builder.onLoad({ filter: /./, namespace: 'mock' }, args => ({ contents: mocks[args.path], loader: 'js' }));
        }
      }]
    });
  });
  layers = await import(pathToFileURL(path.join(temporary, 'layers.mjs')));
});

after(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true });
});

const render = async spec => {
  layers.state.calls = [];
  layers.state.options = [];
  layers.state.styles = [];
  return firstValueFrom(layers.createLayer(0, { type: 'VectorTile', ...spec }, {
    size: [10, 10], viewState: { projection: 'EPSG:3857' }
  }).pipe(filter(([progress]) => progress === 1)));
};

for (const declutter of [true, false, undefined]) {
  test(`patched vector tile label passes (declutter=${declutter})`, async () => {
    const result = await render({ url: 'https://tiles.example/{z}/{x}/{y}.pbf', declutter });
    assert.deepEqual(layers.state.calls, ['frame', 'frame', 'declutter', 'deferred']);
    assert.deepEqual(layers.state.options, [{ declutter: declutter ?? true, renderMode: 'vector' }]);
    assert.ok(result[1]);
    assert.deepEqual(layers.state.layerState, { opacity: 1 });
    assert.deepEqual(layers.state.finalFrame.declutter, declutter === false ? undefined : {});
  });
}

test('preserves an explicit vector tile render mode', async () => {
  await render({ url: 'https://tiles.example/{z}/{x}/{y}.pbf', renderMode: 'hybrid' });
  assert.equal(layers.state.options[0].renderMode, 'hybrid');
});

test('handles absent/array/schemed sprites and inline sources, and applies backgrounds before styles', async () => {
  const originalFetch = globalThis.fetch;
  try {
    for (const sprite of [undefined, [{ id: 'default', url: 'https://maps.example/sprite' }], 'data:sprite', 'blob:sprite']) {
      const style = {
        version: 8, sprite,
        sources: { tiles: { type: 'vector', tiles: ['https://tiles.example/{z}/{x}/{y}'] } },
        layers: [{ id: 'bg', type: 'background' }, { id: 'labels', type: 'symbol', source: 'tiles' }]
      };
      globalThis.fetch = async () => ({ ok: true, json: async () => structuredClone(style) });
      await render({ styleUrl: 'blob:style' });
      assert.deepEqual(layers.state.calls, ['background', 'style', 'frame', 'frame', 'declutter', 'deferred']);
      assert.deepEqual(layers.state.styles, [style]);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('build leaves installed Inkmap untouched and always removes isolated source directories', async () => {
  const original = await readFile(upstreamLayers);
  let isolated;
  await assert.rejects(withPatchedInkmap(async source => {
    isolated = source;
    assert.notDeepEqual(await readFile(path.join(source, 'src/printer/layers.js')), original);
    throw new Error();
  }));
  assert.deepEqual(await readFile(upstreamLayers), original);
  await assert.rejects(stat(isolated));
});

test('published renderer has one printer, patched readable sources, types, patches and original license', async () => {
  const bundle = await readFile(path.join(renderer, 'inkmap.js'), 'utf8');
  const map = JSON.parse(await readFile(path.join(renderer, 'inkmap.js.map'), 'utf8'));
  assert.equal(map.sources.filter(name => name.endsWith('/printer/dispatcher.js')).length, 1);
  assert.ok(map.sources.every(name => !name.includes('node_modules')));
  assert.ok(!bundle.includes('inkmap-worker.js'));
  assert.ok(!bundle.includes('geostyler-legend'));
  const utils = map.sourcesContent[map.sources.findIndex(name => name.endsWith('/main/utils.js'))];
  assert.ok(utils.includes('export const printerReady = Promise.resolve(false)'));
  assert.ok(!utils.includes('serviceWorker.register'));
  assert.deepEqual(await readFile(path.join(renderer, 'INKMAP_LICENSE.txt')),
    await readFile(path.join(root, 'node_modules/@camptocamp/inkmap/LICENSE.txt')));
  assert.deepEqual(await readFile(path.join(renderer, 'patches/@camptocamp+inkmap+2.0.0.patch')),
    await readFile(path.join(root, 'patches/@camptocamp+inkmap+2.0.0.patch')));
  assert.ok((await readFile(path.join(renderer, 'inkmap.d.ts'), 'utf8')).includes('queuePrint'));
});

test('bundled exchanges use private channels, never standalone Inkmap job/status channels', async () => {
  const bundle = await readFile(path.join(renderer, 'inkmap.js'), 'utf8');
  const map = JSON.parse(await readFile(path.join(renderer, 'inkmap.js.map'), 'utf8'));
  for (const exchange of ['main', 'printer']) {
    const index = map.sources.findIndex(name => name.endsWith(`/${exchange}/exchange.js`));
    assert.notEqual(index, -1);
    const source = map.sourcesContent[index];
    for (const channel of ['toMain', 'toPrinter']) {
      const privateName = `mapfish-print-manager.inkmap.${channel}`;
      assert.equal(source.split(`'${privateName}'`).length - 1, 1);
      assert.ok(bundle.includes(privateName));
    }
    assert.doesNotMatch(source, /['"]inkmap\.(?:toMain|toPrinter)['"]/);
  }
  assert.doesNotMatch(bundle, /['"]inkmap\.(?:toMain|toPrinter)['"]/);
  assert.deepEqual(await readFile(path.join(renderer, 'patches/inkmap-private-channels.patch')),
    await readFile(path.join(root, 'patches/inkmap-private-channels.patch')));
});

test('importing the library does not evaluate the renderer', async () => {
  // Native Node has no window: evaluating Inkmap would fail immediately. Keep its dynamic
  // import external and normalize extensionless imports for this Node-only check.
  await build({
    entryPoints: [path.join(root, 'src/index.ts')],
    outfile: path.join(temporary, 'library.mjs'),
    bundle: true, packages: 'external', format: 'esm', platform: 'browser',
    plugins: [{
      name: 'native-esm-paths',
      setup(builder) {
        builder.onResolve({ filter: /^(ol|lodash)\// }, args => ({
          path: args.path.endsWith('.js') ? args.path : `${args.path}.js`, external: true
        }));
        builder.onResolve({ filter: /\/renderer\/inkmap\.js$/ }, () => ({
          path: pathToFileURL(path.join(renderer, 'inkmap.js')).href, external: true
        }));
      }
    }]
  });
  assert.equal(typeof globalThis.window, 'undefined');
  const library = await import(pathToFileURL(path.join(temporary, 'library.mjs')));
  assert.equal(typeof library.MapFishPrintV3Manager, 'function');
});