import { disableFetchMocks, enableFetchMocks, FetchMock } from 'jest-fetch-mock';
import { getForViewAndSize } from 'ol/extent';
import Feature from 'ol/Feature';
import { fromExtent } from 'ol/geom/Polygon';
import LayerGroup from 'ol/layer/Group';
import Layer from 'ol/layer/Layer';
import TileLayer from 'ol/layer/Tile';
import VectorTileLayer from 'ol/layer/VectorTile';
import OlMap from 'ol/Map';
import OSM from 'ol/source/OSM';
import Source from 'ol/source/Source';
import VectorTileSource from 'ol/source/VectorTile';
import { createXYZ } from 'ol/tilegrid';
import View from 'ol/View';
import { apply } from 'ol-mapbox-style';

import MapFishPrintV3Manager, { MapFishPrintV3ManagerOpts } from '../../src/manager/MapFishPrintV3Manager';
import MapFishPrintV3OSMSerializer from '../../src/serializer/MapFishPrintV3OSMSerializer';
import type { MapFishImageLayer, rasterizeVectorTileLayer } from '../../src/util/InkmapUtil';
import Logger from '../../src/util/Logger';

// Real apply(), with only unused ESM-only decoding/font dependencies stubbed for CommonJS Jest.
jest.mock('pbf', () => jest.fn());
jest.mock('mapbox-to-css-font', () => jest.fn());
jest.mock('ol-mapbox-style', () => jest.requireActual(
  require.resolve('ol-mapbox-style').replace('/dist/olms.js', '/src/apply.js')
));

const mockUtilityLoaded = jest.fn();
const mockRasterize = jest.fn() as jest.MockedFunction<typeof rasterizeVectorTileLayer>;
jest.mock('../../src/util/InkmapUtil', () => {
  mockUtilityLoaded();
  return { rasterizeVectorTileLayer: mockRasterize };
});

jest.mock('../../src/renderer/inkmap.js', () => ({ queuePrint: jest.fn() }), { virtual: true });

jest.mock('@camptocamp/inkmap', () => {
  throw new Error('The live Inkmap printer must not be loaded on the classic path');
});

class TestManager extends MapFishPrintV3Manager {
  setup() {
    this._dpi = 144;
    this._scale = 10000;
    this._printMapSize = { width: 200, height: 100 };
    this._extentFeature = new Feature(fromExtent([-100, -50, 100, 50]));
    this._layout = { name: 'Existing PDF layout', attributes: [] };
    this._initiated = true;
    this._printApp = 'default';
    this._outputFormat = 'pdf';
  }

  payload() {
    return this.getPrintPayload();
  }

  public download(url: string) {
    return super.download(url);
  }
}

const image = (): MapFishImageLayer => ({
  type: 'image', baseURL: 'data:image/png;base64,test', extent: [-100, -50, 100, 50],
  imageFormat: 'image/png', opacity: 1, name: 'Tiles'
});
const tiles = (name = 'Tiles') => new VectorTileLayer({
  source: new VectorTileSource({ url: 'https://tiles/{z}/{x}/{y}' }), properties: { name }
});
const rasterize = mockRasterize;

describe('MapFishPrintV3Manager Inkmap preparation', () => {
  let map: OlMap;
  let manager: TestManager;

  const setup = (layers: (Layer | LayerGroup)[], opts: Partial<MapFishPrintV3ManagerOpts> = {}) => {
    map = new OlMap({ layers, view: new View({ center: [0, 0], zoom: 10 }) });
    manager = new TestManager({ map, url: 'https://print.example', rasterizeVectorTiles: true, ...opts });
    manager.setup();
    return manager;
  };
  const posted = () => JSON.parse((fetch as FetchMock).mock.calls[0][1]!.body as string);

  beforeAll(() => enableFetchMocks());
  afterAll(() => disableFetchMocks());
  beforeEach(() => {
    (fetch as FetchMock).resetMocks();
    (fetch as FetchMock).mockResponses(
      JSON.stringify({ ref: 'test-job', statusURL: '/status/test-job.json' }),
      JSON.stringify({ status: 'finished', downloadURL: '/report/test-job.pdf' })
    );
    rasterize.mockReset().mockResolvedValue(image());
  });
  afterEach(() => {
    map?.dispose();
    jest.restoreAllMocks();
  });

  it('does not import the raster utility for an enabled print without candidates', async () => {
    setup([new TileLayer({ source: new OSM() })]);
    await manager.print(false);
    expect(mockUtilityLoaded).not.toHaveBeenCalled();
    expect(posted().attributes.map.layers).toEqual([expect.objectContaining({ type: 'osm' })]);
  });

  it('posts the completed PNG through the real HTTP and status polling path', async () => {
    const layer = new Layer({ source: new Source({}), properties: {
      name: 'Tiles', mapLibreOptions: { style: 'https://maps.example/style.json' }
    } });
    setup([layer]);
    await expect(manager.print(false)).resolves.toContain('test-job.pdf');
    expect(fetch).toHaveBeenNthCalledWith(1, 'https://print.example/default/report.pdf', expect.objectContaining({
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin'
    }));
    expect(posted().attributes.map.layers).toEqual([image()]);
    expect(posted().attributes.map.projection).toBe('EPSG:3857');
    expect(fetch).toHaveBeenNthCalledWith(2, expect.stringContaining('/status/test-job.json'), expect.any(Object));
    expect(manager.getPrintJobReference()).toBeNull();
    expect(manager.payload().attributes.map.layers).toEqual([]);
  });

  it('preserves download return semantics, headers and credentials', async () => {
    setup([tiles()], { headers: { Authorization: 'test' }, credentialsMode: 'include' });
    const download = jest.spyOn(manager, 'download').mockImplementation(() => undefined);
    await expect(manager.print(true)).resolves.toBeUndefined();
    expect(download).toHaveBeenCalledWith(expect.stringContaining('test-job.pdf'));
    expect(fetch).toHaveBeenNthCalledWith(1, expect.any(String), expect.objectContaining({
      headers: { 'Content-Type': 'application/json', Authorization: 'test' }, credentials: 'include'
    }));
  });

  it('keeps mixed layer order and the original synchronous serializers without touching the map', async () => {
    const base = new TileLayer({ source: new OSM(), properties: { name: 'base' } });
    const layer = tiles();
    const overlay = new TileLayer({ source: new OSM(), properties: { name: 'overlay' } });
    setup([base, layer, overlay], { serializers: [new MapFishPrintV3OSMSerializer()] });
    expect(manager.payload()).not.toBeInstanceOf(Promise);
    await manager.print(false);
    expect(posted().layout).toBe('Existing PDF layout');
    expect(posted().attributes.map.layers.map((item: { type: string }) => item.type)).toEqual(['osm', 'image', 'osm']);
    expect(posted().attributes.map.layers.map((item: { name: string }) => item.name))
      .toEqual(['overlay', 'Tiles', 'base']);
    expect(map.getLayers().getArray()).toEqual([base, layer, overlay]);
    expect(manager.payload().attributes.map.layers).toHaveLength(2);
  });

  it('warns and omits failed tiles while excluding hidden and blacklisted layers', async () => {
    const broken = tiles('Broken tiles');
    const hidden = tiles();
    hidden.setVisible(false);
    const excluded = tiles();
    const warnings = jest.fn();
    setup([broken, hidden, excluded], { layerFilter: layer => layer !== excluded, onRasterWarnings: warnings });
    rasterize.mockRejectedValue(new Error());
    const warning = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    await expect(manager.print(false)).resolves.toContain('test-job.pdf');
    expect(rasterize).toHaveBeenCalledTimes(1);
    expect(warnings.mock.calls).toEqual([[[]], [['Broken tiles']]]);
    expect(warning).toHaveBeenCalled();
    expect(posted().attributes.map.layers).toEqual([]);
  });

  it.each(['null style', 'custom grid'])('warns and omits native tiles with %s before queuing', async kind => {
    const layer = tiles();
    if (kind === 'null style') {
      layer.setStyle(null);
    } else {
      layer.setSource(new VectorTileSource({
        url: 'https://tiles/{z}/{x}/{y}', tileGrid: createXYZ({ extent: [-100, -100, 100, 100], tileSize: 512 })
      }));
    }
    const warnings = jest.fn();
    setup([layer], { onRasterWarnings: warnings });
    rasterize.mockImplementation(jest.requireActual('../../src/util/InkmapUtil').rasterizeVectorTileLayer);
    const warning = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    await expect(manager.print(false)).resolves.toContain('test-job.pdf');
    expect(warning).toHaveBeenCalled();
    expect(warnings).toHaveBeenLastCalledWith(['Tiles']);
    expect(posted().attributes.map.layers).toEqual([]);
    expect(jest.requireMock('../../src/renderer/inkmap.js').queuePrint).not.toHaveBeenCalled();
  });

  it('snapshots parent visibility, effective opacity, layer order, scale and layout before rendering', async () => {
    const hidden = tiles('hidden');
    const layer = tiles();
    layer.setOpacity(0.5);
    const group = new LayerGroup({ layers: [layer], opacity: 0.5 });
    const overlay = new TileLayer({ source: new OSM(), properties: { name: 'overlay' } });
    setup([new LayerGroup({ layers: [hidden], visible: false }), group, overlay]);
    rasterize.mockImplementation(async () => {
      layer.setVisible(false);
      layer.setOpacity(0.1);
      group.setOpacity(0.1);
      map.getLayerGroup().getLayerStatesArray();
      map.removeLayer(overlay);
      manager.setScale(50000);
      manager.setPrintMapSize({ width: 999, height: 999 });
      return image();
    });
    await manager.print(false);
    expect(rasterize).toHaveBeenCalledTimes(1);
    expect(posted().attributes.map.layers).toEqual([
      expect.objectContaining({ type: 'osm', name: 'overlay' }),
      expect.objectContaining({ type: 'image', opacity: 0.25 })
    ]);
    expect(posted().attributes.map.scale).toBe(10000);
  });

  it('renders sequentially and rejects overlapping raster preparations', async () => {
    const first = tiles('first');
    const second = tiles('second');
    setup([first, second]);
    let finish!: (value: MapFishImageLayer) => void;
    let rendering!: () => void;
    const started = new Promise<void>(resolve => { rendering = resolve; });
    rasterize.mockImplementationOnce(() => new Promise(resolve => {
      finish = resolve;
      rendering();
    }));
    const printing = manager.print(false);
    await started;
    expect(rasterize).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
    await expect(manager.print(false)).rejects.toThrow();
    finish(image());
    await printing;
    expect(rasterize).toHaveBeenNthCalledWith(2, second, expect.any(Object));
    expect(posted().attributes.map.layers.map((item: { name: string }) => item.name)).toEqual(['second', 'first']);
    (fetch as FetchMock).mockResponses(
      JSON.stringify({ ref: 'next', statusURL: '/status/next' }),
      JSON.stringify({ status: 'finished', downloadURL: '/next.pdf' })
    );
    await expect(manager.print(false)).resolves.toContain('next.pdf');
  });

  it('keeps the overlap guard while polling and preserves server cancellation', async () => {
    setup([tiles()]);
    let finish!: () => void;
    let polling!: () => void;
    const finished = new Promise<void>(resolve => { finish = resolve; });
    const started = new Promise<void>(resolve => { polling = resolve; });
    (fetch as FetchMock).resetMocks();
    (fetch as FetchMock)
      .mockResponseOnce(JSON.stringify({ ref: 'test-job', statusURL: '/status/test-job' }))
      .mockResponseOnce(async () => {
        polling();
        await finished;
        return JSON.stringify({ status: 'cancelled' });
      })
      .mockResponseOnce('');
    const printing = manager.print(false);
    await started;
    expect(manager.getPrintJobReference()).toBe('test-job');
    await expect(manager.print(false)).rejects.toThrow();
    await manager.cancelPrint('test-job');
    expect(fetch).toHaveBeenLastCalledWith('https://print.example/cancel/test-job',
      expect.objectContaining({ method: 'DELETE' }));
    finish();
    await expect(printing).rejects.toThrow();
    expect(manager.getPrintJobReference()).toBeNull();
    expect(manager.payload().attributes.map.layers).toEqual([]);
  });

  it('aborts raster preparation on shutdown, skips POST, and clears state for retry', async () => {
    setup([tiles()]);
    let rendering!: () => void;
    const started = new Promise<void>(resolve => { rendering = resolve; });
    rasterize.mockImplementationOnce((_layer, { signal }) => new Promise((_resolve, reject) => {
      signal!.addEventListener('abort', () => reject(signal!.reason), { once: true });
      rendering();
    }));
    const printing = manager.print(false);
    await started;
    manager.shutdownManager();
    await expect(printing).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
    expect(manager.payload().attributes.map.layers).toEqual([]);
    await expect(manager.print(false)).resolves.toContain('test-job.pdf');
  });

  it('cleans up after POST failure and retains existing poll/cancel semantics', async () => {
    setup([tiles()]);
    (fetch as FetchMock).resetMocks();
    (fetch as FetchMock).mockRejectOnce(new Error());
    await expect(manager.print(false)).rejects.toThrow();
    expect(manager.payload().attributes.map.layers).toEqual([]);
    (fetch as FetchMock).mockResponses(
      JSON.stringify({ ref: 'test-job', statusURL: '/status/test-job' }),
      JSON.stringify({ status: 'cancelled' }),
      ''
    );
    await expect(manager.print(false)).rejects.toThrow();
    expect(manager.getPrintJobReference()).toBeNull();
    await manager.cancelPrint('test-job');
    expect(fetch).toHaveBeenLastCalledWith('https://print.example/cancel/test-job',
      expect.objectContaining({ method: 'DELETE' }));
  });

  it('uses print DPI and projection units and covers the rotated page once', async () => {
    setup([tiles()]);
    manager.setCustomMapParams({ rotation: 30 });
    await manager.print(false);
    const resolution = 10000 * 0.0254 / 144;
    expect(rasterize).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      dpi: 144, resolution,
      extent: getForViewAndSize([0, 0], resolution, Math.PI / 6, [400, 200])
    }));
    expect(posted().attributes.map.rotation).toBe(30);
  });

  it('converts scale to resolution in non-metre print projection units', async () => {
    setup([tiles()]);
    map.setView(new View({ projection: 'EPSG:4326', center: [0, 0], zoom: 10 }));
    await manager.print(false);
    const projection = map.getView().getProjection();
    expect(rasterize).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      projection, resolution: 10000 * 0.0254 / (144 * projection.getMetersPerUnit()!)
    }));
    expect(posted().attributes.map.projection).toBe('EPSG:4326');
  });

  it('uses the effective payload DPI for resolution and pixel dimensions', async () => {
    setup([tiles()], { customMapParams: { dpi: 288 } });
    await manager.print(false);
    const resolution = 10000 * 0.0254 / 288;
    expect(manager.getDpi()).toBe(144);
    expect(posted().attributes.map.dpi).toBe(288);
    expect(rasterize).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      dpi: 288, resolution,
      extent: getForViewAndSize([0, 0], resolution, 0, [800, 400])
    }));
  });

  it('warns and omits raster candidates on projection mismatch while still posting classic layers', async () => {
    const warnings = jest.fn();
    setup([tiles('first'), new TileLayer({ source: new OSM() }), tiles('second')], {
      customMapParams: { projection: 'EPSG:4326' }, onRasterWarnings: warnings
    });
    const warning = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    await expect(manager.print(false)).resolves.toContain('test-job.pdf');
    expect(rasterize).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalled();
    expect(warnings.mock.calls).toEqual([[[]], [['first', 'second']]]);
    expect(posted().attributes.map.layers).toEqual([expect.objectContaining({ type: 'osm' })]);
    (fetch as FetchMock).mockResponses(
      JSON.stringify({ ref: 'next', statusURL: '/status/next' }),
      JSON.stringify({ status: 'finished', downloadURL: '/next.pdf' })
    );
    manager.setCustomMapParams({ projection: 'EPSG:3857' });
    await expect(manager.print(false)).resolves.toContain('next.pdf');
    expect(rasterize).toHaveBeenCalledTimes(2);
  });

  it.each([0, -1, NaN, Infinity])('rejects invalid effective payload DPI (%s) before rasterization', async dpi => {
    setup([tiles()], { customMapParams: { dpi } });
    await expect(manager.print(false)).rejects.toThrow();
    expect(rasterize).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rejects invalid dimensions before rasterization and releases the overlap guard', async () => {
    setup([tiles()]);
    manager.setPrintMapSize({ width: 0, height: 100 });
    await expect(manager.print(false)).rejects.toThrow();
    expect(rasterize).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    manager.setPrintMapSize({ width: 200, height: 100 });
    await manager.print(false);
  });

  it('allows replacing the public warnings callback', async () => {
    const original = jest.fn();
    setup([tiles()], { onRasterWarnings: original });
    manager.onRasterWarnings = jest.fn();
    await manager.print(false);
    expect(original).not.toHaveBeenCalled();
    expect(manager.onRasterWarnings).toHaveBeenCalledWith([]);
  });

  it('does not prepare or POST before initialization', async () => {
    setup([tiles()]);
    jest.spyOn(manager, 'isInitiated').mockReturnValue(false);
    const warning = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    await expect(manager.print(false)).resolves.toBeUndefined();
    expect(rasterize).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalled();
  });

  it('uses the normal serializers without loading Inkmap when enabled but no tile candidates exist', async () => {
    setup([new TileLayer({ source: new OSM() })]);
    await manager.print(false);
    expect(rasterize).not.toHaveBeenCalled();
    expect(posted().attributes.map.layers).toEqual([expect.objectContaining({ type: 'osm' })]);
  });

  it('leaves default/disabled printing and custom serializers synchronous and untouched', async () => {
    const layer = tiles();
    const serialize = jest.fn().mockReturnValue({ type: 'custom' });
    const warnings = jest.fn();
    setup([layer], {
      rasterizeVectorTiles: undefined, onRasterWarnings: warnings,
      serializers: [{ validateSource: () => true, serialize }]
    });
    await manager.print(false);
    expect(rasterize).not.toHaveBeenCalled();
    expect(warnings).not.toHaveBeenCalled();
    expect(serialize).toHaveBeenCalled();
    expect(posted().attributes.map.layers).toEqual([{ type: 'custom' }]);
  });

  it.each(['native', 'MapLibre'])('prioritizes a constructor serializer validating the %s source', async kind => {
    const layer = kind === 'native' ? tiles() : new Layer({
      source: new Source({}), properties: { mapLibreOptions: { style: 'https://maps.example/style.json' } }
    });
    const source = layer.getSource();
    const validateSource = jest.fn(candidate => candidate === source);
    const serialize = jest.fn().mockReturnValue({ type: 'custom' });
    layer.set('customPrintSerializerOpts', { test: true });
    setup([layer], { serializers: [{ validateSource, serialize }] });
    await manager.print(false);
    expect(validateSource).toHaveBeenCalledWith(source);
    expect(serialize).toHaveBeenCalledWith(layer, { test: true }, map.getView().getResolution());
    expect(rasterize).not.toHaveBeenCalled();
    expect(posted().attributes.map.layers).toEqual([{ type: 'custom' }]);
  });

  it('does not mistake an empty caller serializer list for support supplied by defaults', async () => {
    setup([tiles()], { serializers: [] });
    await manager.print(false);
    expect(rasterize).toHaveBeenCalledTimes(1);
    expect(posted().attributes.map.layers).toEqual([image()]);
  });

  it.each(['map', 'outer group', 'nearest group'])('inherits marked native style from the %s', async owner => {
    const layer = tiles();
    layer.set('mapbox-source', 'roads');
    layer.set('mapbox-layers', ['roads-line']);
    const nearest = new LayerGroup({ layers: [layer] });
    const outer = new LayerGroup({ layers: [nearest] });
    setup([outer]);
    const mapStyle = { version: 8, sources: {}, layers: [] };
    const outerStyle = { ...mapStyle, name: 'outer' };
    const nearestStyle = { ...mapStyle, name: 'nearest' };
    map.set('mapbox-style', mapStyle);
    if (owner !== 'map') {
      outer.set('mapbox-style', outerStyle);
      outer.set('printStyleUrl', 'https://maps.example/outer/style.json');
    }
    if (owner === 'nearest group') {
      nearest.set('mapbox-style', nearestStyle);
    }
    await manager.print(false);
    expect(rasterize).toHaveBeenCalledWith(layer, expect.objectContaining({
      inheritedStyle: {
        style: owner === 'map' ? mapStyle : owner === 'outer group' ? outerStyle : nearestStyle,
        styleUrl: owner === 'outer group' ? 'https://maps.example/outer/style.json' : undefined
      }
    }));
  });

  it('inherits for a mapbox-layers marker alone but not an unrelated native layer or sibling', async () => {
    const marked = tiles('marked');
    marked.set('mapbox-layers', ['roads']);
    const native = tiles('native');
    const sibling = new LayerGroup({ layers: [], properties: { 'mapbox-style': { name: 'wrong' } } });
    setup([sibling, new LayerGroup({ layers: [marked, native] })]);
    const style = { version: 8, sources: {}, layers: [] };
    map.set('mapbox-style', style);
    await manager.print(false);
    expect(rasterize).toHaveBeenCalledWith(marked, expect.objectContaining({ inheritedStyle: { style } }));
    expect(rasterize).toHaveBeenCalledWith(native, expect.objectContaining({ inheritedStyle: undefined }));
  });

  it.each(['group', 'map'])('finds ancestor metadata on real apply() children of a %s', async kind => {
    const group = new LayerGroup();
    setup(kind === 'group' ? [group] : []);
    const target = kind === 'group' ? group : map;
    const style = {
      version: 8,
      sources: { roads: { type: 'vector', tiles: ['https://tiles.example/{z}/{x}/{y}.pbf'] } },
      layers: [{ id: 'roads-line', type: 'line', source: 'roads' }]
    };
    await apply(target, style);
    const layer = target.getLayers().getArray()[0];
    expect(layer).toBeInstanceOf(VectorTileLayer);
    expect(layer.get('mapbox-style')).toBeUndefined();
    expect(layer.get('mapbox-source')).toBe('roads');
    await manager.print(false);
    expect(rasterize).toHaveBeenCalledWith(layer, expect.objectContaining({
      inheritedStyle: { style, styleUrl: target.get('mapbox-metadata').styleUrl }
    }));
    expect(posted().attributes.map.layers).toEqual([expect.objectContaining({ type: 'image' })]);
  });
});
