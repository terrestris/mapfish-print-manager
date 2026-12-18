import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { build } from 'esbuild';
import { get as getProjection } from 'ol/proj.js';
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
            'test-state': 'export const state = { calls: [], options: [], styles: [], draws: [] };',
            'ol/dom.js': `import { state } from 'test-state';
              export const createCanvasContext2D = (width, height) => {
                const stack = [];
                const context = {
                  canvas: { width, height, style: {} },
                  globalAlpha: 0.3, globalCompositeOperation: 'xor', fillStyle: '#abcdef',
                  save() { stack.push([this.globalAlpha, this.globalCompositeOperation, this.fillStyle]); },
                  restore() { [this.globalAlpha, this.globalCompositeOperation, this.fillStyle] = stack.pop(); },
                  fillRect(...rect) {
                    state.calls.push('background-fill');
                    state.draws.push({ color: this.fillStyle, alpha: this.globalAlpha,
                      operation: this.globalCompositeOperation, rect });
                  }
                };
                state.context = context;
                return context;
              };`,
            'ol/layer/VectorTile.js': `import { state } from 'test-state';
              import VectorTileLayer from 'real-vector-tile-layer';
              import { getUid } from 'ol/util.js';
              export default class extends VectorTileLayer {
                constructor(options) {
                  super(options); state.options.push(options); state.layer = this;
                  if (state.background !== undefined) this.setBackground(state.background);
                }
                createRenderer() {
                  const renderer = super.createRenderer();
                  // Bypass tile fetching/canvas setup only. Symbol selection, layer-level
                  // decluttering and deferred flushing execute installed OL's real code.
                  renderer.getTileRenderTransform = () => [1, 0, 0, 1, 0, 0];
                  renderer.renderFrame = frame => {
                    state.calls.push('frame');
                    renderer.useContainer();
                    if (frame.tileQueue.queuedElements_.tile) return;
                    state.finalFrame = frame;
                    const deferred = {};
                    const group = {
                      hasExecutors: () => true, getClipCoords: () => null,
                      getDeferredZIndexContexts: () => deferred,
                      getRenderedContext: () => renderer.context,
                      execute(context, size, transform, rotation, hifi, types, tree) {
                        for (const type of types.filter(type => ['Image', 'Text'].includes(type))) {
                          const draw = () => state.draws.push(type);
                          if (tree) (deferred[0] ??= []).push({ draw, clear() {} });
                          else draw();
                        }
                      }
                    };
                    renderer.renderedTiles = [{
                      tileCoord: [0, 0, 0], getReplayState: () => ({ dirty: false }),
                      executorGroups: { [getUid(this)]: [group] }
                    }];
                    renderer.postRender(renderer.context, frame);
                  };
                  return renderer;
                }
                renderDeclutter(frame, layerState) {
                  state.calls.push('declutter'); state.layerState = layerState;
                  super.renderDeclutter(frame, layerState);
                }
                renderDeferred(frame) {
                  state.calls.push('deferred'); super.renderDeferred(frame);
                }
              }`,
            'printer-utils': `export function useContainer(context) { this.context = context; }
              export const generateGetFeatureUrl = () => {};
              export const makeLayerFrameState = (root, layer, opacity = 1) => ({
                ...root, layerStatesArray: [{ opacity }],
                tileQueue: {
                  queuedElements_: { tile: true }, reprioritize() {},
                  loadMoreTiles() { delete this.queuedElements_.tile; }, getTilesLoading() { return 0; }
                }
              });`,
            'geostyler-openlayers-parser': 'export default class {}',
            'ol-mapbox-style': `import { state } from 'test-state';
              import Source from 'ol/source/VectorTile.js';
              import { applyBackground as realApplyBackground } from 'real-mapbox-style';
              export const applyBackground = async (layer, style) => {
                state.calls.push('background'); return realApplyBackground(layer, style);
              };
              export const applyStyle = async (layer, style) => {
                state.calls.push('style'); state.styles.push(style); layer.setSource(new Source({}));
              };`
          };
          builder.onResolve({ filter: /./ }, args => {
            if (args.path === 'real-vector-tile-layer') return { path: 'ol/layer/VectorTile.js', external: true };
            if (args.path === 'real-mapbox-style') return { path: 'ol-mapbox-style', external: true };
            const name = args.path === './utils.js' && args.importer.endsWith('/printer/layers.js') ?
              'printer-utils' : args.path;
            return name in mocks ? { path: name, namespace: 'mock' } : undefined;
          });
          builder.onLoad({ filter: /./, namespace: 'mock' }, args => ({
            contents: mocks[args.path], loader: 'js', resolveDir: root
          }));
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
  layers.state.draws = [];
  layers.state.finalFrame = undefined;
  layers.state.layerState = undefined;
  return firstValueFrom(layers.createLayer(0, { type: 'VectorTile', ...spec }, {
    size: [10, 10], layerIndex: 0, viewHints: [0, 0],
    pixelToCoordinateTransform: [1, 0, 0, 1, 0, 0],
    viewState: { projection: getProjection('EPSG:3857'), resolution: 100, rotation: 0 }
  }).pipe(filter(([progress]) => progress === 1)));
};

for (const declutter of [true, false, undefined]) {
  test(`patched vector tile label passes (declutter=${declutter})`, async () => {
    const result = await render({ url: 'https://tiles.example/{z}/{x}/{y}.pbf', declutter });
    assert.deepEqual(layers.state.calls, declutter === false ? ['frame', 'frame'] :
      ['frame', 'frame', 'declutter', 'deferred']);
    assert.deepEqual(layers.state.options, [{ declutter: declutter ?? true, renderMode: 'vector' }]);
    assert.ok(result[1]);
    assert.deepEqual(layers.state.layerState, declutter === false ? undefined : { opacity: 1 });
    assert.equal(!!layers.state.finalFrame.declutter, declutter !== false);
    // Both paths retain icons and labels; enabled symbols flush through real OL deferred rendering.
    assert.deepEqual(layers.state.draws, ['Image', 'Text']);
  });
}

test('preserves an explicit vector tile render mode', async () => {
  await render({ url: 'https://tiles.example/{z}/{x}/{y}.pbf', renderMode: 'hybrid' });
  assert.equal(layers.state.options[0].renderMode, 'hybrid');
});

for (const declutter of [false, true]) {
  for (const functional of [false, true]) {
    test(`paints resolved background behind symbols and restores canvas state (declutter=${declutter}, function=${functional})`, async () => {
      const resolutions = [];
      layers.state.background = functional ? resolution => {
        resolutions.push(resolution);
        return 'rgba(20, 40, 60, 0.5)';
      } : 'rgba(20, 40, 60, 0.5)';
      try {
        await render({ url: 'https://tiles.example/{z}/{x}/{y}.pbf', declutter, opacity: 0.6 });
        assert.deepEqual(resolutions, functional ? [100] : []);
        assert.deepEqual(layers.state.draws, ['Image', 'Text', {
          color: 'rgba(20, 40, 60, 0.5)', alpha: 0.6,
          operation: 'destination-over', rect: [0, 0, 10, 10]
        }]);
        assert.equal(layers.state.calls.at(-1), 'background-fill');
        assert.equal(layers.state.context.globalCompositeOperation, 'xor');
        assert.equal(layers.state.context.globalAlpha, 0.3);
        assert.equal(layers.state.context.fillStyle, '#abcdef');
      } finally {
        delete layers.state.background;
      }
    });
  }
}

for (const background of [undefined, false, () => undefined]) {
  test(`does not paint an absent/disabled background (${typeof background})`, async () => {
    layers.state.background = background;
    try {
      await render({ url: 'https://tiles.example/{z}/{x}/{y}.pbf' });
      assert.deepEqual(layers.state.draws, ['Image', 'Text']);
      assert.equal(layers.state.context.globalCompositeOperation, 'xor');
      assert.equal(layers.state.context.globalAlpha, 0.3);
    } finally {
      delete layers.state.background;
    }
  });
}

test('real Mapbox background resolution includes background-opacity without applying it twice', async () => {
  const originalFetch = globalThis.fetch;
  try {
    for (const opacity of [0, 0.4, 1]) {
      globalThis.fetch = async () => ({ ok: true, json: async () => ({
        version: 8, sources: { tiles: { type: 'vector', tiles: ['https://tiles.example/{z}/{x}/{y}'] } },
        layers: [{ id: 'bg', type: 'background', paint: {
          'background-color': '#204060', 'background-opacity': opacity
        } }, { id: 'labels', type: 'symbol', source: 'tiles' }]
      }) });
      await render({ styleUrl: 'blob:style', opacity: 0.5 });
      // ol-mapbox-style omits fully transparent colors instead of returning rgba(...,0).
      if (opacity === 0) {
        assert.equal(layers.state.layer.getBackground()(100), undefined);
        assert.deepEqual(layers.state.draws, ['Image', 'Text']);
        assert.equal(layers.state.context.globalCompositeOperation, 'xor');
        continue;
      }
      const background = layers.state.draws.at(-1);
      assert.equal(background.color, layers.state.layer.getBackground()(100));
      const components = background.color.match(/[\d.]+/g).map(Number);
      assert.deepEqual(components, [32, 64, 96, opacity]);
      assert.equal(background.alpha, 0.5);
      assert.equal(background.operation, 'destination-over');
      assert.deepEqual(layers.state.draws.slice(0, -1), ['Image', 'Text']);
      assert.equal(layers.state.context.globalCompositeOperation, 'xor');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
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
      assert.deepEqual(layers.state.calls, ['background', 'style', 'frame', 'frame', 'declutter', 'deferred', 'background-fill']);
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