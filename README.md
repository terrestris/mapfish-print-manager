[![Build Status](https://travis-ci.com/terrestris/mapfish-print-manager.svg?branch=master)](https://travis-ci.com/terrestris/mapfish-print-manager) 

# Mapfish Print Manager

An interface manager to easily communicate with the [MapFish Print](https://mapfish.github.io/mapfish-print-doc/#/overview)
servlet via an [OpenLayers](https://openlayers.org/) based webapplication.

# Installation

The current version requires OpenLayers >=10 and a browser application bundler:

```
npm i --save @terrestris/mapfish-print-manager
```

For version 6 one might use the manager in version 6:

```
npm i --save @terrestris/mapfish-print-manager@6
```

For version 4 one might use the manager in version 1:

```
npm i --save @terrestris/mapfish-print-manager@1
```

# Usage

```javascript
// Import the manager. If you're using MapFish in version 2, you might want to
// import the `MapFishPrintV2Manager` instead.
import { MapFishPrintV3Manager } from '@terrestris/mapfish-print-manager';

// Construct the manager with a remote print servlet and an `ol.Map` instance
// (required).
const printManager = new MapFishPrintV3Manager({
  url: 'https://10.10.10.10/print/',
  map: olMap
});

// Initialize the manager. It will return a resolved `Promise` as soon as the
// capabilities are loaded from the given ressource, e.g. https://10.10.10.10/print/info.json.
printManager.init()
  .then(() => {
    // Prepare the print layout via the extent feature on the map and/or the
    // usage of the setters like `printManager.setLayout()` and call
    // `printManager.print()` to create the print document.
  });
```

## Opt-in vector tile printing (MapFish Print v3)

We currently use a patched version of inkmap 2.0.0 to correctly draw labels.
Once inkmap supports that by nature, building custom inkmap can be removed
(the local patches and build tasks).

Set `rasterizeVectorTiles: true` on `MapFishPrintV3Manager` to render supported
vector tile layers as PNG image entries before the existing print POST. It is
disabled by default; classic serializers and synchronous `getPrintPayload()`
are unchanged. Call `print(forceDownload)` as usual (the download URL is returned
only when `forceDownload` is false).

```javascript
const printManager = new MapFishPrintV3Manager({
  map: olMap,
  url: 'https://print.example/print/',
  rasterizeVectorTiles: true,
  onRasterWarnings: names => console.warn('Omitted vector tile layers:', names)
});
// The callback can also be replaced after construction:
printManager.onRasterWarnings = names => showWarnings(names);
```

The callback receives an empty array at the start of each raster-enabled print,
then the names of layers omitted after raster failures (empty on success).
Failures are also logged; other printable layers are still submitted. Overlapping
raster-enabled `print()` calls reject until the current request completes.
`shutdownManager()` aborts in-progress raster preparation; existing server job
cancellation remains available via `cancelPrint(id)`.

Supported inputs:

* Native OpenLayers `VectorTileLayer` / `VectorTileSource`, with a public tile URL
  in the print projection and a default XYZ tile grid (512-pixel tiles, default
  projection extent, origins and resolutions; custom grids are unsupported).
  A mismatched source/print projection skips that vector tile layer. 
  Standard OpenLayers styles are converted through GeoStyler.
* OpenLayers layers styled with ol-mapbox-style: retain the original public style
  URL as the observable `printStyleUrl` property, especially for styles containing
  relative resource URLs. The `mapbox-style`, `mapbox-source` and `mapbox-layers`
  properties are respected.
* MapLibre wrapper layers exposing an observable `mapLibreOptions` property
  (`layer.set('mapLibreOptions', { style: publicStyleUrlOrObject })`). No specific
  MapLibre wrapper dependency is required. `mapLibreOptions.style` takes precedence
  over `printStyleUrl`, then the live `mapbox-style` object.

Only public, browser-accessible resources are supported. Live map instances,
custom loaders, bearer tokens and request headers are currently not forwarded to Inkmap.
Styles, tiles, sprites and glyphs must be CORS-accessible. Relative URLs resolve
against the style URL (or page URL for inline styles). Mapbox styles must contain
vector sources only, apart from background layers; consecutive source runs retain
their drawing order. Group visibility and effective opacity are respected for
rasterized layers.

The bundled renderer runs on the main thread without a service worker. Rendering
can stall the UI during CPU-heavy work, but does not continuously block the main
thread while asynchronous resources load. Rendering is sequential, limited to
60 seconds per layer and 64 million pixels per image; the timeout cannot interrupt
synchronous main-thread work until the event loop resumes. Large/high-DPI pages may omit vector
tiles. Output is raster, not editable vector data, and vector tile legends are
not generated. The MapFish server must support image layers with PNG data URLs.

## Licensing of the distributed package

Mapfish Print Manager's own sources remain MIT-licensed; see [LICENSE.md](LICENSE.md).
The distributed package also contains a modified Inkmap 2.0.0 renderer under
CeCILL-C (SPDX identifier `CECILL-C`). The package metadata therefore declares
`MIT AND CECILL-C`: both licenses apply to their respective components, not as
alternative licenses or as a relicensing of the manager's own sources.

The renderer distribution includes the original Inkmap license, third-party
notices, exact patches and readable modified source embedded in its source map.
Retain these materials when redistributing the renderer. Other external
dependencies retain their own licenses.

# Examples

Do you want to see the Mapfish Print Manager in action? There are two examples
showing how it works.

Start a locale instance for both MapFish Print version 2 and 3 by executing:

```
cd docker
docker-compose -f docker-compose.yml up --build
```

The print servlets are available under http://localhost:18083 (v2) and
http://localhost:18082/print (v3) now.

Install all needed dependencies and start the development server with

```
npm i
npm start
```

You can now try out the example applications:

* http://localhost:9000/print-manager-v2-example.html (v2)
* http://localhost:9000/print-manager-v3-example.html (v3)
