import type OlLayer from 'ol/layer/Layer';
import VectorTileSource from 'ol/source/VectorTile';

/** Detect native vector tiles and layers carrying the MapLibre integration marker. */
export const isVectorTilePrintLayer = (layer: OlLayer): boolean =>
  layer.getSource() instanceof VectorTileSource || !!layer.get('mapLibreOptions');
