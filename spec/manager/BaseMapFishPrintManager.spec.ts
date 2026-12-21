import OlLayerImage from 'ol/layer/Image';
import OlLayer from 'ol/layer/Layer';
import OlLayerVector from 'ol/layer/Vector';
import OlMap from 'ol/Map';
import OlRenderEvent from 'ol/render/Event';
import OlSourceImageWMS from 'ol/source/ImageWMS';
import OlSourceVector from 'ol/source/Vector';
import OlView from 'ol/View';

import { BaseMapFishPrintManager, BaseMapFishPrintManagerOpts } from '../../src/manager/BaseMapFishPrintManager';
import BaseSerializer from '../../src/serializer/BaseSerializer';
import Logger from '../../src/util/Logger';

/**
 * Exposes the protected API of the base manager to the tests.
 */
class TestManager extends BaseMapFishPrintManager {
  init({ scales = [3937, 19685, 78740], dpis = [72, 150], formats = ['pdf', 'png'] } = {}) {
    this._scales = scales;
    this._dpis = dpis;
    this._outputFormats = formats;
    // results in a print extent of 10 x 5 map units for a scale of 3937
    this.setPrintMapSize({ width: 7.2, height: 3.6 });
    this.setScale(scales[0]);
    this.initPrintExtentLayer();
    this.initPrintExtentFeature();
    this.initTransformInteraction();
    this._initiated = true;
  }

  get extentFeature() {
    return this._extentFeature;
  }

  printExtent(scale?: number) {
    return this.calculatePrintExtent(scale);
  }

  rotation() {
    return this.calculateRotation();
  }

  isPrintableLayer(layer: OlLayer) {
    return this.filterPrintableLayer(layer);
  }

  isPrintableLegend(layer: OlLayer) {
    return this.filterPrintableLegend(layer);
  }

  legend(layer: OlLayer) {
    return this.serializeLegend(layer);
  }

  layer(layer: OlLayer) {
    return this.serializeLayer(layer);
  }

  validate(response: Response) {
    return this.validateResponse(response);
  }

  scaling() {
    return this.onTransformScaling();
  }
}

const expectExtent = (actual: number[] | undefined, expected: number[]) => {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, idx) => expect(actual![idx]).toBeCloseTo(value));
};

describe('BaseMapFishPrintManager', () => {

  let map: OlMap;

  const createManager = (opts: Partial<BaseMapFishPrintManagerOpts> = {}) => new TestManager({
    map,
    url: 'https://mock:8080/print',
    ...opts
  });

  beforeEach(() => {
    map = new OlMap({
      view: new OlView({
        center: [0, 0],
        // the view has a default viewport size of 100 x 100 px, i.e. an
        // extent of [-5000, -5000, 5000, 5000]
        resolution: 100
      })
    });
    jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger, 'info').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is defined', () => {
    expect(BaseMapFishPrintManager).not.toBeUndefined();
  });

  describe('constructor', () => {
    it('applies the defaults', () => {
      const manager = createManager();

      expect(manager.getCustomParams()).toEqual({});
      expect(manager.getExtentLayer()).toBeUndefined();
      expect(manager.isInitiated()).toBe(false);
      expect(manager.getLayouts()).toEqual([]);
      expect(manager.getOutputFormats()).toEqual([]);
      expect(manager.getDpis()).toEqual([]);
      expect(manager.getScales()).toEqual([]);
      expect(manager.getLayout()).toBeUndefined();
      expect(manager.getOutputFormat()).toBeUndefined();
      expect(manager.getDpi()).toBeUndefined();
      expect(manager.getScale()).toBeUndefined();
      expect(manager.getPrintMapSize()).toBeUndefined();
    });

    it('warns if neither url nor capabilities are given', () => {
      createManager({ url: undefined });

      expect(Logger.warn).toHaveBeenCalledTimes(1);
    });

    it('does not warn if capabilities are given', () => {
      createManager({ url: undefined, capabilities: {} });

      expect(Logger.warn).not.toHaveBeenCalled();
    });
  });

  describe('setters', () => {
    let manager: TestManager;

    beforeEach(() => {
      manager = createManager();
      manager.init();
    });

    it('sets a supported output format and fires change:outputformat', () => {
      const listener = jest.fn();
      manager.on('change:outputformat', listener);

      manager.setOutputFormat('png');

      expect(manager.getOutputFormat()).toBe('png');
      expect(listener).toHaveBeenCalledWith('png');
    });

    it('ignores an unsupported output format', () => {
      manager.setOutputFormat('png');
      const listener = jest.fn();
      manager.on('change:outputformat', listener);

      manager.setOutputFormat('gif');

      expect(manager.getOutputFormat()).toBe('png');
      expect(listener).not.toHaveBeenCalled();
      expect(Logger.warn).toHaveBeenCalled();
    });

    it('sets a supported dpi and fires change:dpi', () => {
      const listener = jest.fn();
      manager.on('change:dpi', listener);

      manager.setDpi(150);

      expect(manager.getDpi()).toBe(150);
      expect(listener).toHaveBeenCalledWith(150);
    });

    it('ignores an unsupported dpi', () => {
      manager.setDpi(150);
      const listener = jest.fn();
      manager.on('change:dpi', listener);

      manager.setDpi(300);

      expect(manager.getDpi()).toBe(150);
      expect(listener).not.toHaveBeenCalled();
      expect(Logger.warn).toHaveBeenCalled();
    });

    it('sets a supported scale, updates the print extent and fires change:scale', () => {
      const listener = jest.fn();
      manager.on('change:scale', listener);

      manager.setScale(19685);

      expect(manager.getScale()).toBe(19685);
      expect(listener).toHaveBeenCalledWith(19685);
      expectExtent(manager.extentFeature!.getGeometry()!.getExtent(), [-25, -12.5, 25, 12.5]);
    });

    it('ignores an unsupported scale', () => {
      const listener = jest.fn();
      manager.on('change:scale', listener);

      manager.setScale(12345);

      expect(manager.getScale()).toBe(3937);
      expect(listener).not.toHaveBeenCalled();
      expect(Logger.warn).toHaveBeenCalled();
      expectExtent(manager.extentFeature!.getGeometry()!.getExtent(), [-5, -2.5, 5, 2.5]);
    });

    it('sets the print map size', () => {
      manager.setPrintMapSize({ width: 100, height: 200 });

      expect(manager.getPrintMapSize()).toEqual({ width: 100, height: 200 });
    });
  });

  describe('custom params', () => {
    it('sets and returns custom params', () => {
      const manager = createManager({ customParams: { title: 'Title' } });

      expect(manager.getCustomParams()).toEqual({ title: 'Title' });
      expect(manager.getCustomParam('title')).toBe('Title');

      manager.setCustomParam('comment', 'Comment');
      expect(manager.getCustomParams()).toEqual({ title: 'Title', comment: 'Comment' });

      manager.setCustomParams({ foo: 'bar' });
      expect(manager.getCustomParams()).toEqual({ foo: 'bar' });
      expect(manager.getCustomParam('title')).toBeUndefined();
    });
  });

  describe('print extent', () => {
    it('adds the extent layer with the extent feature centered on the map', () => {
      const manager = createManager();
      manager.init();

      const extentLayer = manager.getExtentLayer()!;
      expect(map.getLayers().getArray()).toContain(extentLayer);
      expect(extentLayer.get('name')).toBe(BaseMapFishPrintManager.EXTENT_LAYER_NAME);
      expect(extentLayer.getSource()!.getFeatures()).toEqual([manager.extentFeature]);
      expectExtent(manager.extentFeature!.getGeometry()!.getExtent(), [-5, -2.5, 5, 2.5]);
    });

    it('calculates the print extent for a given scale around the current extent feature', () => {
      const manager = createManager();
      manager.init();
      manager.extentFeature!.getGeometry()!.translate(100, 100);

      expectExtent(manager.printExtent(19685), [75, 87.5, 125, 112.5]);
    });

    it('returns no print extent without print map size', () => {
      const manager = createManager();

      expect(manager.printExtent(3937)).toBeUndefined();
    });

    it('replaces an existing extent layer of a previous manager', () => {
      const first = createManager();
      first.init();
      const second = createManager();
      second.init();

      const extentLayers = map.getLayers().getArray()
        .filter(l => l.get('name') === BaseMapFishPrintManager.EXTENT_LAYER_NAME);
      expect(extentLayers).toEqual([second.getExtentLayer()]);
    });

    it('uses a given extent layer', () => {
      const extentLayer = new OlLayerVector({ source: new OlSourceVector() });
      const manager = createManager({ extentLayer });
      manager.init();

      expect(manager.getExtentLayer()).toBe(extentLayer);
      expect(map.getLayers().getArray()).toContain(extentLayer);
      expect(extentLayer.getSource()!.getFeatures()).toHaveLength(1);
    });

    it('adds the transform interaction for the extent feature', () => {
      const manager = createManager();
      manager.init();

      const interactions = map.getInteractions().getArray()
        .filter(i => i.get('name') === BaseMapFishPrintManager.TRANSFORM_INTERACTION_NAME);
      expect(interactions).toHaveLength(1);
      expect(interactions[0].getActive()).toBe(true);
    });

    it('removes the extent layer and the transform interaction on shutdown', () => {
      const manager = createManager();
      manager.init();

      manager.shutdownManager();

      expect(map.getLayers().getArray()).not.toContain(manager.getExtentLayer());
      expect(map.getInteractions().getArray()
        .filter(i => i.get('name') === BaseMapFishPrintManager.TRANSFORM_INTERACTION_NAME)).toHaveLength(0);
    });
  });

  describe('#getClosestScaleToFitMap', () => {
    it('returns the largest scale whose print extent fits into the map extent', () => {
      const manager = createManager();
      manager.init();

      // print extent widths: 1000, 5000 and 20000 map units
      manager.setPrintMapSize({ width: 720, height: 360 });

      expect(manager.getClosestScaleToFitMap()).toBe(19685);
    });

    it('returns the first scale if no print extent fits', () => {
      const manager = createManager();
      manager.init();
      manager.setPrintMapSize({ width: 7200000, height: 3600000 });

      expect(manager.getClosestScaleToFitMap()).toBe(3937);
    });
  });

  describe('#onTransformScaling', () => {
    it('sets the scale closest to the size of the extent feature', () => {
      const manager = createManager();
      manager.init();
      manager.extentFeature!.getGeometry()!.scale(4.5);

      manager.scaling();

      expect(manager.getScale()).toBe(19685);
    });
  });

  describe('rotation', () => {
    it('rotates the extent feature around its center', () => {
      const manager = createManager();
      manager.init();
      manager.extentFeature!.getGeometry()!.translate(100, 100);

      manager.setRotation(Math.PI / 2);

      expectExtent(manager.extentFeature!.getGeometry()!.getExtent(), [97.5, 95, 102.5, 105]);
    });

    it('calculates the rotation in degrees', () => {
      const manager = createManager();
      manager.init();

      expect(manager.rotation()).toBeCloseTo(0);

      manager.extentFeature!.getGeometry()!.rotate(Math.PI / 6, [0, 0]);
      expect(manager.rotation()).toBeCloseTo(-30);
    });

    it('does not change an unrotated extent feature on reset', () => {
      const manager = createManager();
      manager.init();

      manager.resetRotation();

      expectExtent(manager.extentFeature!.getGeometry()!.getExtent(), [-5, -2.5, 5, 2.5]);
    });

    it('does nothing without extent feature', () => {
      const manager = createManager();

      expect(() => manager.setRotation(1)).not.toThrow();
      expect(() => manager.resetRotation()).not.toThrow();
      expect(manager.rotation()).toBeUndefined();
    });
  });

  describe('layer and legend filters', () => {
    let manager: TestManager;
    let layer: OlLayerImage<OlSourceImageWMS>;

    beforeEach(() => {
      layer = new OlLayerImage({
        source: new OlSourceImageWMS({
          url: 'https://mock/wms',
          params: { LAYERS: 'a,b' }
        })
      });
    });

    it('accepts visible layers and rejects hidden ones', () => {
      manager = createManager();

      expect(manager.isPrintableLayer(layer)).toBe(true);
      expect(manager.isPrintableLegend(layer)).toBe(true);

      layer.setVisible(false);
      expect(manager.isPrintableLayer(layer)).toBe(false);
      expect(manager.isPrintableLegend(layer)).toBe(false);
    });

    it('never prints the extent layer', () => {
      manager = createManager();
      manager.init();

      expect(manager.isPrintableLayer(manager.getExtentLayer()!)).toBe(false);
      expect(manager.isPrintableLegend(manager.getExtentLayer()!)).toBe(false);
    });

    it('applies the custom layer and legend filters', () => {
      const layerFilter = jest.fn(() => false);
      const legendFilter = jest.fn(() => false);
      manager = createManager({ layerFilter, legendFilter });

      expect(manager.isPrintableLayer(layer)).toBe(false);
      expect(manager.isPrintableLegend(layer)).toBe(false);
      expect(layerFilter).toHaveBeenCalledWith(layer);
      expect(legendFilter).toHaveBeenCalledWith(layer);

      manager.setLegendFilter(() => true);
      expect(manager.isPrintableLegend(layer)).toBe(true);
    });
  });

  describe('serialization', () => {
    it('serializes a layer with the first matching serializer', () => {
      const layer = new OlLayerVector({ source: new OlSourceVector() });
      layer.set(BaseMapFishPrintManager.CUSTOM_PRINT_SERIALIZER_OPTS_KEY, { opacity: 0.5 });
      const nonMatching: BaseSerializer = {
        validateSource: () => false,
        serialize: jest.fn()
      };
      const matching: BaseSerializer = {
        validateSource: () => true,
        serialize: jest.fn(() => ({ type: 'test' }))
      };
      const manager = createManager({ serializers: [nonMatching, matching] });

      expect(manager.layer(layer)).toEqual({ type: 'test' });
      expect(nonMatching.serialize).not.toHaveBeenCalled();
      expect(matching.serialize).toHaveBeenCalledWith(layer, { opacity: 0.5 }, 100);
    });

    it('returns undefined if no serializer matches', () => {
      const layer = new OlLayerVector({ source: new OlSourceVector() });
      const manager = createManager();

      expect(manager.layer(layer)).toBeUndefined();
      expect(Logger.info).toHaveBeenCalled();
    });

    it('returns undefined for layers without source', () => {
      const layer = new OlLayerVector({});
      const manager = createManager();

      expect(manager.layer(layer)).toBeUndefined();
    });

    it('serializes the legend of WMS layers', () => {
      const layer = new OlLayerImage({
        source: new OlSourceImageWMS({
          url: 'https://mock/wms',
          params: { LAYERS: 'a,b' }
        })
      });
      layer.set('legendUrl', 'https://mock/legend.png');
      const manager = createManager();

      expect(manager.legend(layer)).toEqual({
        name: 'a,b',
        icons: ['https://mock/legend.png']
      });

      layer.set('name', 'My layer');
      expect(manager.legend(layer)?.name).toBe('My layer');
    });

    it('does not serialize legends of other layers', () => {
      const layer = new OlLayerVector({ source: new OlSourceVector() });
      const manager = createManager();

      expect(manager.legend(layer)).toBeUndefined();
    });
  });

  describe('#validateResponse', () => {
    it('throws for unsuccessful responses', () => {
      const manager = createManager();

      expect(() => manager.validate({ ok: true } as Response)).not.toThrow();
      expect(() => manager.validate({
        ok: false,
        url: 'https://mock/print',
        status: 500,
        statusText: 'Internal Server Error'
      } as Response)).toThrow('Error while trying to request https://mock/print (500: Internal Server Error)');
    });
  });

  describe('extent layer rendering', () => {
    it('draws the mask around the print extent', () => {
      const manager = createManager({ maskColor: 'rgba(1, 2, 3, 0.5)' });
      manager.init();
      // there is no rendered frame in jsdom, so use map coordinates as pixels
      jest.spyOn(map, 'getPixelFromCoordinate').mockImplementation(c => c);
      const ctx = document.createElement('canvas').getContext('2d')!;
      const save = jest.spyOn(ctx, 'save');
      const restore = jest.spyOn(ctx, 'restore');
      const moveTo = jest.spyOn(ctx, 'moveTo');
      const fill = jest.spyOn(ctx, 'fill');
      const extentLayer = manager.getExtentLayer()!;

      extentLayer.dispatchEvent(new OlRenderEvent('prerender', undefined, undefined, ctx));
      extentLayer.dispatchEvent(new OlRenderEvent('postrender', undefined, undefined, ctx));

      expect(save).toHaveBeenCalledTimes(1);
      expect(moveTo).toHaveBeenCalledWith(0, 0);
      // the outer ring of the print extent [-5, -2.5, 5, 2.5]
      expect(moveTo).toHaveBeenCalledWith(expect.closeTo(-5), expect.closeTo(2.5));
      expect(fill).toHaveBeenCalledTimes(1);
      expect(restore).toHaveBeenCalledTimes(1);
    });

    it('ignores render events without 2d context', () => {
      const manager = createManager();
      manager.init();
      const extentLayer = manager.getExtentLayer()!;

      expect(() => {
        extentLayer.dispatchEvent(new OlRenderEvent('prerender', undefined, undefined, undefined));
        extentLayer.dispatchEvent(new OlRenderEvent('postrender', undefined, undefined, undefined));
      }).not.toThrow();
    });
  });

});
