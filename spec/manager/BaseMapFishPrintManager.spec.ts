import OlMap from 'ol/Map';
import OlView from 'ol/View';

import printCapabilitiesMockResponse from '../../assets/v3/capabilities.json';
import { BaseMapFishPrintManager } from '../../src/manager/BaseMapFishPrintManager';
import { MapFishPrintV3Manager } from '../../src/manager/MapFishPrintV3Manager';

describe('BaseMapFishPrintManager', () => {

  it('is defined', () => {
    expect(BaseMapFishPrintManager).not.toBeUndefined();
  });

  describe('#setDpi', () => {
    const createMap = () => new OlMap({
      view: new OlView({
        center: [0, 0],
        zoom: 2
      })
    });

    it('can be overridden by subclasses', async () => {
      const calls: number[] = [];

      class CustomManager extends MapFishPrintV3Manager {
        setDpi(value: number) {
          calls.push(value);
          super.setDpi(value);
        }
      }

      const manager = new CustomManager({
        map: createMap(),
        capabilities: printCapabilitiesMockResponse
      });
      await manager.init();

      manager.setDpi(120);

      expect(calls).toContain(120);
      expect(manager.getDpi()).toBe(120);
    });

    it('stays bound to the instance', async () => {
      const manager = new MapFishPrintV3Manager({
        map: createMap(),
        capabilities: printCapabilitiesMockResponse
      });
      await manager.init();

      const setDpi = manager.setDpi;
      setDpi(120);

      expect(manager.getDpi()).toBe(120);
    });
  });

});
