import { Extent as OlExtent, getCenter, getSize } from 'ol/extent';
import OlMap from 'ol/Map';
import OlProjection from 'ol/proj/Projection';
import OlView from 'ol/View';

import printCapabilitiesMockResponse from '../../assets/v3/capabilities.json';
import { BaseMapFishPrintManager } from '../../src/manager/BaseMapFishPrintManager';
import { MapFishPrintV3Manager } from '../../src/manager/MapFishPrintV3Manager';

describe('BaseMapFishPrintManager', () => {

  it('is defined', () => {
    expect(BaseMapFishPrintManager).not.toBeUndefined();
  });

  describe('#getPrintExtentSize', () => {
    const createManager = (projection: OlProjection | string) => new BaseMapFishPrintManager({
      map: new OlMap({
        view: new OlView({
          center: [0, 0],
          zoom: 2,
          projection
        })
      }),
      capabilities: {}
    });

    it('computes the size for meters', () => {
      const manager = createManager('EPSG:3857');
      // @ts-expect-error protected method
      const size = manager.getPrintExtentSize({ width: 720, height: 360 }, 1000);
      expect(size.width).toBeCloseTo(720 * 1000 / (72 * 39.37));
      expect(size.height).toBeCloseTo(360 * 1000 / (72 * 39.37));
    });

    it('computes the size for degrees', () => {
      const manager = createManager('EPSG:4326');
      // @ts-expect-error protected method
      const size = manager.getPrintExtentSize({ width: 720, height: 360 }, 1000);
      expect(size.width).toBeCloseTo(720 * 1000 / (72 * 4374754));
    });

    it('computes the size for other units', () => {
      const manager = createManager(new OlProjection({
        code: 'EPSG:2263',
        units: 'us-ft'
      }));
      // @ts-expect-error protected method
      const size = manager.getPrintExtentSize({ width: 720, height: 360 }, 1000);
      const inchesPerUsFoot = 1200 / 3937 * 39.37;
      expect(size.width).toBeCloseTo(720 * 1000 / (72 * inchesPerUsFoot));
      expect(size.height).toBeCloseTo(360 * 1000 / (72 * inchesPerUsFoot));
    });
  });

  describe('#setPrintExtentCenter', () => {
    it('moves the print extent keeping its size and rotation', async () => {
      const manager = new MapFishPrintV3Manager({
        map: new OlMap({
          view: new OlView({
            center: [0, 0],
            zoom: 2
          })
        }),
        capabilities: printCapabilitiesMockResponse
      });
      await manager.init();
      manager.setRotation(Math.PI / 8);

      const feature = manager.getExtentLayer()?.getSource()?.getFeatures()[0];
      const sizeBefore = getSize(feature?.getGeometry()?.getExtent() as OlExtent);
      // @ts-expect-error protected method
      const rotationBefore = manager.calculateRotation();
      const scaleBefore = manager.getScale();

      const onGeometryChange = jest.fn();
      feature?.on('change:geometry', onGeometryChange);

      manager.setPrintExtentCenter([1000, -500]);

      expect(onGeometryChange).toHaveBeenCalled();
      const extentAfter = feature?.getGeometry()?.getExtent() as OlExtent;
      const centerAfter = getCenter(extentAfter);
      expect(centerAfter[0]).toBeCloseTo(1000);
      expect(centerAfter[1]).toBeCloseTo(-500);
      expect(getSize(extentAfter)[0]).toBeCloseTo(sizeBefore[0]);
      expect(getSize(extentAfter)[1]).toBeCloseTo(sizeBefore[1]);
      // @ts-expect-error protected method
      expect(manager.calculateRotation()).toBeCloseTo(rotationBefore);
      expect(manager.getScale()).toBe(scaleBefore);
      // @ts-expect-error protected method
      expect(manager.getPrintPayload().attributes.map.center[0]).toBeCloseTo(1000);
    });
  });

  describe('#download', () => {
    const manager = new BaseMapFishPrintManager({
      map: new OlMap({}),
      capabilities: {}
    });
    let openSpy: jest.SpyInstance;

    beforeEach(() => {
      jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Opera');
      openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it.each([
      'https://example.com/print/report/abc',
      'http://example.com/print/report/abc',
      '/print/report/abc',
      'print/report/abc'
    ])('opens http(s) and relative url %s', url => {
      // @ts-expect-error protected method
      manager.download(url);
      expect(openSpy).toHaveBeenCalledWith(url);
    });

    it.each([
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)'
    ])('rejects url %s', url => {
      // @ts-expect-error protected method
      manager.download(url);
      expect(openSpy).not.toHaveBeenCalled();
    });
  });

});
