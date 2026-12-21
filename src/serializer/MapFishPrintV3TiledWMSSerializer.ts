import OlLayer from 'ol/layer/Layer.js';
import OlSource from 'ol/source/Source.js';
import OlSourceTileWMS from 'ol/source/TileWMS.js';

import MapFishPrintV3WMSSerializer from './MapFishPrintV3WMSSerializer.js';

export class MapFishPrintV3TiledWMSSerializer extends MapFishPrintV3WMSSerializer {

  /**
   * The WMS layer type identificator.
   */
  static TYPE_WMS = 'tiledwms';

  validateSource(source: OlSource): source is OlSourceTileWMS {
    return source instanceof OlSourceTileWMS;
  }

  serialize(olLayer: OlLayer, opts?: any) {
    const optsToApply = {
      tileSize: [512, 512],
      ...opts
    };

    const source = olLayer.getSource();

    if (!source || !this.validateSource(source)) {
      return;
    }

    return {
      ...super.serialize(olLayer, opts),
      type: MapFishPrintV3TiledWMSSerializer.TYPE_WMS,
      ...optsToApply
    };
  }
}

export default MapFishPrintV3TiledWMSSerializer;
