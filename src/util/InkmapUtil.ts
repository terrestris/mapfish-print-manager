import { equals } from 'ol/array';
import { getCenter, getHeight, getWidth } from 'ol/extent';
import type { Extent } from 'ol/extent';
import OlLayer from 'ol/layer/Layer';
import VectorTileLayer from 'ol/layer/VectorTile';
import { toLonLat } from 'ol/proj';
import type Projection from 'ol/proj/Projection';
import { toSize } from 'ol/size';
import Style, { createDefaultStyle } from 'ol/style/Style';
import { createXYZ, extentFromProjection } from 'ol/tilegrid';

export { isVectorTilePrintLayer } from './isVectorTilePrintLayer';

interface MapboxSource {
  type: string;
  url?: string;
  tiles?: string[];
}

interface MapboxLayer {
  id: string;
  type: string;
  source?: string;
  layout?: { visibility?: string };
}

interface MapboxStyle {
  version: number;
  sources: Record<string, MapboxSource>;
  layers: MapboxLayer[];
  sprite?: string | { id: string; url: string }[];
  glyphs?: string;
}

export interface InheritedMapboxStyle {
  style?: unknown;
  styleUrl?: string;
}

export interface RasterPrintOptions {
  extent: Extent;
  projection: Projection;
  resolution: number;
  dpi: number;
  signal?: AbortSignal;
  inheritedStyle?: InheritedMapboxStyle;
}

export interface MapFishImageLayer {
  type: 'image';
  baseURL: string;
  extent: Extent;
  imageFormat: 'image/png';
  opacity: number;
  name: string;
}

const absoluteUrl = (url: string, base: string): string =>
  new URL(url, base).href.replace(/%7B/gi, '{').replace(/%7D/gi, '}');

/** Split multi-source styles into consecutive source runs, preserving their drawing order. */
export const createMapboxPrintLayers = async (
  layer: OlLayer, signal?: AbortSignal, inherited?: InheritedMapboxStyle
) => {
  const mapLibreOptions = layer.get('mapLibreOptions');
  const liveStyle = layer.get('mapbox-style');
  // An ancestor URL describes its style, not an independently styled child.
  const styleInput = mapLibreOptions?.style ?? layer.get('printStyleUrl') ??
    (liveStyle != null ? liveStyle : inherited?.styleUrl ?? inherited?.style);
  const base = typeof styleInput === 'string' ? absoluteUrl(styleInput, window.location.href) : window.location.href;
  let style: MapboxStyle;
  if (typeof styleInput === 'string') {
    const response = await fetch(base, { signal });
    if (!response.ok) {
      throw new Error('Could not load the vector tile style');
    }
    style = await response.json();
  } else {
    style = structuredClone(styleInput);
  }
  if (!style?.sources || !Array.isArray(style.layers)) {
    throw new Error('No supported Mapbox style available');
  }

  const sourceFilter: string | undefined = mapLibreOptions ? undefined : layer.get('mapbox-source');
  const layerFilter: string[] | undefined = mapLibreOptions ? undefined : layer.get('mapbox-layers');
  const groups: { source: string; layers: MapboxLayer[] }[] = [];
  // apply() keeps the full style on the map/group, but marks each child with its subset.
  // Its background is already handled separately; do not add it to every vector run.
  const backgrounds = style.layers.filter(item => item.type === 'background' &&
    item.layout?.visibility !== 'none' && (!layerFilter || layerFilter.includes(item.id)));
  for (const item of style.layers) {
    if (item.type === 'background' || item.layout?.visibility === 'none' ||
      (sourceFilter && item.source !== sourceFilter) ||
        (layerFilter && !layerFilter.includes(item.id))) {
      continue;
    }
    if (!item.source || style.sources[item.source]?.type !== 'vector') {
      throw new Error('The Mapbox style contains a non-vector source or unsupported layer');
    }
    const previous = groups[groups.length - 1];
    if (previous?.source === item.source) {
      previous.layers.push(item);
    } else {
      groups.push({
        source: item.source,
        layers: [item]
      });
    }
  }
  if (!groups.length) {
    throw new Error('The Mapbox style contains no printable vector tile layers');
  }

  const sprite = typeof style.sprite === 'string' ? absoluteUrl(style.sprite, base) :
    style.sprite?.map(item => ({
      ...item,
      url: absoluteUrl(item.url, base)
    }));
  const glyphs = style.glyphs ? absoluteUrl(style.glyphs, base) : undefined;
  return groups.map((group, index) => {
    const source = style.sources[group.source];
    return {
      type: 'VectorTile',
      opacity: 1,
      style: {
        ...style,
        sprite,
        glyphs,
        sources: {
          [group.source]: {
            ...source,
            url: source.url ? absoluteUrl(source.url, base) : undefined,
            tiles: source.tiles?.map(url => absoluteUrl(url, base))
          }
        },
        layers: [...(index === 0 ? backgrounds : []), ...group.layers]
      }
    };
  });
};

const blobToDataUrl = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

const abortable = async <T>(promise: Promise<T>, signal: AbortSignal): Promise<T> => {
  let abort!: () => void;
  try {
    return await new Promise<T>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) {
        abort();
      }
      promise.then(resolve, reject);
    });
  } finally {
    signal.removeEventListener('abort', abort);
  }
};

const createNativePrintLayer = async (layer: VectorTileLayer, projection: Projection) => {
  const source = layer.getSource();
  const url = source?.getUrls()?.[0];
  if (!source || !url || source.getProjection()?.getCode() !== projection.getCode()) {
    throw new Error('A vector tile URL in the print projection is required');
  }
  const grid = source.getTileGrid()!;
  // Inkmap reconstructs VectorTileSource with OL's 512px default and these zoom fallbacks.
  const defaultGrid = createXYZ({
    extent: extentFromProjection(projection),
    minZoom: grid.getMinZoom() || 0,
    maxZoom: grid.getMaxZoom() || 14,
    tileSize: 512
  });
  if (!equals(grid.getExtent() ?? [], defaultGrid.getExtent()!) ||
      !equals(grid.getResolutions(), defaultGrid.getResolutions())) {
    throw new Error('Unsupported vector tile grid');
  }
  for (let z = grid.getMinZoom(); z <= grid.getMaxZoom(); z++) {
    if (!equals(grid.getOrigin(z), defaultGrid.getOrigin(z)) ||
        !equals(toSize(grid.getTileSize(z)), toSize(defaultGrid.getTileSize(z)))) {
      throw new Error('Unsupported vector tile grid');
    }
  }
  const olStyle = layer.getStyle();
  if (olStyle === null) {
    throw new Error('Native vector tile layers without a layer style are not supported for printing');
  }
  let style;
  if (olStyle && olStyle !== createDefaultStyle) {
    if (typeof olStyle !== 'function' && !(olStyle instanceof Style) &&
        !(Array.isArray(olStyle) && olStyle.every(item => item instanceof Style))) {
      throw new Error('Flat vector tile styles are not supported for printing');
    }
    const { default: OpenLayersParser } = await import('geostyler-openlayers-parser');
    const parsed = await new OpenLayersParser().readStyle(olStyle);
    if (!parsed.output || parsed.errors?.length || parsed.unsupportedProperties) {
      throw new Error('The vector tile style cannot be converted for printing');
    }
    style = parsed.output;
  }
  return {
    type: 'VectorTile',
    opacity: 1,
    url: absoluteUrl(url, window.location.href),
    style,
    minZoom: grid.getMinZoom(),
    maxZoom: grid.getMaxZoom(),
    declutter: !!layer.getDeclutter()
  };
};

/** Own the complete Inkmap job lifecycle, including IDs announced after cancellation. */
const renderInkmapJob = async (
  spec: Parameters<typeof import('../renderer/inkmap.js')['queuePrint']>[0],
  signal: AbortSignal
): Promise<Blob> => {
  const {
    queuePrint, getJobStatus, cancelJob
  } = await import('../renderer/inkmap.js');
  signal.throwIfAborted();
  const queuedJob = queuePrint(spec);
  // The main await handles rejection; this branch only cleans up a late ID.
  void queuedJob.then(id => {
    if (signal.aborted) {
      cancelJob(id);
    }
  }, () => undefined);
  const jobId = await abortable(queuedJob, signal);
  let subscription: ReturnType<ReturnType<typeof getJobStatus>['subscribe']> | undefined;
  try {
    const image = new Promise<Blob>((resolve, reject) => {
      subscription = getJobStatus(jobId).subscribe({
        next: status => {
          if (status.errors?.length || status.status === 'canceled') {
            reject(new Error('Inkmap could not render the complete layer'));
          } else if (status.status === 'finished') {
            if (status.imageBlob) {
              resolve(status.imageBlob);
            } else {
              reject(new Error('Inkmap finished without an image'));
            }
          }
        },
        error: reject,
        complete: () => reject(new Error('Inkmap finished without an image'))
      });
    });
    return await abortable(image, signal);
  } finally {
    subscription?.unsubscribe();
    cancelJob(jobId);
  }
};

export const rasterizeVectorTileLayer = async (
  layer: OlLayer,
  options: RasterPrintOptions
): Promise<MapFishImageLayer> => {
  const {
    extent, projection, resolution, dpi
  } = options;
  // Bound resource loading and rendering, including services which never answer.
  const signal = AbortSignal.any([options.signal ?? new AbortController().signal, AbortSignal.timeout(60000)]);
  signal.throwIfAborted();
  const objectUrls: string[] = [];
  try {
    let layers: Record<string, unknown>[];
    if (layer.get('mapLibreOptions') || layer.get('mapbox-style') || layer.get('printStyleUrl') ||
        options.inheritedStyle) {
      // The manager supplies inherited metadata only for Mapbox-marked children.
      const groups = await createMapboxPrintLayers(layer, signal, options.inheritedStyle);
      layers = groups.map(group => {
        const styleUrl = URL.createObjectURL(new Blob([JSON.stringify(group.style)], { type: 'application/json' }));
        objectUrls.push(styleUrl);
        return {
          type: group.type,
          opacity: group.opacity,
          styleUrl
        };
      });
    } else if (layer instanceof VectorTileLayer) {
      layers = [await createNativePrintLayer(layer, projection)];
    } else {
      throw new Error('Unsupported vector tile layer');
    }

    const width = Math.ceil(getWidth(extent) / resolution);
    const height = Math.ceil(getHeight(extent) / resolution);
    if (!Number.isFinite(width * height) || width < 1 || height < 1 || width * height > 64000000) {
      throw new Error('The vector tile print image is too large');
    }
    // Expand by less than one pixel rather than stretching an image with rounded dimensions.
    const center = getCenter(extent);
    const imageExtent = [
      center[0] - width * resolution / 2, center[1] - height * resolution / 2,
      center[0] + width * resolution / 2, center[1] + height * resolution / 2
    ];
    const blob = await renderInkmapJob({
      layers,
      size: [width, height, 'px'],
      center: toLonLat(center, projection),
      projection: projection.getCode(),
      scale: resolution * dpi * projection.getMetersPerUnit()! / 0.0254,
      dpi,
      attributions: false,
      northArrow: false,
      scaleBar: false
    }, signal);
    const baseURL = await blobToDataUrl(blob);
    signal.throwIfAborted();
    return {
      type: 'image',
      baseURL,
      extent: imageExtent,
      imageFormat: 'image/png',
      opacity: layer.getOpacity(),
      name: layer.get('name') || 'Vector tiles'
    };
  } finally {
    objectUrls.forEach(url => URL.revokeObjectURL(url));
  }
};
