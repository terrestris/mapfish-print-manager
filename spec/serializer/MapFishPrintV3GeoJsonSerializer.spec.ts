import OlFeature from 'ol/Feature';
import { Geometry } from 'ol/geom';
import OlGeomCircle from 'ol/geom/Circle';
import OlGeomLineString from 'ol/geom/LineString';
import OlGeomPoint from 'ol/geom/Point';
import OlGeomPolygon from 'ol/geom/Polygon';
import OlLayerImage from 'ol/layer/Image';
import OlLayerVector from 'ol/layer/Vector';
import OlSourceImageWMS from 'ol/source/ImageWMS';
import OlSourceVector from 'ol/source/Vector';
import OlStyleCircle from 'ol/style/Circle';
import OlStyleFill from 'ol/style/Fill';
import OlStyleIcon from 'ol/style/Icon';
import OlStyleImage from 'ol/style/Image';
import OlStyleRegularShape from 'ol/style/RegularShape';
import OlStyleStroke from 'ol/style/Stroke';
import OlStyleStyle from 'ol/style/Style';
import OlStyleText from 'ol/style/Text';

import { MapFishPrintV3GeoJsonSerializer } from '../../src/serializer/MapFishPrintV3GeoJsonSerializer';

describe('MapFishPrintV3GeoJsonSerializer', () => {
  let serializer: MapFishPrintV3GeoJsonSerializer;

  beforeEach(() => {
    serializer = new MapFishPrintV3GeoJsonSerializer();
  });

  it('is defined', () => {
    expect(MapFishPrintV3GeoJsonSerializer).not.toBeUndefined();
  });

  it('checks if the given layer can be serialized with it', () => {
    const layer = new OlLayerImage({
      source: new OlSourceImageWMS()
    });

    const serialized = serializer.serialize(layer, {}, 1909);

    expect(serialized).toBeUndefined();
  });

  it('serializes a layer with a Vector source (no features)', () => {
    const layer = new OlLayerVector({
      source: new OlSourceVector()
    });

    const serializedSimple = serializer.serialize(layer, null, 1909);

    expect(serializedSimple).toEqual({
      geoJson: {
        type: 'FeatureCollection',
        features: []
      },
      name: layer.get('name') || 'Vector Layer',
      opacity: layer.getOpacity(),
      style: {},
      type: 'geojson',
      failOnError: false,
      renderAsSvg: false
    });
  });

  it('serializes a layer with a Vector source (including features)', () => {
    const features: OlFeature<Geometry>[] = [
      new OlFeature({
        geometry: new OlGeomPoint([0, 0])
      }),
      new OlFeature({
        geometry: new OlGeomLineString([
          [0, 0],
          [1, 1]
        ])
      }),
      new OlFeature({
        geometry: new OlGeomPolygon([
          [
            [0, 0],
            [1, 1],
            [0, 0]
          ]
        ])
      })
    ];

    const layer = new OlLayerVector({
      source: new OlSourceVector({
        features
      })
    });

    const serializedSimple = serializer.serialize(layer, null, 1909);

    expect(serializedSimple).toEqual({
      geoJson: {
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [0, 0]
          },
          properties: {
            _style: 0
          }
        }, {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [[0, 0], [1, 1]]
          },
          properties: {
            _style: 1
          }
        }, {
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [[[0, 0], [1, 1], [0, 0]]]
          },
          properties: {
            _style: 2
          }
        }]
      },
      name: layer.get('name') || 'Vector Layer',
      opacity: layer.getOpacity(),
      style: {
        0: {
          fillColor: '#ffffff',
          fillOpacity: 0.4,
          graphicName: 'circle',
          pointRadius: 5,
          rotation: 0,
          strokeColor: '#3399cc',
          strokeOpacity: 1,
          strokeWidth: 1.25,
          version: 2,
        },
        1: {
          strokeColor: '#3399cc',
          strokeOpacity: 1,
          strokeWidth: 1.25,
        },
        2: {
          fillColor: '#ffffff',
          fillOpacity: 0.4,
          strokeColor: '#3399cc',
          strokeOpacity: 1,
          strokeWidth: 1.25,
        }
      },
      type: 'geojson',
      failOnError: false,
      renderAsSvg: false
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
    expect(serialized.style[0].strokeColor).toEqual('#000000');
    expect(serialized.style[1].strokeColor).toEqual('#ffff00');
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
    expect(serialized.style[0].fillColor).toEqual('#ff00ff');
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
        strokeColor: '#ff0000', strokeOpacity: 1, strokeWidth: 3, strokeLinecap: 'square', strokeDashstyle: '4 2'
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
        version: 2, strokeColor: '#0000ff', strokeOpacity: 1, strokeWidth: 2, strokeDashstyle: '1 2',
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
        version: 2, strokeColor: '#000000', strokeOpacity: 1, fillColor: '#ffff00', fillOpacity: 1,
        pointRadius: 9, rotation: 0, graphicName: 'circle'
      }],
      ['icon', 'Point', new OlStyleStyle({
        image: new OlStyleIcon({ src: 'https://example.com/icon.png', size: [32, 32], opacity: 0.8, rotation: 0.5 })
      }), {
        version: 2, externalGraphic: 'https://example.com/icon.png', graphicWidth: 32, graphicHeight: 32,
        rotation: 0.5, graphicName: 'circle'
      }],
      ['text-only point label', 'Point', new OlStyleStyle({
        text: new OlStyleText({
          text: 'Label',
          font: 'italic bold 12px Arial, sans-serif',
          fill: new OlStyleFill({ color: 'rgba(0,0,0,0.7)' })
        })
      }), {
        version: 2, strokeOpacity: 0, fillOpacity: 0, graphicOpacity: 0, graphicName: 'circle', label: 'Label',
        fontFamily: 'Arial,sans-serif', fontSize: '12px', fontWeight: 'bold', fontStyle: 'italic',
        fontColor: '#000000', fontOpacity: 0.7
      }],
      ['text-only polygon label', 'Polygon', new OlStyleStyle({
        text: new OlStyleText({ text: 'P', fill: new OlStyleFill({ color: '#abc' }) })
      }), {
        strokeOpacity: 0, fillOpacity: 0, label: 'P', fontColor: '#aabbcc', fontOpacity: 1, graphicOpacity: 0
      }],
      ['text-only line label', 'LineString', new OlStyleStyle({
        text: new OlStyleText({ text: 'L' })
      }), {
        strokeOpacity: 0, label: 'L', fontColor: '#333333', fontOpacity: 1, fillOpacity: 0, graphicOpacity: 0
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
        version: 2, strokeColor: '#010203', strokeOpacity: 1, fillColor: '#0a151e', fillOpacity: 0.8,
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

    it('keeps fill and stroke of labeled polygons', () => {
      const style = new OlStyleStyle({
        fill: new OlStyleFill({ color: 'rgba(0,0,255,0.5)' }),
        stroke: new OlStyleStroke({ color: '#f00', width: 4 }),
        text: new OlStyleText({ text: 'A' })
      });
      const fillOnly = new OlStyleStyle({
        fill: new OlStyleFill({ color: '#00f' }),
        text: new OlStyleText({ text: 'A' })
      });

      expect(serializer.writeStyle(style, 'Polygon')).toEqual(expect.objectContaining({
        strokeColor: '#ff0000',
        strokeOpacity: 1,
        fillColor: '#0000ff',
        fillOpacity: 0.5,
        graphicOpacity: 0
      }));
      expect(serializer.writeStyle(fillOnly, 'Polygon')).toEqual(expect.objectContaining({
        strokeOpacity: 0,
        fillOpacity: 1,
        graphicOpacity: 0
      }));
    });

    it('keeps the graphic of labeled points', () => {
      const circle = new OlStyleStyle({
        image: new OlStyleCircle({
          radius: 5,
          fill: new OlStyleFill({ color: 'green' }),
          stroke: new OlStyleStroke({ color: 'black' })
        }),
        text: new OlStyleText({ text: 'A' })
      });
      const icon = new OlStyleStyle({
        image: new OlStyleIcon({ src: 'https://example.com/icon.png', size: [32, 32] }),
        text: new OlStyleText({ text: 'A' })
      });

      const serializedCircle = serializer.writeStyle(circle, 'Point');
      expect(serializedCircle).toEqual(expect.objectContaining({
        strokeOpacity: 1,
        fillOpacity: 1,
        pointRadius: 5
      }));
      expect(serializedCircle).not.toHaveProperty('graphicOpacity');

      const serializedIcon = serializer.writeStyle(icon, 'Point');
      expect(serializedIcon).toEqual(expect.objectContaining({
        strokeOpacity: 0,
        fillOpacity: 0,
        externalGraphic: 'https://example.com/icon.png'
      }));
      expect(serializedIcon).not.toHaveProperty('graphicOpacity');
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
