import { deserialize, serialize } from 'node:v8';

import { disableFetchMocks, enableFetchMocks } from 'jest-fetch-mock';
import LayerGroup from 'ol/layer/Group';
import Layer from 'ol/layer/Layer';
import VectorTileLayer from 'ol/layer/VectorTile';
import Map from 'ol/Map';
import { get as getProjection } from 'ol/proj';
import Source from 'ol/source/Source';
import VectorTileSource from 'ol/source/VectorTile';
import Stroke from 'ol/style/Stroke';
import Style from 'ol/style/Style';
import { createXYZ, extentFromProjection } from 'ol/tilegrid';
import TileGrid from 'ol/tilegrid/TileGrid';
import { apply } from 'ol-mapbox-style';
import { of, Subject } from 'rxjs';

import { createMapboxPrintLayers, isVectorTilePrintLayer, rasterizeVectorTileLayer } from '../../src/util/InkmapUtil';

// apply() is real; no tiles are decoded here. Keep its unused ESM-only PBF decoder out of CommonJS Jest.
jest.mock('pbf', () => jest.fn());
// These fill/line fixtures do not use font conversion either.
jest.mock('mapbox-to-css-font', () => jest.fn());

// Use the actual ESM implementation, not the UMD entry's incompatible OL default imports.
jest.mock('ol-mapbox-style', () => jest.requireActual(
  require.resolve('ol-mapbox-style').replace('/dist/olms.js', '/src/apply.js')
));

jest.mock('../../src/renderer/inkmap.js', () => ({
  queuePrint: jest.fn(),
  getJobStatus: jest.fn(),
  cancelJob: jest.fn()
}), { virtual: true });

jest.mock('geostyler-openlayers-parser', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({ readStyle: jest.fn() }))
}));

// Requiring the mock here does not load Inkmap's live browser printer.
const inkmap = jest.requireMock('../../src/renderer/inkmap.js');

const makeLayer = () => new VectorTileLayer({
  source: new VectorTileSource({
    url: 'https://tiles.example/{z}/{x}/{y}.pbf',
    maxZoom: 16
  }),
  properties: { name: 'Public tiles' }
});

const options = () => ({
  extent: [-100, -50, 100, 50],
  projection: getProjection('EPSG:3857')!,
  resolution: 1,
  dpi: 150
});

describe('InkmapUtil', () => {
  const originalClone = globalThis.structuredClone;
  const originalCreateUrl = URL.createObjectURL;
  const originalRevokeUrl = URL.revokeObjectURL;

  beforeAll(() => {
    enableFetchMocks();
    // jsdom omits these browser APIs; v8 preserves structured-clone semantics for style objects.
    globalThis.structuredClone = value => deserialize(serialize(value));
    URL.createObjectURL = jest.fn(() => 'blob:print-style');
    URL.revokeObjectURL = jest.fn();
  });
  afterAll(() => {
    disableFetchMocks();
    globalThis.structuredClone = originalClone;
    URL.createObjectURL = originalCreateUrl;
    URL.revokeObjectURL = originalRevokeUrl;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    inkmap.queuePrint.mockResolvedValue(7);
    inkmap.getJobStatus.mockReturnValue(of({
      status: 'finished',
      errors: [],
      imageBlob: new Blob(['png'], { type: 'image/png' })
    }));
  });

  afterEach(() => jest.restoreAllMocks());

  it('detects native tiles and observable MapLibre metadata, but not ordinary sources', () => {
    expect(isVectorTilePrintLayer(makeLayer())).toBe(true);
    const layer = new Layer({ source: new Source({}) });
    layer.set('mapLibreOptions', { style: 'style.json' });
    expect(isVectorTilePrintLayer(layer)).toBe(true);
    expect(isVectorTilePrintLayer(new Layer({ source: new Source({}) }))).toBe(false);
  });

  it('splits sources into ordered runs and resolves relative resources without copying credentials', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        version: 8,
        sprite: './sprites/sprite',
        glyphs: './fonts/{fontstack}/{range}.pbf',
        sources: {
          a: { type: 'vector', tiles: ['./tiles/{z}/{x}/{y}.pbf'] },
          b: { type: 'vector', url: './tilejson.json' }
        },
        layers: [
          { id: 'bg', type: 'background' },
          { id: 'a1', type: 'fill', source: 'a' },
          { id: 'b1', type: 'line', source: 'b' },
          { id: 'a2', type: 'symbol', source: 'a' }
        ]
      })
    } as Response);
    const layer = new Layer({ properties: {
      mapLibreOptions: { style: 'https://maps.example/styles/style.json' }
    } });
    const groups = await createMapboxPrintLayers(layer);
    expect(groups.map(group => group.style.layers.map(item => item.id))).toEqual([
      ['bg', 'a1'], ['b1'], ['a2']
    ]);
    expect(groups[0].style.sources.a.tiles).toEqual(['https://maps.example/styles/tiles/{z}/{x}/{y}.pbf']);
    expect(groups[1].style.sources.b.url).toBe('https://maps.example/styles/tilejson.json');
    expect(groups[0].style.sprite).toBe('https://maps.example/styles/sprites/sprite');
    expect(groups[0].style.glyphs).toBe('https://maps.example/styles/fonts/{fontstack}/{range}.pbf');
    expect(fetchMock.mock.calls[0][1]).not.toHaveProperty('headers');
    expect(fetchMock.mock.calls[0][1]).not.toHaveProperty('credentials');
  });

  it('keeps only the style layers used by an OpenLayers vector tile layer', async () => {
    const layer = makeLayer();
    layer.setProperties({
      'mapbox-source': 'a',
      'mapbox-layers': ['a1'],
      'mapbox-style': {
        version: 8,
        sources: { a: { type: 'vector', tiles: ['https://tiles.example/{z}/{x}/{y}'] } },
        layers: [{ id: 'a1', source: 'a' }, { id: 'a2', source: 'a' }]
      }
    });
    expect((await createMapboxPrintLayers(layer))[0].style.layers).toEqual([{ id: 'a1', source: 'a' }]);
  });

  it('uses printStyleUrl before the live style and passes its abort signal to fetch', async () => {
    const layer = makeLayer();
    layer.set('printStyleUrl', 'https://maps.example/style.json');
    layer.set('mapbox-style', {});
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false } as Response);
    const signal = new AbortController().signal;
    await expect(createMapboxPrintLayers(layer, signal)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledWith('https://maps.example/style.json', { signal });
  });

  it('uses an inherited URL for style-relative resources and forwards it through rasterization', async () => {
    const style = {
      version: 8,
      sprite: './sprites/sprite',
      glyphs: './fonts/{fontstack}/{range}.pbf',
      sources: {
        a: { type: 'vector', tiles: ['./tiles/{z}/{x}/{y}.pbf'] },
        b: { type: 'vector', url: './tilejson.json' }
      },
      layers: [{ id: 'a', type: 'fill', source: 'a' }, { id: 'b', type: 'line', source: 'b' }]
    };
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true, json: async () => style
    } as Response);
    const layer = makeLayer();
    layer.set('mapbox-layers', ['a', 'b']);
    const inheritedStyle = { style: {}, styleUrl: 'https://maps.example/styles/style.json' };
    const signal = new AbortController().signal;
    const groups = await createMapboxPrintLayers(layer, signal, inheritedStyle);
    expect(fetchMock).toHaveBeenCalledWith(inheritedStyle.styleUrl, { signal });
    expect(groups[0].style.sources.a.tiles).toEqual(['https://maps.example/styles/tiles/{z}/{x}/{y}.pbf']);
    expect(groups[1].style.sources.b.url).toBe('https://maps.example/styles/tilejson.json');
    expect(groups[0].style.sprite).toBe('https://maps.example/styles/sprites/sprite');
    expect(groups[0].style.glyphs).toBe('https://maps.example/styles/fonts/{fontstack}/{range}.pbf');
    expect(style.sources.a.tiles).toEqual(['./tiles/{z}/{x}/{y}.pbf']);

    await rasterizeVectorTileLayer(layer, { ...options(), inheritedStyle });
    expect(inkmap.queuePrint).toHaveBeenCalledWith(expect.objectContaining({
      layers: [
        { type: 'VectorTile', opacity: 1, styleUrl: 'blob:print-style' },
        { type: 'VectorTile', opacity: 1, styleUrl: 'blob:print-style' }
      ]
    }));
  });

  it.each(['mapLibreOptions', 'printStyleUrl', 'mapbox-style'])(
    'prefers the child %s over all inherited metadata', async property => {
      const style = {
        version: 8,
        sources: { own: { type: 'vector', tiles: ['https://own.example/{z}/{x}/{y}'] } },
        layers: [{ id: 'own', type: 'fill', source: 'own' }]
      };
      const layer = makeLayer();
      if (property === 'mapLibreOptions') {
        layer.set(property, { style });
        layer.set('printStyleUrl', 'https://unused.example/style.json');
        layer.set('mapbox-style', {});
      } else if (property === 'printStyleUrl') {
        layer.set(property, 'https://own.example/style.json');
        layer.set('mapbox-style', {});
      } else {
        layer.set(property, style);
      }
      const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true, json: async () => style
      } as Response);
      const groups = await createMapboxPrintLayers(layer, undefined, {
        style: {}, styleUrl: 'https://ancestor.example/style.json'
      });
      expect(groups[0].style.layers).toEqual(style.layers);
      if (property === 'printStyleUrl') {
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock).toHaveBeenCalledWith('https://own.example/style.json', { signal: undefined });
      } else {
        expect(fetchMock).not.toHaveBeenCalled();
      }
    }
  );

  it.each(['group', 'map'])('prints real apply() subsets from a %s without duplicate backgrounds', async kind => {
    const target = kind === 'group' ? new LayerGroup() : new Map({});
    const style = {
      version: 8,
      sources: {
        a: { type: 'vector', tiles: ['https://a.example/{z}/{x}/{y}.pbf'] },
        b: { type: 'vector', tiles: ['https://b.example/{z}/{x}/{y}.pbf'] }
      },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#ffffff' } },
        { id: 'a1', type: 'fill', source: 'a' },
        { id: 'a2', type: 'line', source: 'a' },
        { id: 'b1', type: 'line', source: 'b' },
        { id: 'a3', type: 'fill', source: 'a' }
      ]
    };
    try {
      await apply(target, style);
      expect(target.get('mapbox-style')).toBe(style);
      expect(target.get('mapbox-metadata')).toEqual(expect.objectContaining({
        styleUrl: expect.any(String)
      }));
      const children = target.getLayers().getArray().filter((layer): layer is VectorTileLayer =>
        layer instanceof VectorTileLayer);
      expect(children.map(layer => layer.get('mapbox-source'))).toEqual(['a', 'b', 'a']);
      expect(children.map(layer => layer.get('mapbox-layers'))).toEqual([['a1', 'a2'], ['b1'], ['a3']]);
      expect(children.every(layer => layer.get('mapbox-style') === undefined)).toBe(true);
      const runs = await Promise.all(children.map(layer =>
        createMapboxPrintLayers(layer, undefined, { style: target.get('mapbox-style') })));
      expect(runs.map(groups => groups.map(group => group.style.layers.map(item => item.id))))
        .toEqual([[['a1', 'a2']], [['b1']], [['a3']]]);
      expect(runs.map(groups => Object.keys(groups[0].style.sources))).toEqual([['a'], ['b'], ['a']]);
    } finally {
      target.dispose();
    }
  });

  it.each([false, true])('preserves an explicit MapLibre background once across runs (hidden: %s)', async hidden => {
    const background = { id: 'bg', type: 'background', layout: { visibility: hidden ? 'none' : 'visible' } };
    const layer = new Layer({ properties: {
      mapLibreOptions: { style: {
        version: 8,
        sources: { a: { type: 'vector' }, b: { type: 'vector' } },
        layers: [background, { id: 'a', type: 'fill', source: 'a' }, { id: 'b', type: 'fill', source: 'b' }]
      } },
      'mapbox-layers': ['a']
    } });
    const groups = await createMapboxPrintLayers(layer);
    expect(groups.map(group => group.style.layers.map(item => item.id))).toEqual([
      hidden ? ['a'] : ['bg', 'a'], ['b']
    ]);
  });

  it('includes a background only when it belongs to the explicit layer subset', async () => {
    const layer = makeLayer();
    layer.setProperties({
      'mapbox-source': 'a',
      'mapbox-layers': ['bg', 'a1'],
      'mapbox-style': {
        version: 8,
        sources: { a: { type: 'vector' } },
        layers: [
          { id: 'unrelated-bg', type: 'background' },
          { id: 'bg', type: 'background' },
          { id: 'a1', type: 'fill', source: 'a' },
          { id: 'a2', type: 'fill', source: 'a' }
        ]
      }
    });
    expect((await createMapboxPrintLayers(layer))[0].style.layers.map(item => item.id)).toEqual(['bg', 'a1']);
  });

  it('renders native MVT at the requested extent, resolution and DPI, with opacity only once', async () => {
    const layer = makeLayer();
    layer.setOpacity(0.4);
    const result = await rasterizeVectorTileLayer(layer, options());
    expect(result).toEqual(expect.objectContaining({
      type: 'image', imageFormat: 'image/png', extent: [-100, -50, 100, 50], opacity: 0.4,
      baseURL: expect.stringMatching(/^data:image\/png;base64,/)
    }));
    expect(inkmap.queuePrint).toHaveBeenCalledWith(expect.objectContaining({
      size: [200, 100, 'px'], center: [0, 0], dpi: 150, scale: 150 / 0.0254,
      layers: [expect.objectContaining({ type: 'VectorTile', opacity: 1, maxZoom: 16 })]
    }));
    expect(inkmap.cancelJob).toHaveBeenCalledWith(7);
  });

  it('expands fractional pixel extents instead of stretching the image', async () => {
    const result = await rasterizeVectorTileLayer(makeLayer(), { ...options(), extent: [0, 0, 10.1, 5.1] });
    expect(result.extent[2] - result.extent[0]).toBe(11);
    expect(result.extent[3] - result.extent[1]).toBe(6);
  });

  it.each(['default', 'equivalent', 'geographic'])('accepts a %s native vector tile grid', async kind => {
    const projection = getProjection(kind === 'geographic' ? 'EPSG:4326' : 'EPSG:3857')!;
    const standard = createXYZ({ extent: extentFromProjection(projection), tileSize: 512, maxZoom: 22 });
    const tileGrid = kind === 'equivalent' ? new TileGrid({
      extent: standard.getExtent(),
      origins: standard.getResolutions().map((_, z) => [...standard.getOrigin(z)]),
      resolutions: [...standard.getResolutions()],
      minZoom: 2,
      tileSizes: standard.getResolutions().map(() => [512, 512])
    }) : undefined;
    const layer = new VectorTileLayer({
      source: new VectorTileSource({ url: 'https://tiles/{z}/{x}/{y}', projection, tileGrid })
    });
    await expect(rasterizeVectorTileLayer(layer, { ...options(), projection }))
      .resolves.toHaveProperty('type', 'image');
    expect(inkmap.queuePrint).toHaveBeenCalledWith(expect.objectContaining({
      layers: [expect.objectContaining({ minZoom: kind === 'equivalent' ? 2 : 0, maxZoom: 22 })]
    }));
  });

  it.each(['origin', 'resolution', 'tile size', 'extent', 'zero maxZoom'])(
    'rejects an unsupported native grid (%s) before queuing', async kind => {
      const standard = createXYZ({ tileSize: 512, maxZoom: 3 });
      const resolutions = [...standard.getResolutions()];
      const origins = resolutions.map((_, z) => [...standard.getOrigin(z)]);
      const tileSizes = resolutions.map(() => [512, 512]);
      const extent = [...standard.getExtent()!];
      if (kind === 'origin') {
        origins[2][0] += 1;
      } else if (kind === 'resolution') {
        resolutions[2] *= 1.1;
      } else if (kind === 'tile size') {
        tileSizes[2] = [256, 512];
      } else if (kind === 'extent') {
        extent[2] -= 1;
      } else {
        resolutions.splice(1);
        origins.splice(1);
        tileSizes.splice(1);
      }
      const layer = new VectorTileLayer({ source: new VectorTileSource({
        url: 'https://tiles/{z}/{x}/{y}',
        tileGrid: new TileGrid({ extent, origins, resolutions, tileSizes })
      }) });
      await expect(rasterizeVectorTileLayer(layer, options())).rejects.toThrow();
      expect(inkmap.queuePrint).not.toHaveBeenCalled();
    }
  );

  it('rejects a standard XYZ grid using 256px tiles before queuing', async () => {
    const layer = new VectorTileLayer({ source: new VectorTileSource({
      url: 'https://tiles/{z}/{x}/{y}', tileGrid: createXYZ()
    }) });
    await expect(rasterizeVectorTileLayer(layer, options())).rejects.toThrow();
    expect(inkmap.queuePrint).not.toHaveBeenCalled();
  });

  it('rejects partial output and tears down the Inkmap job', async () => {
    inkmap.getJobStatus.mockReturnValue(of({ status: 'finished', errors: [{}], imageBlob: new Blob() }));
    await expect(rasterizeVectorTileLayer(makeLayer(), options())).rejects.toThrow();
    expect(inkmap.cancelJob).toHaveBeenCalledWith(7);
  });

  it('honors cancellation before starting a job', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(rasterizeVectorTileLayer(makeLayer(), { ...options(), signal: controller.signal })).rejects.toThrow();
    expect(inkmap.queuePrint).not.toHaveBeenCalled();
  });

  it('unsubscribes and cancels a running job on abort', async () => {
    const controller = new AbortController();
    const status = new Subject();
    inkmap.getJobStatus.mockImplementation(() => {
      queueMicrotask(() => controller.abort());
      return status;
    });
    await expect(rasterizeVectorTileLayer(makeLayer(), { ...options(), signal: controller.signal })).rejects.toThrow();
    expect(status.observed).toBe(false);
    expect(inkmap.cancelJob).toHaveBeenCalledWith(7);
  });

  it('cancels a job whose ID arrives after abort', async () => {
    const controller = new AbortController();
    let announceJob!: (id: number) => void;
    inkmap.queuePrint.mockImplementation(() => {
      queueMicrotask(() => controller.abort());
      return new Promise<number>(resolve => { announceJob = resolve; });
    });
    await expect(rasterizeVectorTileLayer(makeLayer(), { ...options(), signal: controller.signal })).rejects.toThrow();
    announceJob(42);
    await Promise.resolve();
    expect(inkmap.cancelJob).toHaveBeenCalledWith(42);
    expect(inkmap.getJobStatus).not.toHaveBeenCalled();
  });

  it('rejects oversized print images before starting an Inkmap job', async () => {
    await expect(rasterizeVectorTileLayer(makeLayer(), {
      ...options(), extent: [0, 0, 100000, 100000], dpi: 300
    })).rejects.toThrow();
    expect(inkmap.queuePrint).not.toHaveBeenCalled();
  });

  it('converts native OL styles through the lazy GeoStyler parser', async () => {
    const style = new Style({ stroke: new Stroke({ color: 'red' }) });
    const parsedStyle = { name: 'Roads', rules: [] };
    const readStyle = jest.fn().mockResolvedValue({ output: parsedStyle });
    jest.requireMock('geostyler-openlayers-parser').default.mockImplementation(() => ({ readStyle }));
    const layer = makeLayer();
    layer.setStyle(style);
    await rasterizeVectorTileLayer(layer, options());
    expect(readStyle).toHaveBeenCalledWith(style);
    expect(inkmap.queuePrint).toHaveBeenCalledWith(expect.objectContaining({
      layers: [expect.objectContaining({ style: parsedStyle })]
    }));
  });

  it('rejects unsupported native style conversions instead of printing incomplete output', async () => {
    const readStyle = jest.fn().mockResolvedValue({ output: {}, unsupportedProperties: {} });
    jest.requireMock('geostyler-openlayers-parser').default.mockImplementation(() => ({ readStyle }));
    const layer = makeLayer();
    layer.setStyle(new Style());
    await expect(rasterizeVectorTileLayer(layer, options())).rejects.toThrow();
    expect(inkmap.queuePrint).not.toHaveBeenCalled();
  });

  it('rejects a null native layer style instead of substituting the default style', async () => {
    const layer = makeLayer();
    layer.setStyle(null);
    await expect(rasterizeVectorTileLayer(layer, options())).rejects.toThrow();
    expect(inkmap.queuePrint).not.toHaveBeenCalled();
  });

  it('rejects native tiles in a different projection', async () => {
    await expect(rasterizeVectorTileLayer(makeLayer(), {
      ...options(), projection: getProjection('EPSG:4326')!
    })).rejects.toThrow();
    expect(inkmap.queuePrint).not.toHaveBeenCalled();
  });

  it('bounds a stalled job with the 60-second timeout and cleans up its subscription', async () => {
    const timeout = new AbortController();
    const timeoutMock = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
    const status = new Subject();
    inkmap.getJobStatus.mockImplementation(() => {
      queueMicrotask(() => timeout.abort());
      return status;
    });
    await expect(rasterizeVectorTileLayer(makeLayer(), options())).rejects.toThrow();
    expect(timeoutMock).toHaveBeenCalledWith(60000);
    expect(status.observed).toBe(false);
    expect(inkmap.cancelJob).toHaveBeenCalledWith(7);
  });

  it.each([false, true])('revokes temporary style URLs after rendering (failure: %s)', async failure => {
    const layer = new Layer({ properties: { mapLibreOptions: { style: {
      version: 8,
      sources: { a: { type: 'vector', tiles: ['https://tiles/{z}/{x}/{y}'] } },
      layers: [{ id: 'a', type: 'fill', source: 'a' }]
    } } } });
    if (failure) {
      inkmap.queuePrint.mockRejectedValue(new Error());
      await expect(rasterizeVectorTileLayer(layer, options())).rejects.toThrow();
    } else {
      await expect(rasterizeVectorTileLayer(layer, options())).resolves.toHaveProperty('type', 'image');
    }
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:print-style');
  });

  it.each(['canceled', 'finished'])('rejects %s jobs without a complete image and cancels them', async status => {
    inkmap.getJobStatus.mockReturnValue(of({ status, errors: [] }));
    await expect(rasterizeVectorTileLayer(makeLayer(), options())).rejects.toThrow();
    expect(inkmap.cancelJob).toHaveBeenCalledWith(7);
  });
});
