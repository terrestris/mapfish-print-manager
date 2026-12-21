import OlLayer from 'ol/layer/Layer.js';
import OlSourceOSM from 'ol/source/OSM.js';
import OlSource from 'ol/source/Source.js';

import MapFishPrintV3XYZSerializer from './MapFishPrintV3XYZSerializer.js';

export class MapFishPrintV3OSMSerializer extends MapFishPrintV3XYZSerializer {

  validateSource(source: OlSource): source is OlSourceOSM {
    return source instanceof OlSourceOSM;
  }

  serialize(olLayer: OlLayer, opts?: any) {
    const source = olLayer.getSource();

    if (!source || !this.validateSource(source)) {
      return;
    }

    return {
      ...super.serialize(olLayer, opts),
      baseURL: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
    };
  }
}

export default MapFishPrintV3OSMSerializer;
