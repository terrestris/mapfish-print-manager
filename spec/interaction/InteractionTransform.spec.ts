/* eslint-disable no-underscore-dangle -- the interaction exposes its state via underscored members */
import OlFeature, { FeatureLike as OlFeatureLike } from 'ol/Feature';
import OlGeomPoint from 'ol/geom/Point';
import OlGeomPolygon, { fromExtent } from 'ol/geom/Polygon';
import OlLayer from 'ol/layer/Layer';
import OlLayerVector from 'ol/layer/Vector';
import OlMap from 'ol/Map';
import OlMapBrowserEvent from 'ol/MapBrowserEvent';
import OlSourceVector from 'ol/source/Vector';
import OlView from 'ol/View';

import OlInteractionTransform, {
  InteractionTransformEvent,
  OlInteractionTransformOpts
} from '../../src/interaction/InteractionTransform';

type Hit = [OlFeatureLike, OlLayer | null];

describe('InteractionTransform', () => {

  let map: OlMap;
  let target: HTMLDivElement;
  let layer: OlLayerVector<OlSourceVector>;
  let feature: OlFeature<OlGeomPolygon>;
  let hits: Hit[];

  const createTransform = (opts: Partial<OlInteractionTransformOpts> = {}) => {
    const transform = new OlInteractionTransform({
      features: [feature],
      ...opts
    });
    map.addInteraction(transform);
    return transform;
  };

  const listen = (transform: OlInteractionTransform, type: string) => {
    const spy = jest.fn<void, [InteractionTransformEvent]>();
    // @ts-expect-error custom event types are not part of the ol typings
    transform.on(type, spy);
    return spy;
  };

  const getHandles = (transform: OlInteractionTransform) =>
    transform.overlayLayer_!.getSource()!.getFeatures();

  const getHandle = (transform: OlInteractionTransform, handle: string, option?: number, constraint?: string) => {
    const found = getHandles(transform).find(f =>
      f.get('handle') === handle &&
      (option === undefined || f.get('option') === option) &&
      f.get('constraint') === constraint
    );
    if (!found) {
      throw new Error(`No handle ${handle} found`);
    }
    return found;
  };

  const browserEvent = (type: string, coordinate: number[], originalEvent: Partial<MouseEvent> = {}) => {
    const evt = new OlMapBrowserEvent(type, map, {
      preventDefault: () => undefined,
      ...originalEvent
    } as MouseEvent);
    evt.coordinate = coordinate;
    evt.pixel = coordinate;
    return evt;
  };

  const drag = (transform: OlInteractionTransform, from: number[], to: number[],
    originalEvent: Partial<MouseEvent> = {}) => {
    transform.handleEvent(browserEvent('pointerdown', from, originalEvent));
    transform.handleEvent(browserEvent('pointerdrag', to, originalEvent));
    transform.handleEvent(browserEvent('pointerup', to, originalEvent));
  };

  const expectExtent = (actual: number[], expected: number[]) => {
    expected.forEach((value, idx) => expect(actual[idx]).toBeCloseTo(value));
  };

  beforeEach(() => {
    target = document.createElement('div');
    feature = new OlFeature(fromExtent([-20, -10, 20, 10]));
    layer = new OlLayerVector({
      source: new OlSourceVector({
        features: [feature]
      })
    });
    map = new OlMap({
      target,
      layers: [layer],
      view: new OlView({
        center: [0, 0],
        zoom: 2
      })
    });
    hits = [];
    // Hit detection needs a rendered map, which is not available in jsdom.
    jest.spyOn(map, 'forEachFeatureAtPixel').mockImplementation((pixel, callback) => {
      for (const [f, l] of hits) {
        const result = callback(f, l as any, f.getGeometry() as any);
        if (result) {
          return result;
        }
      }
      return undefined;
    });
  });

  afterEach(() => {
    map.setTarget(undefined);
    jest.restoreAllMocks();
  });

  describe('construction', () => {
    it('sets the default options', () => {
      const transform = createTransform();

      expect(transform.get('translateFeature')).toBe(true);
      expect(transform.get('translate')).toBe(true);
      expect(transform.get('stretch')).toBe(true);
      expect(transform.get('scale')).toBe(true);
      expect(transform.get('rotate')).toBe(true);
      expect(typeof transform.get('keepAspectRatio')).toBe('function');
      expect(transform.get('keepAspectRatio')({ originalEvent: { shiftKey: true } })).toBe(true);
      expect(transform.get('keepAspectRatio')({ originalEvent: { shiftKey: false } })).toBe(false);
    });

    it('respects disabled options', () => {
      const keepAspectRatio = () => true;
      const transform = createTransform({
        translateFeature: false,
        translate: false,
        stretch: false,
        scale: false,
        rotate: false,
        keepAspectRatio
      });

      expect(transform.get('translateFeature')).toBe(false);
      expect(transform.get('translate')).toBe(false);
      expect(transform.get('stretch')).toBe(false);
      expect(transform.get('scale')).toBe(false);
      expect(transform.get('rotate')).toBe(false);
      expect(transform.get('keepAspectRatio')).toBe(keepAspectRatio);
    });

    it('accepts a single layer or an array of layers', () => {
      expect(new OlInteractionTransform({ layers: layer }).layers_).toEqual([layer]);
      expect(new OlInteractionTransform({ layers: [layer] }).layers_).toEqual([layer]);
      expect(new OlInteractionTransform({}).layers_).toBeUndefined();
    });

    it('creates the default handle styles', () => {
      const transform = createTransform();

      expect(Object.keys(transform.style!)).toEqual(expect.arrayContaining([
        'default', 'translate', 'rotate', 'rotate0', 'scale', 'scale1', 'scale2', 'scale3',
        'scalev', 'scaleh1', 'scalev2', 'scaleh3'
      ]));
    });
  });

  describe('#setMap', () => {
    it('attaches the overlay layer to the map and detaches it again', () => {
      const transform = new OlInteractionTransform({ features: [feature] });
      const setLayerMap = jest.spyOn(transform.overlayLayer_!, 'setMap');

      map.addInteraction(transform);

      expect(transform.getMap()).toBe(map);
      expect(setLayerMap).toHaveBeenLastCalledWith(map);

      map.removeInteraction(transform);

      expect(transform.getMap()).toBeNull();
      expect(setLayerMap).toHaveBeenLastCalledWith(null);
    });

    it('uses bigger handles on touch devices', () => {
      map.getViewport().className += ' touch';
      const transform = createTransform();

      expect(transform.isTouch).toBe(true);
    });
  });

  describe('#select', () => {
    it('draws the handles for the selected feature and fires select', () => {
      const transform = createTransform();
      const onSelect = listen(transform, 'select');

      transform.select(feature);

      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(onSelect.mock.calls[0][0].feature).toBe(feature);
      // bbox + 4 middle (stretch) + 4 corner (scale) + 1 rotate handle
      expect(getHandles(transform)).toHaveLength(10);
      expect(getHandles(transform).filter(f => f.get('handle') === 'scale')).toHaveLength(8);
      expect(getHandles(transform).filter(f => f.get('handle') === 'rotate')).toHaveLength(1);
    });

    it('draws the handles according to the options', () => {
      const transform = createTransform({
        stretch: false,
        translateFeature: false
      });

      transform.select(feature);

      const handles = getHandles(transform).map(f => f.get('handle'));
      // bbox (no handle) + 4 corner + translate + rotate
      expect(handles).toHaveLength(7);
      expect(handles.filter(h => h === 'scale')).toHaveLength(4);
      expect(handles).toContain('translate');
      expect(handles).toContain('rotate');
    });

    it('draws only the rotate handle for point features', () => {
      jest.spyOn(map, 'getPixelFromCoordinate').mockImplementation(c => c);
      jest.spyOn(map, 'getCoordinateFromPixel').mockImplementation(p => p);
      const point = new OlFeature(new OlGeomPoint([5, 5]));
      const transform = createTransform({ features: [point] });

      transform.select(point);

      expect(transform.ispt_).toBe(true);
      expect(getHandles(transform).map(f => f.get('handle'))).toEqual(['rotate']);
    });

    it('clears the handles when deselecting', () => {
      const transform = createTransform();
      transform.select(feature);

      transform.select();

      expect(getHandles(transform)).toHaveLength(0);
    });

    it('redraws the handles when the geometry of the feature changes', () => {
      const transform = createTransform();
      transform.select(feature);

      feature.setGeometry(fromExtent([0, 0, 100, 50]));

      const bbox = getHandles(transform).find(f => !f.get('handle'))!;
      expect(bbox.getGeometry()!.getExtent()).toEqual([0, 0, 100, 50]);
    });
  });

  describe('#setActive', () => {
    it('toggles the interaction and the overlay layer and deselects', () => {
      const transform = createTransform();
      transform.select(feature);
      const onSelect = listen(transform, 'select');

      transform.setActive(false);

      expect(transform.getActive()).toBe(false);
      expect(transform.overlayLayer_!.getVisible()).toBe(false);
      expect(transform.feature_).toBeUndefined();
      expect(onSelect).toHaveBeenCalledTimes(1);

      transform.setActive(true);

      expect(transform.getActive()).toBe(true);
      expect(transform.overlayLayer_!.getVisible()).toBe(true);
    });
  });

  describe('#setStyle', () => {
    it('sets a custom style for a handle', () => {
      const transform = createTransform();
      const style = transform.style!.translate[0];

      transform.setStyle('scale', style);
      expect(transform.style!.scale).toEqual([style]);

      transform.setStyle('rotate', [style]);
      expect(transform.style!.rotate).toEqual([style]);
    });
  });

  describe('pointer interaction', () => {

    it('selects a feature on pointerdown without starting a drag', () => {
      const transform = createTransform();
      const onSelect = listen(transform, 'select');
      const onTranslating = listen(transform, 'translating');
      hits = [[feature, layer]];

      drag(transform, [1, 2], [6, -3]);

      expect(transform.feature_).toBe(feature);
      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(onSelect.mock.calls[0][0].coordinate).toEqual([1, 2]);
      expect(onTranslating).not.toHaveBeenCalled();
      expect(feature.getGeometry()!.getExtent()).toEqual([-20, -10, 20, 10]);
    });

    it('deselects when clicking next to the feature', () => {
      const transform = createTransform();
      transform.select(feature);

      transform.handleEvent(browserEvent('pointerdown', [100, 100]));

      expect(transform.feature_).toBeUndefined();
    });

    it('only selects features of the configured layers', () => {
      const otherLayer = new OlLayerVector({ source: new OlSourceVector() });
      const otherFeature = new OlFeature(fromExtent([0, 0, 1, 1]));
      const transform = new OlInteractionTransform({ layers: [layer] });
      map.addInteraction(transform);

      hits = [[otherFeature, otherLayer]];
      transform.handleEvent(browserEvent('pointerdown', [1, 2]));
      expect(transform.feature_).toBeUndefined();

      hits = [[feature, layer]];
      transform.handleEvent(browserEvent('pointerdown', [1, 2]));
      expect(transform.feature_).toBe(feature);
    });

    it('selects any feature if neither layers nor features are given', () => {
      const transform = new OlInteractionTransform({});
      map.addInteraction(transform);
      hits = [[feature, layer]];

      transform.handleEvent(browserEvent('pointerdown', [1, 2]));

      expect(transform.feature_).toBe(feature);
    });

    it('translates the selected feature', () => {
      const transform = createTransform();
      transform.select(feature);
      const onStart = listen(transform, 'translatestart');
      const onTranslating = listen(transform, 'translating');
      const onEnd = listen(transform, 'translateend');
      hits = [[feature, layer]];

      drag(transform, [1, 2], [6, -3]);

      expect(onStart).toHaveBeenCalledTimes(1);
      expect(onStart.mock.calls[0][0].feature).toBe(feature);
      expect(onTranslating).toHaveBeenCalledTimes(1);
      expect(onTranslating.mock.calls[0][0].delta).toEqual([5, -5]);
      expect(onEnd).toHaveBeenCalledTimes(1);
      expect(onEnd.mock.calls[0][0].oldgeom!.getExtent()).toEqual([-20, -10, 20, 10]);
      expect(feature.getGeometry()!.getExtent()).toEqual([-15, -15, 25, 5]);
      expect(transform.mode_).toBeUndefined();
    });

    it('translates via the center handle if translateFeature is disabled', () => {
      const transform = createTransform({ translateFeature: false });
      transform.select(feature);
      const onTranslating = listen(transform, 'translating');
      hits = [[getHandle(transform, 'translate'), null]];

      drag(transform, [1, 2], [11, 12]);

      expect(onTranslating).toHaveBeenCalledTimes(1);
      expect(feature.getGeometry()!.getExtent()).toEqual([-10, 0, 30, 20]);
    });

    it('scales the selected feature via a corner handle', () => {
      const transform = createTransform();
      transform.select(feature);
      const onStart = listen(transform, 'scalestart');
      const onScaling = listen(transform, 'scaling');
      const onEnd = listen(transform, 'scaleend');
      hits = [[getHandle(transform, 'scale', 2), null]];

      drag(transform, [20, 10], [40, 20]);

      expect(onStart).toHaveBeenCalledTimes(1);
      expect(onScaling).toHaveBeenCalledTimes(1);
      expect(onScaling.mock.calls[0][0].scale).toEqual([2, 2]);
      expect(onEnd).toHaveBeenCalledTimes(1);
      expect(feature.getGeometry()!.getExtent()).toEqual([-40, -20, 40, 20]);
    });

    it('keeps the aspect ratio while scaling if the condition is fulfilled', () => {
      const transform = createTransform({ keepAspectRatio: () => true });
      transform.select(feature);
      const onScaling = listen(transform, 'scaling');
      hits = [[getHandle(transform, 'scale', 2), null]];

      drag(transform, [20, 10], [40, 15]);

      expect(onScaling.mock.calls[0][0].scale).toEqual([1.5, 1.5]);
      expect(feature.getGeometry()!.getExtent()).toEqual([-30, -15, 30, 15]);
    });

    it('scales relative to the opposite corner while ctrl is pressed', () => {
      const transform = createTransform();
      transform.select(feature);
      hits = [[getHandle(transform, 'scale', 2), null]];

      drag(transform, [20, 10], [60, 30], { ctrlKey: true });

      expect(feature.getGeometry()!.getExtent()).toEqual([-20, -10, 60, 30]);
    });

    it('stretches the selected feature in one direction via a middle handle', () => {
      const transform = createTransform();
      transform.select(feature);
      const onScaling = listen(transform, 'scaling');
      hits = [[getHandle(transform, 'scale', 1, 'h'), null]];

      drag(transform, [0, 10], [0, 20]);

      expect(onScaling.mock.calls[0][0].scale).toEqual([1, 2]);
      expect(feature.getGeometry()!.getExtent()).toEqual([-20, -20, 20, 20]);
    });

    it('rotates the selected feature', () => {
      const transform = createTransform();
      transform.select(feature);
      const onStart = listen(transform, 'rotatestart');
      const onRotating = listen(transform, 'rotating');
      const onEnd = listen(transform, 'rotateend');
      hits = [[getHandle(transform, 'rotate'), null]];

      // rotate handle sits at [20, -10]; move the pointer by -90° around the center
      const startAngle = Math.atan2(10, -20);
      const angle = startAngle - Math.PI / 2;
      const to = [-Math.cos(angle) * 22, -Math.sin(angle) * 22];
      drag(transform, [20, -10], to);

      expect(onStart).toHaveBeenCalledTimes(1);
      expect(onRotating).toHaveBeenCalledTimes(1);
      expect(onRotating.mock.calls[0][0].angle).toBeCloseTo(-Math.PI / 2);
      expect(onEnd).toHaveBeenCalledTimes(1);
      expectExtent(feature.getGeometry()!.getExtent(), [-10, -20, 10, 20]);
    });

    it('updates the cursor when hovering features and handles', () => {
      const transform = createTransform();
      transform.select(feature);
      target.style.cursor = 'crosshair';

      hits = [[feature, layer]];
      transform.handleEvent(browserEvent('pointermove', [1, 2]));
      expect(target.style.cursor).toBe('pointer');

      hits = [[getHandle(transform, 'scale', 2), null]];
      transform.handleEvent(browserEvent('pointermove', [20, 10]));
      expect(target.style.cursor).toBe('ne-resize');

      hits = [];
      transform.handleEvent(browserEvent('pointermove', [100, 100]));
      expect(target.style.cursor).toBe('crosshair');
    });
  });
});
