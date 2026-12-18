import OlMap from 'ol/Map';
import OlProjection from 'ol/proj/Projection';
import OlView from 'ol/View';

import { BaseMapFishPrintManager } from '../../src/manager/BaseMapFishPrintManager';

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

});
