import { getTopLeft, getWidth } from 'ol/extent';
import OlLayerTile from 'ol/layer/Tile';
import { get as getProjection } from 'ol/proj';
import OlProjection from 'ol/proj/Projection';
import OlSourceWMTS from 'ol/source/WMTS';
import OlTileGridWMTS, { createFromCapabilitiesMatrixSet } from 'ol/tilegrid/WMTS';

import { MapFishPrintV3WMTSSerializer } from '../../src/serializer/MapFishPrintV3WMTSSerializer';

describe('MapFishPrintV3WMTSSerializer', () => {
  let serializer: MapFishPrintV3WMTSSerializer;

  beforeEach(() => {
    serializer = new MapFishPrintV3WMTSSerializer();
  });

  it('is defined', () => {
    expect(MapFishPrintV3WMTSSerializer).not.toBeUndefined();
  });

  it('checks if the given layer can be serialized with it', () => {
    const layer = new OlLayerTile({
      source: new OlSourceWMTS({
        layer: ' test',
        matrixSet: 'example',
        style: 'default',
        tileGrid: new OlTileGridWMTS({
          matrixIds: ['0'],
          resolutions: [1000],
          origin: [19, 0.9]
        })
      })
    });

    const serialized = serializer.serialize(layer);
    expect(serialized).toBeUndefined();
  });

  it('serializes a layer with an WMTS source', () => {
    const layerUrl = 'https://domain.com/wmts/{Layer}/{TileMatrixSet}/{TileMatrix}/{TileCol}/{TileRow}.png';
    const matrixSet = 'MATRIXSET';
    const layer = new OlLayerTile({
      extent: [-13884991, 2870341, -7455066, 6338219],
      source: new OlSourceWMTS({
        urls: [layerUrl],
        layer: 'test',
        matrixSet,
        style: 'default',
        tileGrid: new OlTileGridWMTS({
          matrixIds: ['0'],
          resolutions: [1000],
          origin: [19, 0.9],
          tileSizes: [[256, 256]]
        }),
        requestEncoding: 'REST'
      }),
      properties: {
        name: 'Peter'
      }
    });

    const serializedSimple = serializer.serialize(layer);

    expect(serializedSimple).toEqual({
      baseURL: layerUrl,
      customParams: undefined,
      dimensionParams: {},
      dimensions: undefined,
      failOnError: false,
      imageFormat: 'image/jpeg',
      layer: 'test',
      matrices: [{
        identifier: '0',
        matrixSize: [1, 1],
        scaleDenominator: 3571428.571428572,
        tileSize: [ 256, 256 ],
        topLeftCorner: [ 19, 0.9 ],
      }],
      matrixSet,
      mergeableParams: undefined,
      name: 'Peter',
      opacity: 1,
      rasterStyle: '',
      requestEncoding: 'REST',
      style: 'default',
      type: 'wmts',
      version: '1.0.0',
    });
  });

  it('accepts additional serializer dimension opts', () => {
    const layerUrl = 'https://dim-wmts/{Time}/2056/{TileMatrix}/{TileCol}/{TileRow}.jpeg';
    const layer = new OlLayerTile({
      extent: [-13884991, 2870341, -7455066, 6338219],
      source: new OlSourceWMTS({
        urls: [layerUrl],
        layer: 'test',
        matrixSet: 'MATRIXSET',
        style: 'default',
        tileGrid: new OlTileGridWMTS({
          matrixIds: ['0'],
          resolutions: [1000],
          origin: [19, 0.9],
          tileSizes: [[256, 256]]
        }),
        requestEncoding: 'REST',
        dimensions: {
          Time: 'current'
        }
      }),
      properties: {
        name: 'Peter'
      }
    });

    const serializedSimple = serializer.serialize(layer);

    expect(serializedSimple).toEqual({
      baseURL: layerUrl,
      customParams: undefined,
      dimensionParams: {
        Time: 'current'
      },
      dimensions: ['Time'],
      failOnError: false,
      imageFormat: 'image/jpeg',
      layer: 'test',
      matrices: [{
        identifier: '0',
        matrixSize: [1, 1],
        scaleDenominator: 3571428.571428572,
        tileSize: [ 256, 256 ],
        topLeftCorner: [ 19, 0.9 ],
      }],
      matrixSet: 'MATRIXSET',
      mergeableParams: undefined,
      name: 'Peter',
      opacity: 1,
      rasterStyle: '',
      requestEncoding: 'REST',
      style: 'default',
      type: 'wmts',
      version: '1.0.0',
    });
  });

  it('lets serializer opts override the generated values', () => {
    const layer = new OlLayerTile({
      source: new OlSourceWMTS({
        urls: ['https://domain.com/wmts/{TileMatrix}/{TileCol}/{TileRow}.png'],
        layer: 'test',
        matrixSet: 'MATRIXSET',
        style: 'default',
        tileGrid: new OlTileGridWMTS({
          matrixIds: ['0'],
          resolutions: [1000],
          origin: [19, 0.9]
        })
      })
    });

    const serialized = serializer.serialize(layer, {
      customParams: { TOKEN: 'abc' },
      failOnError: true,
      imageFormat: 'image/png',
      rasterStyle: 'style'
    });

    expect(serialized?.customParams).toEqual({ TOKEN: 'abc' });
    expect(serialized?.failOnError).toBe(true);
    expect(serialized?.imageFormat).toBe('image/png');
    expect(serialized?.rasterStyle).toBe('style');
  });

  it('keeps the matrices of a global EPSG:3857 grid unchanged', () => {
    const projection = getProjection('EPSG:3857')!;
    const extent = projection.getExtent();
    const resolutions = [0, 1, 2, 3].map(z => getWidth(extent) / 256 / Math.pow(2, z));
    const layer = new OlLayerTile({
      source: new OlSourceWMTS({
        urls: ['https://domain.com/wmts/{TileMatrix}/{TileCol}/{TileRow}.png'],
        layer: 'test',
        matrixSet: 'EPSG:3857',
        style: 'default',
        projection,
        tileGrid: new OlTileGridWMTS({
          extent,
          origin: getTopLeft(extent),
          resolutions,
          matrixIds: ['0', '1', '2', '3']
        })
      })
    });

    const serialized = serializer.serialize(layer);

    expect(serialized?.matrices).toEqual(resolutions.map((resolution, z) => ({
      identifier: `${z}`,
      matrixSize: [Math.pow(2, z), Math.pow(2, z)],
      scaleDenominator: resolution / 0.00028,
      tileSize: [256, 256],
      topLeftCorner: getTopLeft(extent)
    })));
  });

  it('serializes the matrix sizes of a non-global tile grid', () => {
    const extent = [-46133.17, 5048875.26857567, 1206211.10142433, 6301219.54];
    const projection = new OlProjection({
      code: 'EPSG:25832',
      units: 'm',
      extent
    });
    // Built like ol/source/WMTS~optionsFromCapabilities does it.
    const tileGrid = createFromCapabilitiesMatrixSet({
      SupportedCRS: projection,
      TileMatrix: [0, 1, 2].map(z => ({
        Identifier: `${z}`,
        ScaleDenominator: 2000 / Math.pow(2, z) / 0.00028,
        TopLeftCorner: getTopLeft(extent),
        TileWidth: 256,
        TileHeight: 256,
        MatrixWidth: [3, 5, 10][z],
        MatrixHeight: [3, 5, 10][z]
      }))
    }, extent);
    const layer = new OlLayerTile({
      source: new OlSourceWMTS({
        urls: ['https://domain.com/wmts/{TileMatrix}/{TileCol}/{TileRow}.png'],
        layer: 'test',
        matrixSet: 'EPSG:25832',
        style: 'default',
        projection,
        tileGrid
      })
    });

    const serialized = serializer.serialize(layer);

    expect(serialized?.matrices.map((m: any) => m.matrixSize)).toEqual([[3, 3], [5, 5], [10, 10]]);
  });

  it('falls back to the quadtree matrix size if the tile range is empty', () => {
    const tileGrid = new OlTileGridWMTS({
      origin: [0, 0],
      resolutions: [1000, 500],
      matrixIds: ['0', '1'],
      sizes: [[4, -4], [8, -8]],
      // Restricting extent that lies completely left of the origin.
      extent: [-10000, -10000, -5000, 0]
    });
    const layer = new OlLayerTile({
      source: new OlSourceWMTS({
        urls: ['https://domain.com/wmts/{TileMatrix}/{TileCol}/{TileRow}.png'],
        layer: 'test',
        matrixSet: 'test',
        style: 'default',
        tileGrid
      })
    });

    const serialized = serializer.serialize(layer);

    expect(serialized?.matrices.map((m: any) => m.matrixSize)).toEqual([[1, 1], [2, 2]]);
  });

  it('serializes the scale denominators of a degree based tile grid', () => {
    const projection = getProjection('EPSG:4326')!;
    const resolutions = [0.703125, 0.3515625];
    const layer = new OlLayerTile({
      source: new OlSourceWMTS({
        urls: ['https://domain.com/wmts/{TileMatrix}/{TileCol}/{TileRow}.png'],
        layer: 'test',
        matrixSet: 'EPSG:4326',
        style: 'default',
        projection,
        tileGrid: new OlTileGridWMTS({
          extent: projection.getExtent(),
          origin: [-180, 90],
          resolutions,
          matrixIds: ['0', '1']
        })
      })
    });

    const serialized = serializer.serialize(layer);

    expect(serialized?.matrices.map((m: any) => m.scaleDenominator)).toEqual(
      resolutions.map(resolution => resolution * projection.getMetersPerUnit()! / 0.00028)
    );
  });
});
