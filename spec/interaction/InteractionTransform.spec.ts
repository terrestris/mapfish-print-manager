import OlFeature from 'ol/Feature';
import { fromExtent } from 'ol/geom/Polygon';
import OlMap from 'ol/Map';
import OlView from 'ol/View';

import printCapabilitiesMockResponse from '../../assets/v3/capabilities.json';
import InteractionTransform from '../../src/interaction/InteractionTransform';
import { MapFishPrintV3Manager } from '../../src/manager/MapFishPrintV3Manager';

describe('InteractionTransform', () => {

  const createMap = () => new OlMap({
    layers: [],
    view: new OlView({
      center: [0, 0],
      zoom: 2
    })
  });

  it('does not accumulate listeners on the extent feature', () => {
    const manager = new MapFishPrintV3Manager({
      map: createMap(),
      capabilities: printCapabilitiesMockResponse
    });

    // @ts-expect-error protected method
    manager.initManager(printCapabilitiesMockResponse);
    const feature = manager.getExtentLayer()?.getSource()?.getFeatures()[0] as OlFeature;
    const count = feature.getListeners('change:geometry')?.length;

    // @ts-expect-error protected method
    manager.initManager(printCapabilitiesMockResponse);
    // @ts-expect-error protected method
    manager.initManager(printCapabilitiesMockResponse);

    expect(feature.getListeners('change:geometry')?.length).toBe(count);
  });

  it('removes its listeners when removed from the map and re-adds them', () => {
    const map = createMap();
    const feature = new OlFeature(fromExtent([0, 0, 1, 1]));
    const count = feature.getListeners('change:geometry')?.length;
    const interaction = new InteractionTransform({
      features: [feature]
    });
    const drawSketchSpy = jest.spyOn(interaction, 'drawSketch_');

    map.addInteraction(interaction);
    drawSketchSpy.mockClear();
    feature.setGeometry(fromExtent([0, 0, 2, 2]));
    expect(drawSketchSpy).toHaveBeenCalled();

    map.removeInteraction(interaction);
    expect(feature.getListeners('change:geometry')?.length).toBe(count);
    drawSketchSpy.mockClear();
    feature.setGeometry(fromExtent([0, 0, 3, 3]));
    expect(drawSketchSpy).not.toHaveBeenCalled();

    map.addInteraction(interaction);
    drawSketchSpy.mockClear();
    feature.setGeometry(fromExtent([0, 0, 4, 4]));
    expect(drawSketchSpy).toHaveBeenCalled();
  });

  it('removes its listeners on dispose', () => {
    const feature = new OlFeature(fromExtent([0, 0, 1, 1]));
    const count = feature.getListeners('change:geometry')?.length;
    const interaction = new InteractionTransform({
      features: [feature]
    });

    interaction.dispose();
    expect(feature.getListeners('change:geometry')?.length).toBe(count);
  });
});
