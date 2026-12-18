import {
  enableFetchMocks,
  disableFetchMocks,
  FetchMock
} from 'jest-fetch-mock';

import OlLayerImage from 'ol/layer/Image';
import OlLayerVector from 'ol/layer/Vector';
import OlMap from 'ol/Map';
import OlSourceImageWMS from 'ol/source/ImageWMS';
import OlSourceVector from 'ol/source/Vector';
import OlView from 'ol/View';

import printAppsMockResponse from '../../assets/v3/apps.json';
import printCapabilitiesMockResponse from '../../assets/v3/capabilities.json';
import { MapFishPrintV3Manager, V3CustomMapParams } from '../../src/manager/MapFishPrintV3Manager';
import Logger from '../../src/util/Logger';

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

  describe('printing', () => {
    const url = 'https://mock:8080/';
    let map: OlMap;
    let manager: MapFishPrintV3Manager;
    let fetchMock: FetchMock;

    const reportResponse = {
      ref: 'abc',
      statusURL: '/print/status/abc.json',
      downloadURL: '/print/report/abc'
    };

    const createManager = async (opts: Partial<ConstructorParameters<typeof MapFishPrintV3Manager>[0]> = {}) => {
      fetchMock.mockResponses(
        JSON.stringify(printAppsMockResponse),
        JSON.stringify(printCapabilitiesMockResponse)
      );
      const m = new MapFishPrintV3Manager({
        map,
        url,
        headers: { Authorization: 'Bearer token' },
        ...opts
      });
      await m.init();
      // poll without delay
      // @ts-expect-error protected method
      jest.spyOn(m, 'wait').mockResolvedValue(undefined);
      fetchMock.resetMocks();
      return m;
    };

    const getRequestBody = (callIdx: number) => JSON.parse(fetchMock.mock.calls[callIdx][1]!.body as string);

    beforeEach(async () => {
      fetchMock = fetch as FetchMock;
      fetchMock.resetMocks();
      jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
      map = new OlMap({
        view: new OlView({
          center: [0, 0],
          resolution: 100
        })
      });
      manager = await createManager();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('initializes with the first print app and its capabilities', () => {
      expect(manager.isInitiated()).toBe(true);
      expect(manager.getPrintApps()).toEqual(['default', 'simple']);
      expect(manager.getPrintApp()).toBe('default');
      expect(manager.getLayout()?.name).toBe(printCapabilitiesMockResponse.layouts[0].name);
      expect(manager.getOutputFormat()).toBe(printCapabilitiesMockResponse.formats[0]);
      expect(manager.getDpi()).toBe(manager.getDpis()[0]);
    });

    it('creates a report, polls its status and returns the download url', async () => {
      fetchMock.mockResponses(
        JSON.stringify(reportResponse),
        JSON.stringify({ status: 'waiting' }),
        JSON.stringify({ status: 'running' }),
        JSON.stringify({ status: 'finished', downloadURL: '/print/report/abc' })
      );
      const references: (string | null)[] = [];
      // @ts-expect-error protected method
      jest.spyOn(manager, 'wait').mockImplementation(async () => {
        references.push(manager.getPrintJobReference());
      });

      const downloadUrl = await manager.print(false);

      expect(downloadUrl).toBe('https://mock:8080/print/report/abc');
      expect(fetchMock).toHaveBeenCalledTimes(4);

      const [reportUrl, reportInit] = fetchMock.mock.calls[0];
      expect(reportUrl).toBe(`https://mock:8080/default/report.${manager.getOutputFormat()}`);
      expect(reportInit).toMatchObject({
        method: 'POST',
        credentials: 'same-origin',
        headers: expect.objectContaining({ Authorization: 'Bearer token' })
      });
      fetchMock.mock.calls.slice(1).forEach(([statusUrl, init]) => {
        expect(statusUrl).toBe('https://mock:8080/print/status/abc.json');
        expect(init).toMatchObject({
          method: 'GET',
          headers: expect.objectContaining({ Authorization: 'Bearer token' })
        });
      });
      expect(references).toEqual(['abc', 'abc']);
      expect(manager.getPrintJobReference()).toBeNull();
    });

    it('sends the current print settings in the report payload', async () => {
      fetchMock.mockResponses(
        JSON.stringify(reportResponse),
        JSON.stringify({ status: 'finished', downloadURL: '/print/report/abc' })
      );
      const layer = new OlLayerImage({
        source: new OlSourceImageWMS({
          url: 'https://mock/wms',
          params: { LAYERS: 'roads' }
        })
      });
      layer.set('name', 'Roads');
      layer.set('legendUrl', 'https://mock/legend.png');
      map.addLayer(layer);
      manager.setCustomParam('title', 'My print');

      await manager.print(false);

      const payload = getRequestBody(0);
      expect(payload.layout).toBe(manager.getLayout()?.name);
      expect(payload.attributes.title).toBe('My print');
      expect(payload.attributes.map).toMatchObject({
        dpi: manager.getDpi(),
        projection: 'EPSG:3857',
        rotation: 0,
        scale: manager.getScale()
      });
      expect(payload.attributes.map.center[0]).toBeCloseTo(0);
      expect(payload.attributes.map.center[1]).toBeCloseTo(0);
      expect(payload.attributes.map.layers).toHaveLength(1);
      expect(payload.attributes.map.layers[0].type).toBe('wms');
      expect(payload.attributes.legend.classes).toEqual([{
        name: 'Roads',
        icons: ['https://mock/legend.png']
      }]);
    });

    it('applies the custom map params to the map payload', async () => {
      fetchMock.mockResponses(
        JSON.stringify(reportResponse),
        JSON.stringify({ status: 'finished', downloadURL: '/print/report/abc' })
      );
      manager.setCustomMapParams({ projection: 'EPSG:25832', longitudeFirst: true });
      manager.appendCustomMapParams({ dpi: 300 });

      await manager.print(false);

      expect(getRequestBody(0).attributes.map).toMatchObject({
        projection: 'EPSG:25832',
        longitudeFirst: true,
        dpi: 300
      });
    });

    it('downloads the report if forceDownload is set', async () => {
      fetchMock.mockResponses(
        JSON.stringify(reportResponse),
        JSON.stringify({ status: 'finished', downloadURL: '/print/report/abc' })
      );
      // @ts-expect-error protected method
      const download = jest.spyOn(manager, 'download').mockImplementation(() => undefined);

      const result = await manager.print(true);

      expect(result).toBeUndefined();
      expect(download).toHaveBeenCalledWith('https://mock:8080/print/report/abc');
    });

    it('rejects if the print job failed', async () => {
      fetchMock.mockResponses(
        JSON.stringify(reportResponse),
        JSON.stringify({ status: 'error', error: 'Out of memory' })
      );

      await expect(manager.print(false)).rejects.toThrow('Out of memory');
      expect(manager.getPrintJobReference()).toBeNull();
    });

    it('rejects if the print job was cancelled', async () => {
      fetchMock.mockResponses(
        JSON.stringify(reportResponse),
        JSON.stringify({ status: 'cancelled' })
      );

      await expect(manager.print(false)).rejects.toThrow('The job was cancelled.');
      expect(manager.getPrintJobReference()).toBeNull();
    });

    it('rejects if the report request fails', async () => {
      fetchMock.mockResponseOnce('', { status: 500, statusText: 'Internal Server Error' });

      await expect(manager.print(false)).rejects.toThrow('500');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('does not print if the manager is not initiated', async () => {
      const uninitiated = new MapFishPrintV3Manager({ map, url });

      await expect(uninitiated.print(false)).resolves.toBeUndefined();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(Logger.warn).toHaveBeenCalled();
    });

    describe('#cancelPrint', () => {
      it('cancels the print job with the given id', async () => {
        fetchMock.mockResponseOnce('');

        await manager.cancelPrint('abc');

        expect(fetchMock).toHaveBeenCalledWith('https://mock:8080/cancel/abc', expect.objectContaining({
          method: 'DELETE',
          credentials: 'same-origin',
          headers: expect.objectContaining({ Authorization: 'Bearer token' })
        }));
      });

      it('does nothing without id', async () => {
        await manager.cancelPrint('');

        expect(fetchMock).not.toHaveBeenCalled();
      });

      it('rejects if the request fails', async () => {
        fetchMock.mockResponseOnce('', { status: 404 });

        await expect(manager.cancelPrint('abc')).rejects.toThrow('404');
      });
    });

    describe('#setPrintApp', () => {
      it('loads the capabilities of the given print app', async () => {
        fetchMock.mockResponseOnce(JSON.stringify(printCapabilitiesMockResponse));
        const listener = jest.fn();
        manager.on('change:app', listener);

        await manager.setPrintApp('simple');

        expect(manager.getPrintApp()).toBe('simple');
        expect(listener).toHaveBeenCalledWith('simple');
        expect(fetchMock.mock.calls[0][0]).toBe('https://mock:8080/simple/capabilities.json');
        expect(manager.isInitiated()).toBe(true);
      });

      it('ignores unknown print apps', async () => {
        await manager.setPrintApp('unknown');

        expect(manager.getPrintApp()).toBe('default');
        expect(fetchMock).not.toHaveBeenCalled();
        expect(Logger.warn).toHaveBeenCalled();
      });
    });

    describe('#setLayout', () => {
      it('ignores unknown layouts', () => {
        const layout = manager.getLayout();
        const listener = jest.fn();
        manager.on('change:layout', listener);

        manager.setLayout('unknown');

        expect(manager.getLayout()).toBe(layout);
        expect(listener).not.toHaveBeenCalled();
        expect(Logger.warn).toHaveBeenCalled();
      });

      it('sets a layout and fires change:layout', () => {
        const name = printCapabilitiesMockResponse.layouts[0].name;
        const listener = jest.fn();
        manager.on('change:layout', listener);

        manager.setLayout(name);

        expect(manager.getLayout()?.name).toBe(name);
        expect(listener).toHaveBeenCalledWith(manager.getLayout());
        expect(manager.getPrintMapSize()).toEqual({
          width: expect.any(Number),
          height: expect.any(Number)
        });
      });
    });

    it('uses custom print scales', async () => {
      manager = await createManager({ customPrintScales: [1000, 2000] });

      expect(manager.getScales()).toEqual([1000, 2000]);
    });
  });

});
