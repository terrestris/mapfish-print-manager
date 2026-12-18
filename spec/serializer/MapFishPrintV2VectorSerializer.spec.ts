import OlFeature from 'ol/Feature';
import { Geometry } from 'ol/geom';
import OlGeomCircle from 'ol/geom/Circle';
import OlGeomLineString from 'ol/geom/LineString';
import OlGeomPoint from 'ol/geom/Point';
import OlGeomPolygon from 'ol/geom/Polygon';
import OlLayerTile from 'ol/layer/Tile';
import OlLayerVector from 'ol/layer/Vector';
import OlSourceOSM from 'ol/source/OSM';
import OlSourceVector from 'ol/source/Vector';
import OlStyleCircle from 'ol/style/Circle';
import OlStyleFill from 'ol/style/Fill';
import OlStyleIcon from 'ol/style/Icon';
import OlStyleImage from 'ol/style/Image';
import OlStyleRegularShape from 'ol/style/RegularShape';
import OlStyleStroke from 'ol/style/Stroke';
import OlStyleStyle from 'ol/style/Style';
import OlStyleText from 'ol/style/Text';

import { MapFishPrintV2VectorSerializer } from '../../src/serializer/MapFishPrintV2VectorSerializer';

describe('MapFishPrintV2VectorSerializer', () => {
  let serializer: MapFishPrintV2VectorSerializer;

  // const featureCollection = {
  //   type: 'FeatureCollection',
  //   features: [{
  //     type: 'Feature',
  //     geometry: {
  //       type: 'GeometryCollection',
  //       geometries: []
  //     },
  //     properties: null
  //   }, {
  //     type: 'Feature',
  //     geometry: {
  //       type: 'LineString',
  //       coordinates: [
  //         [829441.483329503, 6708996.211118049],
  //         [829451.0379580386, 6708925.745732599],
  //         [829485.6734864804, 6708956.798275339],
  //         [829447.4549723378, 6708967.547232443],
  //         [829485.6734864804, 6708986.656489514],
  //         [829439.0946723691, 6708998.599775183]
  //       ]
  //     },
  //     properties: null
  //   }, {
  //     type: 'Feature',
  //     geometry: {
  //       type: 'LineString',
  //       coordinates: [
  //         [829496.422443583, 6709002.182760884],
  //         [829525.08632919, 6708930.523046866],
  //         [829543.0012576942, 6709003.377089451]
  //       ]
  //     },
  //     properties: null
  //   }, {
  //     type: 'Feature',
  //     geometry: {
  //       type: 'LineString',
  //       coordinates: [
  //         [829564.4991718995, 6709005.765746585],
  //         [829572.8594718681, 6708942.466332536],
  //         [829600.3290289082, 6708971.130218143],
  //         [829570.4708147342, 6708979.490518112],
  //         [829603.912014609, 6709004.571418018],
  //         [829563.3048433325, 6709006.960075151]
  //       ]
  //     },
  //     properties: null
  //   }, {
  //     type: 'Feature',
  //     geometry: {
  //       type: 'Point',
  //       coordinates: [829410.4307867622, 6709027.2636607895]
  //     },
  //     properties: null
  //   }, {
  //     type: 'Feature',
  //     geometry: {
  //       type: 'Point',
  //       coordinates: [829617.0496288455, 6709058.316203531]
  //     },
  //     properties: null
  //   }, {
  //     type: 'Feature',
  //     geometry: {
  //       type: 'Point',
  //       coordinates: [829441.483329503, 6708733.458833319]
  //     },
  //     properties: null
  //   }, {
  //     type: 'Feature',
  //     geometry: {
  //       type: 'Point',
  //       coordinates: [829666.0171000907, 6708754.9567475235]
  //     },
  //     properties: null
  //   }, {
  //     type: 'Feature',
  //     geometry: {
  //       type: 'Polygon',
  //       coordinates: [
  //         [
  //           [829437.9003438022, 6708897.081846992],
  //           [829628.9929145151, 6708925.745732599],
  //           [829632.3676430384, 6708903.0225605415],
  //           [829646.9078430195, 6708805.118547336],
  //           [829453.4266151725, 6708777.648990296],
  //           [829437.9003438022, 6708897.081846992]
  //         ]
  //       ]
  //     },
  //     properties: null
  //   }, {
  //     type: 'Feature',
  //     geometry: {
  //       type: 'GeometryCollection',
  //       geometries: []
  //     },
  //     properties: null
  //   }]
  // };

  beforeEach(() => {
    serializer = new MapFishPrintV2VectorSerializer();
  });

  it('is defined', () => {
    expect(MapFishPrintV2VectorSerializer).not.toBeUndefined();
  });

  it('checks if the given layer can be serialized with it', () => {
    const layer = new OlLayerTile({
      source: new OlSourceOSM()
    });

    const serialized = serializer.serialize(layer, {}, 1909);

    expect(serialized).toBeUndefined();
  });

  // TODO add test for labeled geometry
  it('serializes a layer with an Vector source', () => {
    const style = new OlStyleStyle({
      image: new OlStyleCircle({
        radius: 5,
        fill: new OlStyleFill({
          color: '#000'
        }),
        stroke: new OlStyleStroke({
          color: '#808080'
        })
      }),
      fill: new OlStyleFill({
        color: 'rgba(255, 255, 255, 0.6)'
      }),
      stroke: new OlStyleStroke({
        color: '#319FD3',
        width: 1
      }),
      text: new OlStyleText({
        font: '12px Calibri,sans-serif',
        fill: new OlStyleFill({
          color: '#000'
        }),
        stroke: new OlStyleStroke({
          color: '#fff',
          width: 3
        })
      })
    });
    const pointFeature1 = new OlFeature({
      geometry: new OlGeomPoint(
        [829410.4307867622, 6709027.2636607895]
      ),
    });
    const pointFeature2 = new OlFeature({
      geometry: new OlGeomPoint(
        [829499.4307867622, 6709097.2636607895]
      ),
    });
    const lineFeature = new OlFeature({
      geometry: new OlGeomLineString([
        [829496.422443583, 6709002.182760884],
        [829525.08632919, 6708930.523046866],
        [829543.0012576942, 6709003.377089451]
      ])
    });
    const polygonFeature = new OlFeature({
      geometry: new OlGeomPolygon([[
        [829437.9003438022, 6708897.081846992],
        [829628.9929145151, 6708925.745732599],
        [829632.3676430384, 6708903.0225605415],
        [829646.9078430195, 6708805.118547336],
        [829453.4266151725, 6708777.648990296],
        [829437.9003438022, 6708897.081846992]
      ]])
    });

    const features: OlFeature<Geometry>[] = [
      pointFeature1,
      pointFeature2,
      lineFeature,
      polygonFeature
    ];

    const source = new OlSourceVector({
      features
    });
    const layerName = 'Vector Layer';
    const layer = new OlLayerVector({
      source: source,
      style: style,
      name: layerName
    } as any);

    const serialized = serializer.serialize(layer, {}, 1909);

    expect(serialized).toEqual({
      type: 'Vector',
      styles: {
        // Point
        0: {
          strokeColor: '#808080',
          strokeOpacity: 1,
          fillColor: '#000000',
          fillOpacity: 1,
          pointRadius: 5,
          rotation: 0,
          graphicName: 'circle'
        },
        // LineString
        1: {
          strokeColor: '#319fd3',
          strokeOpacity: 1,
          strokeWidth: 1
        },
        // Polygon
        2: {
          strokeColor: '#319fd3',
          strokeOpacity: 1,
          strokeWidth: 1,
          fillColor: '#ffffff',
          fillOpacity: 0.6
        }
      },
      styleProperty: '_style',
      geoJson: {
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          properties: {
            _style: 0
          },
          geometry: {
            type: 'Point',
            coordinates: pointFeature1?.getGeometry()?.getCoordinates()
          }
        }, {
          type: 'Feature',
          properties: {
            _style: 0
          },
          geometry: {
            type: 'Point',
            coordinates: pointFeature2?.getGeometry()?.getCoordinates()
          }
        }, {
          type: 'Feature',
          properties: {
            _style: 1
          },
          geometry: {
            type: 'LineString',
            coordinates: lineFeature?.getGeometry()?.getCoordinates()
          }
        }, {
          type: 'Feature',
          properties: {
            _style: 2
          },
          geometry: {
            type: 'Polygon',
            coordinates: polygonFeature?.getGeometry()?.getCoordinates()
          }
        }]
      },
      name: layerName,
      opacity: 1
    });
  });

  it('serializes one feature per style if a feature has multiple styles', () => {
    const feature = new OlFeature({
      geometry: new OlGeomLineString([[0, 0], [1, 1]]),
      name: 'road'
    });
    const point = new OlFeature({
      geometry: new OlGeomPoint([0, 0])
    });
    feature.setId('road-1');
    feature.setStyle([
      new OlStyleStyle({ stroke: new OlStyleStroke({ color: '#000', width: 6 }) }),
      new OlStyleStyle({ stroke: new OlStyleStroke({ color: '#ff0', width: 2 }) })
    ]);
    const layer = new OlLayerVector({
      source: new OlSourceVector({
        features: [feature, point]
      })
    });

    const serialized: any = serializer.serialize(layer, {}, 1909);
    const serializedFeatures = serialized.geoJson.features;

    expect(serializedFeatures.length).toEqual(3);
    expect(serializedFeatures[0].properties).toEqual({ name: 'road', _style: 0 });
    expect(serializedFeatures[1].properties).toEqual({ name: 'road', _style: 1 });
    expect(serializedFeatures[0].id).toEqual('road-1');
    expect(serializedFeatures[1]).not.toHaveProperty('id');
    expect(serializedFeatures[1].geometry).toEqual(serializedFeatures[0].geometry);
    expect(serializedFeatures[2].properties).toEqual({ _style: 2 });
    expect(serialized.styles[0].strokeColor).toEqual('#000000');
    expect(serialized.styles[1].strokeColor).toEqual('#ffff00');
  });

  it('keeps properties and id of circle features', () => {
    const feature = new OlFeature({
      geometry: new OlGeomCircle([0, 0], 10),
      kind: 'special'
    });
    feature.setId('circle-1');
    const layer = new OlLayerVector({
      source: new OlSourceVector({
        features: [feature]
      }),
      style: f => new OlStyleStyle({
        fill: new OlStyleFill({ color: f.get('kind') === 'special' ? '#f0f' : '#ccc' })
      })
    });

    const serialized: any = serializer.serialize(layer, {}, 1909);
    const serializedFeature = serialized.geoJson.features[0];

    expect(serializedFeature.id).toEqual('circle-1');
    expect(serializedFeature.geometry.type).toEqual('Polygon');
    expect(serializedFeature.properties).toEqual({
      kind: 'special',
      _style: 0
    });
    expect(serialized.styles[0].fillColor).toEqual('#ff00ff');
  });

  describe('#writeStyle', () => {
    const cases: [string, string, OlStyleStyle, Record<string, unknown>][] = [
      ['named colors', 'Polygon', new OlStyleStyle({
        fill: new OlStyleFill({ color: 'red' }),
        stroke: new OlStyleStroke({ color: 'blue', width: 2 })
      }), {
        strokeColor: '#0000ff', strokeOpacity: 1, strokeWidth: 2, fillColor: '#ff0000', fillOpacity: 1
      }],
      ['short hex colors', 'Polygon', new OlStyleStyle({
        fill: new OlStyleFill({ color: '#f00' }),
        stroke: new OlStyleStroke({ color: '#0F0' })
      }), {
        strokeColor: '#00ff00', strokeOpacity: 1, fillColor: '#ff0000', fillOpacity: 1
      }],
      ['hex color and line dash', 'LineString', new OlStyleStyle({
        stroke: new OlStyleStroke({ color: '#FF0000', width: 3, lineDash: [4, 2], lineCap: 'square' })
      }), {
        strokeColor: '#ff0000', strokeOpacity: 1, strokeWidth: 3, strokeLinecap: 'square', strokeDashstyle: [4, 2]
      }],
      ['rgb() and rgba() colors', 'MultiPolygon', new OlStyleStyle({
        fill: new OlStyleFill({ color: 'rgb(10, 20, 30)' }),
        stroke: new OlStyleStroke({ color: 'rgba(1,2,3,0.25)' })
      }), {
        strokeColor: '#010203', strokeOpacity: 0.25, fillColor: '#0a141e', fillOpacity: 1
      }],
      ['circle', 'Point', new OlStyleStyle({
        image: new OlStyleCircle({
          radius: 7,
          fill: new OlStyleFill({ color: 'rgba(255,0,0,0.5)' }),
          stroke: new OlStyleStroke({ color: '#00f', width: 2, lineDash: [1, 2] })
        })
      }), {
        strokeColor: '#0000ff', strokeOpacity: 1, strokeWidth: 2, strokeDashstyle: [1, 2],
        fillColor: '#ff0000', fillOpacity: 0.5, pointRadius: 7, rotation: 0, graphicName: 'circle'
      }],
      ['regular shape', 'MultiPoint', new OlStyleStyle({
        image: new OlStyleRegularShape({
          points: 4,
          radius: 9,
          angle: Math.PI / 4,
          fill: new OlStyleFill({ color: 'yellow' }),
          stroke: new OlStyleStroke({ color: 'black' })
        })
      }), {
        strokeColor: '#000000', strokeOpacity: 1, fillColor: '#ffff00', fillOpacity: 1,
        pointRadius: 9, rotation: 0, graphicName: 'square'
      }],
      ['star', 'Point', new OlStyleStyle({
        image: new OlStyleRegularShape({
          points: 5, radius: 9, radius2: 4, fill: new OlStyleFill({ color: '#123456' })
        })
      }), {
        fillColor: '#123456', fillOpacity: 1, pointRadius: 9, rotation: 0, graphicName: 'star'
      }],
      ['icon', 'Point', new OlStyleStyle({
        image: new OlStyleIcon({ src: 'https://example.com/icon.png', size: [32, 32], opacity: 0.8, rotation: 0.5 })
      }), {
        externalGraphic: 'https://example.com/icon.png', graphicWidth: 32, graphicHeight: 32,
        rotation: 0.5, graphicName: 'circle'
      }],
      ['text-only point label', 'Point', new OlStyleStyle({
        text: new OlStyleText({
          text: 'Label',
          font: 'italic bold 12px Arial, sans-serif',
          fill: new OlStyleFill({ color: 'rgba(0,0,0,0.7)' })
        })
      }), {
        graphicName: 'circle', label: 'Label', fontFamily: 'Arial,sans-serif', fontSize: '12px',
        fontWeight: 'bold', fontStyle: 'italic', fontColor: '#000000', fontOpacity: 0.7
      }],
      ['text-only polygon label', 'Polygon', new OlStyleStyle({
        text: new OlStyleText({ text: 'P', fill: new OlStyleFill({ color: '#abc' }) })
      }), {
        label: 'P', fontColor: '#aabbcc', fontOpacity: 1
      }],
      ['empty style', 'Polygon', new OlStyleStyle({}), {}],
      ['unsupported geometry type', 'GeometryCollection', new OlStyleStyle({
        stroke: new OlStyleStroke({ color: 'red' })
      }), {}]
    ];

    it('serializes array colors', () => {
      const polygonStyle = new OlStyleStyle({
        fill: new OlStyleFill({ color: [255, 0, 0, 0.5] }),
        stroke: new OlStyleStroke({ color: [0, 128, 0], width: 2 }),
        text: new OlStyleText({ text: 'A', fill: new OlStyleFill({ color: [0, 0, 255, 0.25] }) })
      });
      const pointStyle = new OlStyleStyle({
        image: new OlStyleCircle({
          radius: 5,
          fill: new OlStyleFill({ color: [10.4, 20.6, 30, 0.8] }),
          stroke: new OlStyleStroke({ color: [1, 2, 3, 1] })
        })
      });

      expect(serializer.writeStyle(polygonStyle, 'Polygon')).toEqual(expect.objectContaining({
        fillColor: '#ff0000',
        strokeColor: '#008000',
        strokeWidth: 2,
        fontColor: '#0000ff',
        fontOpacity: 0.25
      }));
      expect(serializer.writeStyle(pointStyle, 'Point')).toEqual({
        strokeColor: '#010203', strokeOpacity: 1, fillColor: '#0a151e', fillOpacity: 0.8,
        pointRadius: 5, rotation: 0, graphicName: 'circle'
      });
    });

    it('does not fail on non-color fills', () => {
      const pattern = { src: 'https://example.com/pattern.png' };
      const style = new OlStyleStyle({
        fill: new OlStyleFill({ color: pattern as any })
      });

      expect(() => serializer.writeStyle(style, 'Polygon')).not.toThrow();
    });

    it('does not fail on unsupported image styles', () => {
      class CustomImage extends OlStyleImage {}
      const style = new OlStyleStyle({
        image: new CustomImage({
          opacity: 1, rotateWithView: false, rotation: 0, scale: 1, displacement: [0, 0], declutterMode: 'none'
        })
      });

      expect(() => serializer.writeStyle(style, 'Point')).not.toThrow();
    });

    it.each(cases)('keeps the output for %s', (_name, geomType, style, expected) => {
      const serialized = serializer.writeStyle(style, geomType);
      expect(serialized).toEqual(expected);
      expect(JSON.stringify(serialized)).toEqual(JSON.stringify(expected));
    });
  });
});
