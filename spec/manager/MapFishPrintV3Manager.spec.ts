import {
  enableFetchMocks,
  disableFetchMocks,
  FetchMock
} from 'jest-fetch-mock';

import OlLayerGroup from 'ol/layer/Group';
import OlLayerImage from 'ol/layer/Image';
import OlLayerVector from 'ol/layer/Vector';
import OlMap from 'ol/Map';
import OlSourceImageWMS from 'ol/source/ImageWMS';
import OlSourceVector from 'ol/source/Vector';
import OlView from 'ol/View';

import printAppsMockResponse from '../../assets/v3/apps.json';
import printCapabilitiesMockResponse from '../../assets/v3/capabilities.json';
import { MapFishPrintV3Manager, V3CustomMapParams } from '../../src/manager/MapFishPrintV3Manager';

describe('MapFishPrintV3Manager', () => {

  const testMap = new OlMap({
    layers: [],
    view: new OlView({
      center: [0, 0],
      zoom: 2
    })
  });

  beforeAll(() => {
    enableFetchMocks();
  });

  afterAll(() => {
    disableFetchMocks();
  });

  it('is defined', () => {
    expect(MapFishPrintV3Manager).not.toBeUndefined();
  });

  it('loads the print capabilities from a remote source', async () => {
    (fetch as FetchMock).mockResponses(
      JSON.stringify(printAppsMockResponse),
      JSON.stringify(printCapabilitiesMockResponse)
    );

    const manager = new MapFishPrintV3Manager({
      map: testMap,
      url: 'https://mock:8080/print/pdf/'
    });

    await expect(manager.init()).resolves.not.toThrow();
  });

  it('loads the print capabilities from a local source', async () => {
    const manager = new MapFishPrintV3Manager({
      map: testMap,
      capabilities: printCapabilitiesMockResponse
    });

    await expect(manager.init()).resolves.not.toThrow();
  });

  it('renders the print extent', () => {
    const manager = new MapFishPrintV3Manager({
      map: testMap,
      capabilities: printCapabilitiesMockResponse
    });
    manager.init();

    expect(testMap.getLayers().getArray().length).toEqual(1);
    expect((testMap.getLayers().getArray()[0] as OlLayerVector<OlSourceVector>)
      .getSource()?.getFeatures().length).toEqual(1);
  });

  it('loads available print apps', async () => {
    (fetch as FetchMock).mockResponses(
      JSON.stringify(printAppsMockResponse)
    );
    const manager = new MapFishPrintV3Manager({
      map: testMap,
      url: 'https://mock:8080/print/pdf/'
    });

    // @ts-expect-error protected method
    const response = await manager.loadPrintApps();

    expect(response).toEqual(printAppsMockResponse);
  });

  it('loads capabilities for chosen app', async () => {
    (fetch as FetchMock).mockResponses(
      JSON.stringify(printCapabilitiesMockResponse)
    );
    const manager = new MapFishPrintV3Manager({
      map: testMap,
      url: 'https://mock:8080/print/pdf/'
    });

    const printApp = 'default';

    // @ts-expect-error protected method
    const response = await manager.loadAppCapabilities(printApp);

    expect(response.app).toBe(printCapabilitiesMockResponse.app);
  });

  describe('#getBasePath', () => {
    it('is defined', () => {
      const manager = new MapFishPrintV3Manager({
        map: testMap,
        url: 'https://mock:8080/print/pdf/'
      });
      // @ts-expect-error protected method
      expect(manager.getBasePath).not.toBeUndefined();
    });
  });

  describe('#setCustomMapParams', () => {
    const customPrintManager = new MapFishPrintV3Manager({
      map: testMap,
      url: 'https://mock:8080/print/pdf/'
    });

    it('is defined', () => {
      expect(customPrintManager.setCustomMapParams).not.toBeUndefined();
    });

    it('works as expected', () => {
      const parameters: V3CustomMapParams = {
        projection: 'EPSG:25832',
        longitudeFirst: true
      };
      customPrintManager.setCustomMapParams(parameters);
      expect(customPrintManager.getCustomMapParams()).toEqual(parameters);
    });
  });

  describe('#getCustomMapParams', () => {
    const customPrintManager = new MapFishPrintV3Manager({
      map: testMap,
      url: 'https://mock:8080/print/pdf/',
      customMapParams: {
        projection: 'EPSG:25832',
        longitudeFirst: true
      }
    });

    it('is defined', () => {
      expect(customPrintManager.getCustomMapParams).not.toBeUndefined();
    });

    it('works as expected', () => {
      expect(customPrintManager.getCustomMapParams()).toEqual({
        projection: 'EPSG:25832',
        longitudeFirst: true
      });
    });
  });

  describe('#appendCustomMapParams', () => {
    const customPrintManager = new MapFishPrintV3Manager({
      map: testMap,
      url: 'https://mock:8080/print/pdf/',
      customMapParams: {
        projection: 'EPSG:25832'
      }
    });

    it('is defined', () => {
      expect(customPrintManager.appendCustomMapParams).not.toBeUndefined();
    });

    it('works as expected', () => {
      customPrintManager.appendCustomMapParams({
        longitudeFirst: true
      });
      expect(customPrintManager.getCustomMapParams()).toEqual({
        projection: 'EPSG:25832',
        longitudeFirst: true
      });
    });
  });

  describe('#clearCustomMapParams', () => {
    const customPrintManager = new MapFishPrintV3Manager({
      map: testMap,
      url: 'https://mock:8080/print/pdf/',
      customMapParams: {
        projection: 'EPSG:25832'
      }
    });

    it('is defined', () => {
      expect(customPrintManager.clearCustomMapParams).not.toBeUndefined();
    });

    it('works as expected', () => {
      customPrintManager.clearCustomMapParams();
      expect(customPrintManager.getCustomMapParams()).toEqual({});
    });
  });

  describe('filterByPrintScale', () => {
    const createWmsLayer = (name: string, opts = {}) => new OlLayerImage({
      source: new OlSourceImageWMS({
        url: 'https://example.com/wms',
        params: { LAYERS: name }
      }),
      ...opts
    });

    const createManager = (filterByPrintScale?: boolean) => {
      const map = new OlMap({
        layers: [
          createWmsLayer('always'),
          // only visible when zoomed in (resolution < 10 m/px)
          createWmsLayer('detail', { maxResolution: 10 }),
          // only visible when zoomed out (zoom <= 10)
          createWmsLayer('overview', { maxZoom: 10 }),
          new OlLayerGroup({
            maxResolution: 10,
            layers: [createWmsLayer('grouped')]
          })
        ],
        view: new OlView({
          center: [0, 0],
          zoom: 2
        })
      });
      const manager = new MapFishPrintV3Manager({
        map,
        capabilities: printCapabilitiesMockResponse,
        filterByPrintScale
      });
      manager.init();
      return manager;
    };

    const getPrintedLayerNames = (manager: MapFishPrintV3Manager) => {
      // @ts-expect-error protected method
      const payload = manager.getPrintPayload();
      return {
        layers: payload.attributes.map.layers.map((l: any) => l.layers[0]).sort(),
        legends: payload.attributes.legend.classes.map((l: any) => l.name).sort()
      };
    };

    it('prints layers regardless of their resolution range by default', () => {
      const manager = createManager();
      manager.setScale(5000);

      expect(getPrintedLayerNames(manager).layers).toEqual(['always', 'detail', 'grouped', 'overview']);
    });

    it('skips layers and legends not visible at a small print scale', () => {
      const manager = createManager(true);
      // ~ 560 m/px, zoom ~ 8
      manager.setScale(2000000);

      expect(getPrintedLayerNames(manager)).toEqual({
        layers: ['always', 'overview'],
        legends: ['always', 'overview']
      });
    });

    it('skips layers and legends not visible at a large print scale', () => {
      const manager = createManager(true);
      // ~ 1.4 m/px, zoom ~ 17
      manager.setScale(5000);

      expect(getPrintedLayerNames(manager)).toEqual({
        layers: ['always', 'detail', 'grouped'],
        legends: ['always', 'detail', 'grouped']
      });
    });
  });

});
