import _get from 'lodash/get';
import _isArray from 'lodash/isArray';
import _isNil from 'lodash/isNil';

import { getCenter } from 'ol/extent';
import OlLayer from 'ol/layer/Layer';
import queryString from 'query-string';
import URL from 'url-parse';

import scales from '../config/scales';

import MapFishPrintV3GeoJsonSerializer from '../serializer/MapFishPrintV3GeoJsonSerializer';
import MapFishPrintV3OSMSerializer from '../serializer/MapFishPrintV3OSMSerializer';
import MapFishPrintV3StamenSerializer from '../serializer/MapFishPrintV3StamenSerializer';
import MapFishPrintV3TiledWMSSerializer from '../serializer/MapFishPrintV3TiledWMSSerializer';
import MapFishPrintV3WMSSerializer from '../serializer/MapFishPrintV3WMSSerializer';
import MapFishPrintV3WMTSSerializer from '../serializer/MapFishPrintV3WMTSSerializer';
import MapFishPrintV3XYZSerializer from '../serializer/MapFishPrintV3XYZSerializer';

import Logger from '../util/Logger';
import Shared from '../util/Shared';

import BaseMapFishPrintManager, { BaseMapFishPrintManagerOpts } from './BaseMapFishPrintManager';

export interface V3CustomMapParams {
  areaOfInterest?: any;
  bbox?: [number];
  center?: number[];
  dpi?: number;
  dpiSensitiveStyle?: boolean;
  height?: number;
  layers?: [OlLayer];
  longitudeFirst?: boolean;
  projection?: string;
  rotation?: number;
  scale?: number;
  useAdjustBounds?: boolean;
  useNearestScale?: boolean;
  width?: number;
  zoomToFeatures?: boolean;
}

export type MapFishPrintV3ManagerOpts = BaseMapFishPrintManagerOpts & {
  /**
   * Custom parameters which can be additionally set on map to determine its
   * special handling while printing.
   *
   * Note: Properties of \{V3CustomMapParams\} marked as default will be handled by the manager itself
   * and don't need to be explicitly provided as customized params (s.
   * https://github.com/terrestris/mapfish-print-manager/blob/master/src/manager/MapFishPrintV3Manager.js#L416)
   *
   * Please refer to http://mapfish.github.io/mapfish-print-doc/attributes.html#!map
   * for further details.
   */
  customMapParams?: V3CustomMapParams;
  /**
   * Name of a print attribute (as configured in the print app's
   * `config.yaml`) to fill with the attributions of the printed layers'
   * sources. The attributions are de-duplicated, converted to plain text and
   * joined with ` | `. If not set (default), no attributions are sent.
   */
  attributionAttribute?: string;
};

/**
 * The MapFishPrintV3Manager.
 *
 * @class
 */
export class MapFishPrintV3Manager extends BaseMapFishPrintManager {

  /**
   * The capabilities endpoint of the print service.
   */
  static APPS_JSON_ENDPOINT = 'apps.json';

  /**
   * The capabilities endpoint of the print service.
   */
  static CAPABILITIES_JSON_ENDPOINT = 'capabilities.json';

  protected _customMapParams: V3CustomMapParams = {};

  protected attributionAttribute?: string;

  /**
   * The supported print applications by the print service.
   */
  protected _printApps: string[] = [];

  /**
   * The currently selected print application.
   */
  protected _printApp?: string;

  /**
   * ID of currently started print job. Will be used while polling will be
   * performed.
   */
  protected _printJobReference: string | null = null;

  /**
   * The constructor
   */
  constructor(opts: MapFishPrintV3ManagerOpts) {
    super(opts);

    this._customMapParams = opts?.customMapParams ?? {};
    this.attributionAttribute = opts?.attributionAttribute;

    if (!this.serializers || this.serializers.length === 0) {
      this.serializers = [
        new MapFishPrintV3GeoJsonSerializer(),
        new MapFishPrintV3OSMSerializer(),
        new MapFishPrintV3TiledWMSSerializer(),
        new MapFishPrintV3WMSSerializer(),
        new MapFishPrintV3WMTSSerializer(),
        new MapFishPrintV3XYZSerializer(),
        new MapFishPrintV3StamenSerializer()
      ];
    }
  }

  /**
   * Initializes the manager.
   */
  async init(): Promise<void> {
    if (this.url && !this.capabilities) {
      const printApps = await this.loadPrintApps();
      this.setPrintApps(printApps);
      const defaultPrintApp = this.getPrintApps()[0];
      await this.setPrintApp(defaultPrintApp);
    } else if (!this.url && this.capabilities) {
      this.initManager(this.capabilities);
    }
  }

  /**
   * @param forceDownload
   */
  async print(forceDownload: boolean) {
    if (!(this.isInitiated())) {
      Logger.warn('The manager hasn\'t been initiated yet. Please call init() first.');
      return;
    }

    const payload = this.getPrintPayload();
    const createPrintJobUrl = `${this.url}${this.getPrintApp()}/report.${this.getOutputFormat()}`;
    const printResponse = await fetch(createPrintJobUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...this.headers
      },
      credentials: this.credentialsMode,
      body: JSON.stringify(payload)
    });

    this.validateResponse(printResponse);

    const printResponseJson = await printResponse.json();

    const {
      ref,
      statusURL
    } = printResponseJson;

    const basePath = this.getBasePath();
    const fullStatusUrl = Shared.sanitizeUrl(basePath + statusURL);
    this._printJobReference = ref;

    try {
      const statusResponseJson = await this.pollUntilDone(fullStatusUrl, 1000, this.timeout);

      const status = statusResponseJson.status;

      if (status === 'finished') {
        const fullDownloadUrl = Shared.sanitizeUrl(basePath + statusResponseJson.downloadURL);

        if (forceDownload) {
          this.download(fullDownloadUrl);
        } else {
          return fullDownloadUrl;
        }
      }

      if (status === 'error') {
        throw new Error(`There was an error executing the job: ${statusResponseJson.error}`);
      }

      if (status === 'cancelled') {
        throw new Error('The job was cancelled.');
      }
    } finally {
      this._printJobReference = null;
    }
  }

  /**
   * Cancels current print job by id.
   *
   * @param id Print id to cancel.
   */
  async cancelPrint(id: string): Promise<void> {
    if (!id) {
      return;
    }

    const cancelPrintJobUrl = `${this.url}cancel/${id}`;

    const cancelPrintResponse = await fetch(cancelPrintJobUrl, {
      method: 'DELETE',
      headers: {
        ...this.headers
      },
      credentials: this.credentialsMode
    });

    this.validateResponse(cancelPrintResponse);
  }

  /**
   * Returns all supported print applications.
   *
   * @return The supported print applications.
   */
  getPrintApps() {
    return this._printApps;
  }

  /**
   * Sets the supported print applications.
   *
   * @param printApps The supported print applications to set.
   */
  setPrintApps(printApps: string[]) {
    this._printApps = printApps;
  }

  /**
   * Returns the currently selected print application.
   *
   * @return The currently selected print application.
   */
  getPrintApp() {
    return this._printApp;
  }

  /**
   * Set custom map parmeters
   * @param params The parameters to set
   */
  setCustomMapParams(params: V3CustomMapParams) {
    this._customMapParams = params;
  }

  /**
   * Append (partial) map parameters
   * @param params The parameters to append
   */
  appendCustomMapParams(params: Partial<V3CustomMapParams>) {
    if (_isNil(this._customMapParams)) {
      this.setCustomMapParams(params);
      return;
    }
    this._customMapParams = {
      ...this._customMapParams,
      ...params
    };
  }

  /**
   * Returns the currently set custom map parameters
   */
  getCustomMapParams() {
    return this._customMapParams;
  }

  /**
   * Resets the currently set custom map parameters to an emtpy object
   */
  clearCustomMapParams() {
    this._customMapParams = {};
  }

  /**
   * Sets the layout to use. Updates the print extent accordingly.
   *
   * @param name The name of the layout to use.
   */
  setLayout(name: string) {
    const layout = this.getLayouts().find(l => l.name === name);

    if (!layout) {
      Logger.warn(`No layout named '${name}' found.`);
      return;
    }

    this._layout = layout;

    const mapAttribute = this.getAttributeByName('map');

    this._dpis = _get(mapAttribute, 'clientInfo.dpiSuggestions');
    // set some defaults if not provided via capabilities
    if (!this._dpis) {
      this._dpis = [72, 150];
    }
    this.setDpi(this.getDpis()[0]);

    this.setPrintMapSize({
      width: _get(mapAttribute, 'clientInfo.width'),
      height: _get(mapAttribute, 'clientInfo.height')
    });

    this.updatePrintExtent();

    this.dispatch('change:layout', layout);
  }

  /**
   * Sets the print application to use.
   * For each print app the appropriate capabilities will be load and the
   * manager will be initialized afterwards.
   *
   * @param printAppName The name of the application to use.
   */
  setPrintApp = async (printAppName: string) => {
    const printApps = this.getPrintApps();
    const printApp = _isArray(printApps) ? this.getPrintApps().find(pa => pa === printAppName) : undefined;

    if (!printApp) {
      Logger.warn(`No print application named '${printAppName}' found.`);
      return;
    }

    this._printApp = printApp;

    this.dispatch('change:app', printApp);

    // reinit print manager with capabilities from set app
    const appCapabilities = await this.loadAppCapabilities(printApp);

    this.initManager(appCapabilities);
  };

  getPrintJobReference() {
    return this._printJobReference;
  }

  /**
   * @param capabilities
   */
  protected initManager(capabilities: any) {
    this.capabilities = capabilities;

    this._layouts = capabilities.layouts;
    this._outputFormats = capabilities.formats;

    this.setLayout(this.getLayouts()[0].name);
    this.setOutputFormat(this.getOutputFormats()[0]);

    // mapfish3 doesn't provide scales via capabilities, so we get them from
    // initialized manager if set or set some most common used values here
    // manually as fallback
    if (this.customPrintScales && this.customPrintScales.length > 0) {
      this._scales = this.customPrintScales;
    } else {
      this._scales = scales;
    }
    this.setScale(this.getClosestScaleToFitMap());

    this.initPrintExtentLayer();
    this.initPrintExtentFeature();
    this.initTransformInteraction();

    this._initiated = true;

    return this.isInitiated();
  }

  /**
   * Returns attribute value contained in currently chosen layout by its name.
   *
   * @param attributeName The attribute name (key) to be searched.
   *
   * @return Obtained attribute value.
   */
  protected getAttributeByName(attributeName: string) {
    const layoutName = this.getLayout()?.name;

    if (!layoutName) {
      return;
    }

    const layout = this.getLayoutByName(layoutName);
    const layoutAttributes = layout?.attributes;
    return layoutAttributes?.find((layoutAttribute: any) => {
      return layoutAttribute.name === attributeName;
    });
  }

  /**
   * Returns an object containing configuration for layout based on its name
   *
   * @param layoutName Layout name.
   *
   * @return Layout configuration object.
   */
  protected getLayoutByName(layoutName: string) {
    const layouts = this.getLayouts();
    return layouts.find(layout => layout.name === layoutName);
  }

  /**
   * Returns all available print applications.
   *
   * @return Promise containing available print apps.
   */
  protected async loadPrintApps(): Promise<string[]> {
    const printAppResponse = await fetch(`${this.url}${MapFishPrintV3Manager.APPS_JSON_ENDPOINT}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...this.headers
      },
      credentials: this.credentialsMode
    });

    this.validateResponse(printAppResponse);
    return await printAppResponse.json();
  }

  /**
   * Loads the print capabilities from the provided remote source.
   */
  protected async loadAppCapabilities(printApp: string) {
    const capEndpoint = MapFishPrintV3Manager.CAPABILITIES_JSON_ENDPOINT;
    const url = `${this.url}${printApp}/${capEndpoint}`;

    const appCapabilitiesResponse = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...this.headers
      },
      credentials: this.credentialsMode
    });

    this.validateResponse(appCapabilitiesResponse);
    return await appCapabilitiesResponse.json();
  }

  /**
   * Determine the base path the application is running
   * @return The base host path
   */
  protected getBasePath() {
    if (!this.url) {
      return;
    }
    const baseUrlObj = new URL(this.url, undefined, queryString.parse);
    return `${baseUrlObj.protocol}//${baseUrlObj.host}${baseUrlObj.pathname}`;
  }

  protected async pollUntilDone(url: string, interval: number, timeout: number): Promise<any> {
    return this.poll(
      () => this.getStatus(url),
      responseJson => ['waiting', 'running'].includes(responseJson.status),
      interval,
      timeout
    );
  }

  protected async getStatus(url: string) {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        ...this.headers
      },
      credentials: this.credentialsMode
    });

    this.validateResponse(response);
    return await response.json();
  }

  protected async poll<T = any,>(fn: () => Promise<T>, fnCondition: (res?: T) => boolean,
    interval = 1000, timeout = 30000) {
    const start = Date.now();
    let result = await fn();

    while (fnCondition(result)) {
      if (timeout > 0 && Date.now() - start > timeout) {
        break;
      }

      await this.wait(interval);
      result = await fn();
    }

    return result;
  };

  protected async wait(interval: number) {
    return new Promise(resolve => {
      setTimeout(resolve, interval);
    });
  };

  /**
   * Collects the payload that is required for the print call to the print
   * servlet.
   *
   * @return The print payload.
   */
  protected getPrintPayload() {
    const mapView = this.map.getView();
    const mapProjection = mapView.getProjection();
    const mapLayers = Shared.getMapLayers(this.map);
    const extentFeatureGeometry = this._extentFeature?.getGeometry();
    const printedLayers: OlLayer[] = [];

    const serializedLayers = mapLayers
      .filter(this.filterPrintableLayer.bind(this))
      .reduce((acc: any[], layer) => {
        const serializedLayer = this.serializeLayer(layer);
        if (serializedLayer) {
          acc.push(serializedLayer);
          printedLayers.push(layer);
        }
        return acc;
      }, []).reverse();

    const serializedLegends = mapLayers
      .filter(this.filterPrintableLegend.bind(this))
      .reduce((acc: any[], layer) => {
        const serializedLegend = this.serializeLegend(layer);
        if (serializedLegend) {
          acc.push(serializedLegend);
        }
        return acc;
      }, []).reverse();

    return {
      layout: this.getLayout()?.name,
      attributes: {
        map: {
          center: getCenter(extentFeatureGeometry?.getExtent() || [0, 0, 0, 0]),
          dpi: this.getDpi(),
          layers: serializedLayers,
          projection: mapProjection.getCode(),
          rotation: this.calculateRotation() || 0,
          scale: this.getScale(),
          ...this._customMapParams
        },
        legend: {
          classes: serializedLegends
        },
        ...(this.attributionAttribute ? {
          [this.attributionAttribute]: this.getPrintAttributions(printedLayers)
        } : {}),
        ...this.customParams
      }
    };
  }

  /**
   * Collects the attributions of the sources of the given layers as plain
   * text. Duplicates are removed, HTML is stripped.
   *
   * @param layers The layers to collect the attributions for.
   *
   * @return The attributions joined with ` | `.
   */
  protected getPrintAttributions(layers: OlLayer[]): string {
    const view = this.map.getView();
    const printExtent = this._extentFeature?.getGeometry()?.getExtent();
    const attributions = new Set<string>();

    layers.forEach(layer => {
      try {
        const getAttributions = layer.getSource()?.getAttributions();
        if (!getAttributions) {
          return;
        }
        const viewStateAndExtent = view.getViewStateAndExtent();
        const result = getAttributions({
          ...viewStateAndExtent,
          extent: printExtent ?? viewStateAndExtent.extent,
          layerStatesArray: [layer.getLayerState()]
        });
        (Array.isArray(result) ? result : [result]).forEach(attribution => {
          const text = MapFishPrintV3Manager.htmlToText(attribution);
          if (text) {
            attributions.add(text);
          }
        });
      } catch (error) {
        Logger.warn('Could not determine the attributions of a layer: ', error);
      }
    });

    return Array.from(attributions).join(' | ');
  }

  /**
   * Converts an HTML string to plain text with normalized whitespace.
   *
   * @param html The HTML string.
   *
   * @return The plain text.
   */
  protected static htmlToText(html: unknown): string {
    if (typeof html !== 'string') {
      return '';
    }
    let text: string;
    if (typeof DOMParser !== 'undefined') {
      text = new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
    } else {
      text = html.replace(/<[^>]*>/g, '');
    }
    return text.replace(/\s+/g, ' ').trim();
  }
}

export default MapFishPrintV3Manager;
