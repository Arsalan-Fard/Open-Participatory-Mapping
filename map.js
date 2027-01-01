// map.js: the map, and the menus of the bar that change it: Map (the map layers, and the
// points of interest it shows) and Search.

// Makes a map style out of picture tiles (small square images of the map).
function pictureStyle(tiles, attribution) {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',   // the letters of our texts
    sources: {
      tiles: { type: 'raster', tiles: [tiles], tileSize: 256, maxzoom: 19, attribution: attribution }
    },
    layers: [
      { id: 'tiles', type: 'raster', source: 'tiles' }
    ]
  };
}

// The map layers the user can choose from. Each one has a button in the menu,
// called name + '-button'. Streets is a ready-made style from OpenFreeMap.
// Light starts as the same style and gets its own colours below, like those of Google Maps.
// OSM default and Satellite are pictures; Satellite gets the POIs of Streets on top.
var styles = {
  osm: pictureStyle(
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    '&copy; OpenStreetMap contributors'),
  satellite: pictureStyle(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    'Imagery &copy; Esri, Maxar, Earthstar Geographics'),
  streets: 'https://tiles.openfreemap.org/styles/bright',
  light: 'https://tiles.openfreemap.org/styles/bright'
};

// The colours of the Light layer. A style is a long list of small layers (parks, water,
// each kind of road...). Each line here says: the layers whose name contains this word
// get this colour, or are hidden. A later line wins over an earlier one.
var lightColours = [
  ['background', '#f5f3f3'],          // the ground
  ['landuse', '#f5f3f3'],
  ['landuse-commercial', '#f9f0df'],  // shopping areas, pale yellow
  ['landuse-industrial', '#efedee'],
  ['landuse-school', '#efedee'],
  ['landuse-hospital', '#fce8e5'],    // pale pink
  ['landuse-cemetery', '#c4f1d7'],
  ['park', '#c4f1d7'],                // green
  ['landcover-wood', '#c4f1d7'],
  ['landcover-grass', '#c4f1d7'],
  ['water', '#90daee'],               // blue
  ['building', '#efedee'],
  ['aeroway', '#e4e9ed'],
  ['tunnel', '#e4e9ed'],              // roads, grey blue
  ['highway', '#d8e0e6'],
  ['bridge', '#d8e0e6'],
  ['road_', '#d8e0e6'],
  ['path', '#e4e9ed'],
  ['railway', '#d3d9de'],
  ['casing', '#aeb8c1'],              // the thin outline of the roads, a darker grey
  ['path-casing', '#f5f3f3'],
  ['hatching', 'hide'],               // the small strokes across the railways
  ['label', '#3c4043'],               // names of places
  ['poi', '#5f6368'],
  ['highway-name', '#5f6b76'],        // names of streets
  ['water_name', '#2889a3'],          // names of rivers and lakes
  ['waterway_line_label', '#2889a3']
];

// Gives the layers of a style the colours of the list above.
function recolour(style) {
  for (var i = 0; i < style.layers.length; i++) {
    var layer = style.layers[i];

    for (var j = 0; j < lightColours.length; j++) {
      var word = lightColours[j][0];
      var colour = lightColours[j][1];
      if (!layer.id.includes(word)) continue;

      if (colour === 'hide') {
        layer.layout = layer.layout || {};
        layer.layout.visibility = 'none';
      } else if (layer.type === 'symbol') {
        layer.paint = layer.paint || {};
        layer.paint['text-color'] = colour;
      } else {
        // The colour property is called background-color, fill-color or line-color
        layer.paint = layer.paint || {};
        layer.paint[layer.type + '-color'] = colour;
        if (layer.type === 'fill') layer.paint['fill-outline-color'] = colour;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// POIs (points of interest): shops, schools, bus stops...
// ---------------------------------------------------------------------------

// The Streets style already draws the POIs, each kind with its own icon, in four layers.
// We keep these layers and only choose which POIs they show. We add one layer of our own,
// for the bus stops (see 'Bus stops' further below).
// The number is the zoom from which a layer shows (the POI slider moves it, see updatePois).
// The map data gives each POI a rank: 1 is the most important POI of its neighbourhood.
// So the important ones come first.
var poiLayers = {
  poi_transit: 14,   // train stations and airports
  poi_r1: 14,        // rank 1 to 6 (the style says 15: with the slider as it starts, they show from 13)
  poi_r7: 16,        // rank 7 to 19
  poi_r20: 17,       // all the others
  bus_stops: 16      // our own layer: bus stops come late, as on Google Maps
};

// The rule of each of these layers for the POIs it shows, as the style wrote it
var poiRules = {};

// The groups of POIs the user can switch on and off, with the kinds of POI in each one.
// The checkbox of a group in the menu is called 'poi-' + name.
var poiGroups = {
  transport: ['railway', 'bus', 'entrance', 'harbor', 'bicycle_rental', 'fuel'],
  food:      ['restaurant', 'cafe', 'fast_food', 'bar', 'beer', 'ice_cream'],
  shops:     ['shop', 'clothing_store', 'grocery', 'bakery', 'butcher', 'alcohol_shop', 'hairdresser', 'laundry', 'music', 'bicycle', 'car', 'bookshop'],
  education: ['school', 'college', 'library'],
  health:    ['hospital', 'pharmacy', 'doctors', 'dentist', 'veterinary'],
  culture:   ['attraction', 'museum', 'art_gallery', 'theatre', 'cinema', 'castle', 'monument', 'place_of_worship', 'zoo'],
  parks:     ['park', 'garden', 'playground', 'pitch', 'stadium', 'swimming', 'golf', 'dog_park', 'picnic_site'],
  services:  ['town_hall', 'post', 'police', 'fire_station', 'bank', 'toilets', 'drinking_water', 'lodging', 'parking']
};

// How the map finds the kind of a POI. The map data calls it 'class'. Three finer kinds
// ('subclass') are filed in the wrong place for us, so they get a kind of their own.
// Kinds that are in no group, like 'hidden' or waste baskets, are never shown.
var poiKind = ['match', ['get', 'subclass'],
  'books', 'bookshop',       // bookshops are filed under library
  'post_box', 'hidden',      // post boxes are filed under post
  'artwork', 'hidden',       // statues and murals are filed under art_gallery
  ['get', 'class']];

// Satellite is only pictures. It borrows what it needs to draw POIs from the Streets
// style: the icons, the letters, the map data and the four POI layers.
function borrowPois(from, to) {
  to.sprite = from.sprite;
  to.glyphs = from.glyphs;
  to.sources.openmaptiles = from.sources.openmaptiles;

  for (var i = 0; i < from.layers.length; i++) {
    if (from.layers[i].id in poiLayers) {
      var layer = JSON.parse(JSON.stringify(from.layers[i]));   // a copy, so Streets keeps its own
      layer.paint = { 'text-color': '#ffffff', 'text-halo-color': '#000000', 'text-halo-width': 1 };
      to.layers.push(layer);
    }
  }
}

// The POIs whose icon in the style is a full blue square: they look much bigger than the
// round icons of the other POIs, so they are drawn small like the bus stops.
var bluePois = [
  'railway', 'railway_light', 'railway_metro', 'harbor', 'ferry',
  'entrance', 'fuel', 'car', 'parking', 'parking_garage',
  'airport', 'airfield', 'heliport', 'aerialway'
];

// Gets the POI layers of a style ready. A new style starts from zero,
// so this is done again each time a layer is shown.
function preparePois() {
  addBusStops();   // our own layer for the bus stops (see further below)

  for (var id in poiLayers) {
    if (!map.getLayer(id)) continue;   // OSM default has no POI layers

    poiRules[id] = map.getFilter(id);
    map.setLayoutProperty(id, 'text-optional', true);   // a name that has no room is left out, its icon stays

    // Full blue squares (stations, harbors, parking...) are drawn small, like the bus stops,
    // and grow a little when zoomed in.
    if (id === 'poi_r1' || id === 'poi_r7' || id === 'poi_r20') {
      map.setLayoutProperty(id, 'icon-size', [
        'interpolate', ['linear'], ['zoom'],
        15, ['match', ['get', 'class'], bluePois, 0.5, 1],
        18, ['match', ['get', 'class'], bluePois, 0.65, 1]
      ]);
    } else if (id === 'poi_transit') {
      map.setLayoutProperty(id, 'icon-size', ['interpolate', ['linear'], ['zoom'], 15, 0.5, 18, 0.65]);
    }
  }
  addFarLayers();   // copies of the POI layers, for zoom 13 to 14 (see further below)
  updatePois();
  loadFarPois();
}

// Shows the POIs the user asked for in the menu: which groups, and how many.
function updatePois() {
  // The kinds of all the groups that are ticked
  var kinds = [];
  for (var name in poiGroups) {
    if (document.getElementById('poi-' + name).checked) {
      kinds = kinds.concat(poiGroups[name]);
    }
  }

  // How many: the slider says how many zooms sooner than the style the POIs show.
  // Sooner means more POIs on the screen; a number below zero means later, so fewer.
  var sooner = Number(document.getElementById('poi-amount').value);

  for (var id in poiLayers) {
    if (!map.getLayer(id)) continue;

    // A POI must pass the rule of the style AND be of a ticked kind
    var rule = ['all', poiRules[id], ['in', poiKind, ['literal', kinds]]];
    map.setFilter(id, rule);
    map.setFilter(id + '-far', rule);

    // The zoom from which these POIs show. Below zoom 14 the map data has no POIs: there
    // the copy of the layer shows them, but not below zoom 13 (see 'POIs from zoom 13 to 14').
    var start = poiLayers[id] - sooner;
    map.setLayerZoomRange(id, Math.max(start, 14), 24);
    map.setLayerZoomRange(id + '-far', Math.min(Math.max(start, farZoom), 14), 14);
  }
}

// ---------------------------------------------------------------------------
// The map
// ---------------------------------------------------------------------------

// The map. It starts empty: its place and its layer come from the open project (see project.js).
var map = new maplibregl.Map({
  container: 'map',
  center: [2.3522, 48.8566],   // Paris: longitude, latitude
  zoom: 13,
  attributionControl: false    // the credit line is added just below (see bar.js)
});
addCredit(map);

// Each time a layer has loaded, get its POIs ready
map.on('style.load', preparePois);

// The Streets style writes the numbers of the big roads (like D 128) in small signs.
// We don't want them: the layers of these signs (their names have 'shield') are hidden.
function hideRoadNumbers() {
  var layers = map.getStyle().layers;
  for (var i = 0; i < layers.length; i++) {
    if (layers[i].id.indexOf('shield') !== -1) {
      map.setLayoutProperty(layers[i].id, 'visibility', 'none');
    }
  }
}
map.on('style.load', hideRoadNumbers);

// ---------------------------------------------------------------------------
// Bus stops
// ---------------------------------------------------------------------------

// The style draws the bus stops as big blue signs with their names, in poi_transit and in
// the rank layers, and before the other POIs: in a city they hide everything else. Here
// they are taken out of the layers of the style and get a layer of
// their own, drawn as on Google Maps: a small gray icon of ours (images/bus-stop.png),
// their name only when zoomed in close, and under the other POIs, so that they give way.

var busIcon = null;   // our bus-stop icon, once downloaded

map.loadImage('images/bus-stop.png').then(function (answer) {
  busIcon = answer.data;
  // Our layer may already be there, waiting for it. (map.style: the map may have no layer
  // yet, while the Streets style is still coming; addBusStops gives it the icon then.)
  if (map.style && map.getLayer('bus_stops')) addBusIcon(map);
});

// Gives our icon to a map: the map on the screen, or the second map of the export.
// A map forgets the icons we gave it each time it gets a new layer, so this is done each time.
function addBusIcon(someMap) {
  if (busIcon && !someMap.hasImage('bus-stop')) {
    // The picture has 4 pixels for each pixel of the screen, so it stays sharp on paper
    someMap.addImage('bus-stop', busIcon, { pixelRatio: 4 });
  }
}

// Takes the bus stops out of the POI layers of the style and adds our layer for them.
function addBusStops() {
  if (!map.getLayer('poi_transit')) return;   // OSM default has no POI layers

  addBusIcon(map);

  var styleLayers = ['poi_transit', 'poi_r1', 'poi_r7', 'poi_r20'];
  for (var i = 0; i < styleLayers.length; i++) {
    var id = styleLayers[i];
    map.setFilter(id, ['all', map.getFilter(id), ['!=', ['get', 'class'], 'bus']]);
  }

  map.addLayer({
    id: 'bus_stops',
    type: 'symbol',
    source: 'openmaptiles',
    'source-layer': 'poi',
    filter: ['==', ['get', 'class'], 'bus'],
    layout: {
      'icon-image': 'bus-stop',
      'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.75, 18, 1],   // smaller when zoomed out
      'text-field': ['step', ['zoom'], '', 17, ['get', 'name']],          // no name before zoom 17
      'text-font': ['Noto Sans Regular'],
      'text-size': 11,
      'text-anchor': 'left',
      'text-offset': [0.9, 0]
    },
    paint: { 'text-color': '#70757a', 'text-halo-color': '#ffffff', 'text-halo-width': 1 }
  }, 'poi_r20');   // under the POI layers of the style: the map places the upper layers first
}

// ---------------------------------------------------------------------------
// POIs from zoom 13 to 14
// ---------------------------------------------------------------------------

// The map data comes in square tiles, made for each zoom. Only the tiles of zoom 14
// have all the POIs: the tiles of zoom 13 only have the train stations.
// So from zoom 13 to 14, the page downloads the tiles of zoom 14 of the view itself,
// takes the POIs out of them, and draws them with copies of the four POI layers.
// (Below zoom 13 it would be too many tiles to download.)

var farZoom = 13;       // from this zoom on, POIs can be shown
var tileAddress = '';   // where the tiles are, like https://.../{z}/{x}/{y}.pbf (see the end of this file)
var farTiles = {};      // the POIs of each tile downloaded so far: 'x/y' -> list of POIs
var tilesInView = [];   // the tiles of zoom 14 that the view covers, as 'x/y'

// Adds a copy of each POI layer, with the downloaded POIs as its data.
// A copy has the name of its POI layer with '-far' at the end.
function addFarLayers() {
  if (!map.getLayer('poi_r1')) return;   // OSM default has no POI layers

  map.addSource('far-pois', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });

  var layers = map.getStyle().layers;   // getStyle gives copies: changing them changes nothing yet
  for (var i = 0; i < layers.length; i++) {
    var name = layers[i].id;
    if (name in poiLayers) {
      var copy = layers[i];
      copy.id = name + '-far';
      copy.source = 'far-pois';
      delete copy['source-layer'];   // a GeoJSON source has no layers inside
      map.addLayer(copy, name);      // placed just under the POI layer it copies
    }
  }
}

// Finds the tiles of zoom 14 that the view covers, downloads the ones not downloaded yet,
// and shows their POIs. It runs each time the map has moved.
function loadFarPois() {
  // Not before the address of the tiles and the two libraries are here (the map has its
  // layer by then), and not with a layer that has no POIs (OSM default)
  if (tileAddress === '' || !window.VectorTile || !map.getSource('far-pois')) return;
  if (map.getZoom() < farZoom || map.getZoom() >= 14) return;   // at 14 the map has the POIs itself

  // At zoom 14 the world is 16384 tiles wide and high (2 to the power 14).
  // MercatorCoordinate gives a place on the map of the world as x and y from 0 to 1.
  var bounds = map.getBounds();
  var topLeft = maplibregl.MercatorCoordinate.fromLngLat(bounds.getNorthWest());
  var bottomRight = maplibregl.MercatorCoordinate.fromLngLat(bounds.getSouthEast());

  tilesInView = [];
  for (var x = Math.floor(topLeft.x * 16384); x <= Math.floor(bottomRight.x * 16384); x++) {
    for (var y = Math.floor(topLeft.y * 16384); y <= Math.floor(bottomRight.y * 16384); y++) {
      tilesInView.push(x + '/' + y);
      if (!farTiles[x + '/' + y]) downloadTile(x, y);
    }
  }
  showFarPois();
}
map.on('moveend', loadFarPois);

// Downloads one tile of zoom 14 and keeps its POIs in farTiles.
function downloadTile(x, y) {
  var name = x + '/' + y;
  farTiles[name] = [];   // empty for now, so it is not downloaded twice

  var address = tileAddress.replace('{z}', 14).replace('{x}', x).replace('{y}', y);
  fetch(address)
    .then(function (answer) { return answer.arrayBuffer(); })
    .then(function (data) {
      // VectorTile reads the tile. Its layer 'poi' has the POIs.
      var layer = new VectorTile(new Pbf(data)).layers.poi;
      var pois = [];

      for (var i = 0; layer && i < layer.length; i++) {
        var poi = layer.feature(i);

        // A tile also has the POIs just outside its edges, and the tile next to it has them
        // too. Only the POIs inside the tile are kept, so none is drawn twice.
        // Inside a tile, x and y go from 0 to layer.extent (4096).
        var point = poi.loadGeometry()[0][0];
        if (point.x < 0 || point.y < 0 || point.x >= layer.extent || point.y >= layer.extent) continue;

        // Between zoom 13 and 14 only two POI layers can show, even with the slider at Many:
        // poi_r1, the most important POIs of a tile (rank 1 to 6), and poi_transit, the
        // stations and airports. Bus stops come later. Only these POIs are kept: a tile of
        // a big city has thousands of POIs, and the map would get slow.
        var kind = poi.properties.class;
        var transit = kind === 'rail' || kind === 'airport';
        if (kind === 'bus' || (poi.properties.rank > 6 && !transit)) continue;

        pois.push(poi.toGeoJSON(x, y, 14));   // as GeoJSON: with longitude and latitude
      }
      farTiles[name] = pois;
      showFarPois();
    })
    .catch(function () {
      delete farTiles[name];   // it failed: it is tried again the next time the map moves
    });
}

// Gives the copies of the POI layers the POIs of the tiles in view.
function showFarPois() {
  var source = map.getSource('far-pois');
  if (!source) return;   // the layer was changed meanwhile

  var pois = [];
  for (var i = 0; i < tilesInView.length; i++) {
    pois = pois.concat(farTiles[tilesInView[i]] || []);
  }
  source.setData({ type: 'FeatureCollection', features: pois });
}

var layerName = 'light';   // the layer on the screen now: a new map starts with Light

// Shows one layer. name is one of the names in styles, or 'image' for the uploaded image.
function showLayer(name) {
  layerName = name;

  if (styles[name]) {
    // diff: false loads the whole style again, so 'style.load' above always happens
    map.setStyle(styles[name], { diff: false });
  }

  // OSM default has its POIs painted in, and an image has none: the POIs of the menu are off there
  document.getElementById('pois').disabled = (name === 'osm' || name === 'image');

  // An image covers the map, so nothing can be drawn on it
  document.getElementById('tools-button').disabled = (name === 'image');
  if (name === 'image') chooseTool(null);

  // The uploaded image covers our map, so it is only shown when chosen
  document.getElementById('picture').style.display = name === 'image' ? 'block' : 'none';

  // Mark the chosen button in the menu
  for (var layer in styles) {
    document.getElementById(layer + '-button').classList.toggle('chosen', layer === name);
  }
  document.getElementById('upload-button').classList.toggle('chosen', name === 'image');
}

// Shows the image file the user picked, in place of the map.
function showImage(input) {
  var file = input.files[0];
  if (!file) return;

  document.getElementById('picture').src = URL.createObjectURL(file);
  showLayer('image');

  input.value = '';   // so the same file can be picked again later
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

// Looks for the place typed in the search box and moves the map there.
// Nominatim is the free search service of OpenStreetMap.
function searchPlace() {
  var text = document.getElementById('search-input').value;
  var message = document.getElementById('search-message');
  message.textContent = 'Searching...';

  fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(text))
    .then(function (answer) { return answer.json(); })
    .then(function (places) {
      if (places.length === 0) {
        message.textContent = 'No place found.';
        return;
      }

      // The answer gives the box around the place: south, north, west, east
      var box = places[0].boundingbox.map(Number);
      map.fitBounds([[box[2], box[0]], [box[3], box[1]]], { duration: 0, maxZoom: 16 });

      message.textContent = places[0].display_name;
    })
    .catch(function () {
      message.textContent = 'The search did not work. Check the internet connection.';
    });
}

// ---------------------------------------------------------------------------
// The Streets style
// ---------------------------------------------------------------------------

// Light is a copy of the Streets style with its own colours, and Satellite borrows its POIs
// from it, so that style is downloaded here. Until then Light shows as Streets.
// If the download fails, Streets and Light can't be shown: show OSM default instead.
fetch(styles.streets)
  .then(function (answer) { return answer.json(); })
  .then(function (style) {
    borrowPois(style, styles.satellite);
    styles.streets = style;
    styles.light = JSON.parse(JSON.stringify(style));   // a copy, so Streets keeps its colours
    recolour(styles.light);

    // Show it again, now with its POIs, or with its colours
    if (layerName === 'satellite' || layerName === 'light') showLayer(layerName);

    // Where the tiles of the map data are, for the POIs from zoom 13 to 14
    fetch(style.sources.openmaptiles.url)
      .then(function (answer) { return answer.json(); })
      .then(function (about) {
        tileAddress = about.tiles[0];
        loadFarPois();
      });
  })
  .catch(function () {
    if (layerName === 'streets' || layerName === 'light') showLayer('osm');
  });
