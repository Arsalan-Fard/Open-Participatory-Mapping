// results.js: the results of the open project: what was drawn on the photos of its printed sheet
// (see digitize.js) and in its workshop sessions (see workshop.js), and the data imported for it
// (see data.js), all together on the map. As in the old app (Low-Barrier Digital Participatory
// Mapping, resultsLayer.js), they are drawn as lines, stickers and texts, with a heat map of
// where the stickers and texts are: a density surface, or hexagons in the colour of their
// stickers. The areas of data are drawn below them all. The Data menu of the bar chooses which
// photos, sessions and data are gathered, and the Visualization menu how they are drawn.
// Walking reaches, and the pins and labels of paths, are not results (as in the old app).

// The photos, sessions and data of the open project (workshop.js fills the list). Each is
// { name, drawings, shown } with one of: 'picture' for a photo, the key of its picture;
// 'session' for a session, the session itself; 'data' for data, the data itself.
var inputs = [];

// How the results are drawn, kept in this browser for next time:
//  lines, stickers, areas, texts, heat: each is shown or not;
//  heatStyle: 'density' (a smooth surface) or 'hexagon';
//  radius, intensity: of the density; hexMetres: the width of a hexagon, flat side to flat side;
//  mix: a hexagon's colour is the average of its stickers' colours, weighted by how many of
//       each, instead of the colour most of them have;
//  colours: type -> the colour it is drawn in; hidden: the types switched off.
var view = Object.assign({
  lines: true, stickers: true, areas: true, texts: false, heat: true, heatStyle: 'density',
  radius: 28, intensity: 1, hexMetres: 150, mix: false, colours: {}, hidden: []
}, JSON.parse(localStorage.getItem('results') || '{}'));

// What the shown photos, sessions and data hold (see showResults)
var gathered = { lines: [], areas: [], texts: [], stickers: [], heat: [] };

// The types of stickers, lines and areas among them, in order: each is { type, shape, count,
// name }. A type is a colour and a shape ('#2f6fe0 triangle'): one colour in two shapes is two
// types. Lines are all of the shape 'line': a type of line is a colour ('#2f6fe0 line'); and so
// are areas ('#2f6fe0 area').
var types = [];

// ---------------------------------------------------------------------------
// Gathering
// ---------------------------------------------------------------------------

// Gathers the drawings of the shown photos, sessions and data, then fills the menus and the map
function showResults() {
  gathered = { lines: [], areas: [], texts: [], stickers: [], heat: [] };
  var found = {};    // type -> how many
  var dataOf = {};   // type -> the name of the data it comes from, if it is in the data's own colour

  for (var i = 0; i < inputs.length; i++) {
    if (!inputs[i].shown) continue;
    var drawings = inputs[i].drawings;

    for (var k = 0; k < drawings.length; k++) {
      var feature = drawings[k];
      var tool = feature.properties.tool;
      var place = feature.geometry.coordinates;
      var ownColour = inputs[i].data && feature.properties.colour === inputs[i].data.colour;

      if (tool === 'pen' || tool === 'path') {
        var lineType = feature.properties.colour + ' line';
        found[lineType] = (found[lineType] || 0) + 1;
        if (ownColour) dataOf[lineType] = inputs[i].name;
        gathered.lines.push(feature);
      } else if (tool === 'area') {
        var areaType = feature.properties.colour + ' area';
        found[areaType] = (found[areaType] || 0) + 1;
        if (ownColour) dataOf[areaType] = inputs[i].name;
        gathered.areas.push(feature);
      } else if (tool === 'text') {
        gathered.texts.push(feature);
        gathered.heat.push(pointOfType(place, ''));   // a text has no type: it is always shown
      } else if (tool === 'sticker') {
        var shape = feature.properties.shape || 'circle';   // stickers of old have no shape
        var type = feature.properties.colour + ' ' + shape;
        found[type] = (found[type] || 0) + 1;
        if (ownColour) dataOf[type] = inputs[i].name;
        var point = pointOfType(place, type);
        point.properties.shape = shape;
        gathered.stickers.push(point);
        gathered.heat.push(point);
      }
    }
  }

  // The types in order, each with a name by its colour and shape ('Blue triangle'), or the name
  // of its data. Two alike get a number, to tell them apart.
  types = [];
  var named = {};
  var keys = Object.keys(found).sort();
  for (var t = 0; t < keys.length; t++) {
    var parts = keys[t].split(' ');   // its colour, then its shape
    var name = dataOf[keys[t]] || colourName(parts[0]) + ' ' + parts[1];
    named[name] = (named[name] || 0) + 1;
    if (named[name] > 1) name = name + ' ' + named[name];
    types.push({ type: keys[t], shape: parts[1], count: found[keys[t]], name: name });
  }

  fillMenus();
  drawResults();
}

// A point, with the sticker type it is of
function pointOfType(place, type) {
  return { type: 'Feature', properties: { type: type }, geometry: { type: 'Point', coordinates: place } };
}

// Is this type shown? ('' for a text: always)
function typeShown(type) {
  return view.hidden.indexOf(type) < 0;
}

// The colour chosen for a type, else the colour it was drawn in (the start of its name)
function typeColour(type) {
  return view.colours[type] || type.split(' ')[0];
}

// A plain name for a colour, by its hue ('Yellow')
function colourName(colour) {
  var n = parseInt(colour.slice(1), 16);
  var r = (n >> 16) / 255;
  var g = ((n >> 8) & 255) / 255;
  var b = (n & 255) / 255;
  var max = Math.max(r, g, b);
  var min = Math.min(r, g, b);
  var light = (max + min) / 2;
  var chroma = max - min;
  if (chroma < 0.12) return light < 0.25 ? 'Black' : (light > 0.85 ? 'White' : 'Grey');
  var hue = (max === r) ? ((g - b) / chroma) % 6 : (max === g) ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  hue = (hue * 60 + 360) % 360;
  if (hue < 15 || hue >= 345) return light > 0.8 ? 'Pink' : 'Red';
  if (hue < 45) return light < 0.4 ? 'Brown' : 'Orange';
  if (hue < 70) return 'Yellow';
  if (hue < 165) return 'Green';
  if (hue < 195) return 'Turquoise';
  if (hue < 250) return 'Blue';
  if (hue < 290) return 'Purple';
  return 'Pink';
}

// ---------------------------------------------------------------------------
// On the map
// ---------------------------------------------------------------------------

// The layers of the results, from the bottom: areas, hexagons, lines, density, stickers, texts.
// They are added before the layers of the drawings (see the end of project.js), so what is
// drawn stays on top. A new map layer starts from zero, so they are added again each time.
var resultLayers = ['results-areas', 'results-hex', 'results-lines', 'results-heat', 'results-stickers', 'results-texts'];

function addResultLayers() {
  for (var i = 0; i < resultLayers.length; i++) {
    map.addSource(resultLayers[i], { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  }

  // Areas: see-through, in their colour, with a thin edge, so the map shows through them
  map.addLayer({
    id: 'results-areas', type: 'fill', source: 'results-areas',
    paint: {
      'fill-color': ['get', 'colour'],
      'fill-opacity': 0.4,
      'fill-outline-color': ['get', 'colour']
    }
  });

  // Hexagons: in the colour of their stickers, more opaque the more they hold
  map.addLayer({
    id: 'results-hex', type: 'fill', source: 'results-hex',
    paint: {
      'fill-color': ['get', 'colour'],
      'fill-opacity': ['get', 'opacity'],
      'fill-outline-color': 'rgba(255, 255, 255, 0.55)'
    }
  });

  // Lines: thin when far, thick when near
  map.addLayer({
    id: 'results-lines', type: 'line', source: 'results-lines',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['get', 'colour'],
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 16, 3.5, 22, 7],
      'line-opacity': 0.85
    }
  });

  // Density: from see-through, by light blue and yellow, to orange and violet where most are.
  // Its radius and intensity are set by drawResults.
  map.addLayer({
    id: 'results-heat', type: 'heatmap', source: 'results-heat',
    paint: {
      'heatmap-color': [
        'interpolate', ['linear'], ['heatmap-density'],
        0.00, 'rgba(16, 24, 48, 0)',
        0.20, 'rgb(147, 197, 253)',
        0.40, 'rgb(191, 219, 254)',
        0.60, 'rgb(253, 224, 71)',
        0.80, 'rgb(251, 146, 60)',
        1.00, 'rgb(217, 70, 239)'
      ],
      'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.85, 22, 0.7]
    }
  });

  // Stickers: in their shape, in the colour of their type (their pictures: see drawing.js)
  map.addLayer({
    id: 'results-stickers', type: 'symbol', source: 'results-stickers',
    layout: {
      'icon-image': ['concat', 'sticker-', ['get', 'shape'], '-', ['get', 'colour']],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.33, 16, 0.58, 22, 1],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true
    }
  });

  // Texts in their colour; a long text is written smaller
  map.addLayer({
    id: 'results-texts', type: 'symbol', source: 'results-texts',
    layout: {
      'text-field': ['get', 'text'],
      'text-font': ['Noto Sans Bold'],
      'text-size': ['step', ['length', ['get', 'text']], 18, 31, 15, 61, 13, 121, 11],
      'text-max-width': 15,
      'text-allow-overlap': true
    },
    paint: { 'text-color': ['get', 'colour'], 'text-halo-color': '#ffffff', 'text-halo-width': 2 }
  });

  drawResults();
}

// Puts the gathered results on the map, as the view draws them
function drawResults() {
  if (!map.getSource('results-hex')) return;   // the map has no style yet

  var stickers = [];
  var shown = [];   // the stickers of the types shown, for the hexagons
  for (var i = 0; i < gathered.stickers.length; i++) {
    var type = gathered.stickers[i].properties.type;
    if (!typeShown(type)) continue;
    shown.push(gathered.stickers[i]);
    stickers.push({
      type: 'Feature',
      properties: { shape: gathered.stickers[i].properties.shape, colour: typeColour(type) },
      geometry: gathered.stickers[i].geometry
    });
  }
  var heat = gathered.heat.filter(function (point) { return typeShown(point.properties.type); });
  var hexagon = (view.heatStyle === 'hexagon');

  // The lines of the types shown, in the colour of their type
  var lines = [];
  for (var k = 0; k < gathered.lines.length; k++) {
    var lineType = gathered.lines[k].properties.colour + ' line';
    if (!typeShown(lineType)) continue;
    lines.push({ type: 'Feature', properties: { colour: typeColour(lineType) }, geometry: gathered.lines[k].geometry });
  }

  // The areas of the types shown, in the colour of their type
  var areas = [];
  for (var a = 0; a < gathered.areas.length; a++) {
    var areaType = gathered.areas[a].properties.colour + ' area';
    if (!typeShown(areaType)) continue;
    areas.push({ type: 'Feature', properties: { colour: typeColour(areaType) }, geometry: gathered.areas[a].geometry });
  }

  setFeatures('results-areas', view.areas ? areas : []);
  setFeatures('results-lines', view.lines ? lines : []);
  setFeatures('results-texts', view.texts ? gathered.texts : []);
  setFeatures('results-stickers', view.stickers ? stickers : []);
  setFeatures('results-heat', (view.heat && !hexagon) ? heat : []);
  setFeatures('results-hex', (view.heat && hexagon) ? hexagons(shown) : []);

  // The density spreads more, and is stronger, when zooming in
  var r = view.radius * 1.2;
  var s = view.intensity;
  map.setPaintProperty('results-heat', 'heatmap-radius',
    ['interpolate', ['linear'], ['zoom'], 10, r * 0.6, 16, r, 22, r * 2.2]);
  map.setPaintProperty('results-heat', 'heatmap-intensity',
    ['interpolate', ['linear'], ['zoom'], 10, s * 0.6, 16, s, 22, s * 1.8]);
}

function setFeatures(source, features) {
  map.getSource(source).setData({ type: 'FeatureCollection', features: features });
}

// ---------------------------------------------------------------------------
// Hexagons
// ---------------------------------------------------------------------------

// Each hexagon with stickers in it takes the colour of the type most of them are (or, with mix,
// the average of their colours, weighted by how many of each), and is more opaque the more it
// holds. The hexagons stand on a point (pointy top), on axial coordinates, in metres around the
// middle of the stickers: the results span a few kilometres, so a flat map keeps every hexagon
// the same real size. 'size' is from the middle of a hexagon to a corner.
function hexagons(points) {
  if (points.length === 0) return [];

  var lng0 = 0;
  var lat0 = 0;
  for (var i = 0; i < points.length; i++) {
    lng0 += points[i].geometry.coordinates[0];
    lat0 += points[i].geometry.coordinates[1];
  }
  lng0 /= points.length;
  lat0 /= points.length;
  var perLat = 110540;                                    // metres in a degree of latitude
  var perLng = 111320 * Math.cos(lat0 * Math.PI / 180);   // and of longitude, here
  var size = Math.max(10, view.hexMetres) / Math.sqrt(3);

  // How many stickers of each type are in each hexagon
  var bins = {};
  for (var k = 0; k < points.length; k++) {
    var c = points[k].geometry.coordinates;
    var qr = hexAt((c[0] - lng0) * perLng, (c[1] - lat0) * perLat, size);
    var key = qr[0] + ',' + qr[1];
    if (!bins[key]) bins[key] = { q: qr[0], r: qr[1], total: 0, byType: {} };
    var bin = bins[key];
    var type = points[k].properties.type;
    bin.total += 1;
    bin.byType[type] = (bin.byType[type] || 0) + 1;
  }

  var most = 1;
  for (key in bins) most = Math.max(most, bins[key].total);

  var features = [];
  for (key in bins) {
    bin = bins[key];
    var colour;
    if (view.mix) {
      var weights = {};
      for (type in bin.byType) {
        var typeC = typeColour(type);
        weights[typeC] = (weights[typeC] || 0) + bin.byType[type];
      }
      colour = mixColours(weights);
    } else {
      var top = null;
      for (type in bin.byType) {
        if (top === null || bin.byType[type] > bin.byType[top]) top = type;
      }
      colour = typeColour(top);
    }

    // The six corners around the middle of the hexagon, back to the first
    var cx = size * Math.sqrt(3) * (bin.q + bin.r / 2);
    var cy = size * 1.5 * bin.r;
    var ring = [];
    for (var j = 0; j < 6; j++) {
      var angle = Math.PI / 180 * (60 * j - 30);
      ring.push([lng0 + (cx + size * Math.cos(angle)) / perLng, lat0 + (cy + size * Math.sin(angle)) / perLat]);
    }
    ring.push(ring[0]);

    features.push({
      type: 'Feature',
      properties: { colour: colour, opacity: 0.3 + 0.5 * (bin.total / most) },
      geometry: { type: 'Polygon', coordinates: [ring] }
    });
  }
  return features;
}

// The hexagon of a place (x, y in metres): its axial coordinates [q, r], rounded to the
// nearest hexagon (on the cube coordinates q, r, s, whose sum is 0)
function hexAt(x, y, size) {
  var q = (Math.sqrt(3) / 3 * x - y / 3) / size;
  var r = (2 / 3 * y) / size;
  var s = -q - r;
  var rq = Math.round(q);
  var rr = Math.round(r);
  var rs = Math.round(s);
  var dq = Math.abs(rq - q);
  var dr = Math.abs(rr - r);
  var ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) {
    rq = -rr - rs;
  } else if (dr > ds) {
    rr = -rq - rs;
  }
  return [rq, rr];
}

// ---------------------------------------------------------------------------
// Mixing colours
// ---------------------------------------------------------------------------

// The average of colours (weights: colour -> how many), as #rrggbb. Averaged in OKLab, where
// equal steps look equal, so red and blue meet at purple rather than a muddy grey-violet. A plain
// average also greys colours of different hues (their hues partly cancel out): some colourfulness
// ('chroma') is put back the more the hues agree, so two close hues stay bright and two opposite
// ones (red and cyan) still meet near grey.
function mixColours(weights) {
  var total = 0;
  var sum = [0, 0, 0];
  var chroma = 0;
  for (var colour in weights) {
    var w = weights[colour];
    var lab = rgbToOklab(colour);
    total += w;
    sum[0] += w * lab[0];
    sum[1] += w * lab[1];
    sum[2] += w * lab[2];
    chroma += w * Math.hypot(lab[1], lab[2]);
  }

  var mixed = [sum[0] / total, sum[1] / total, sum[2] / total];
  chroma /= total;
  var length = Math.hypot(mixed[1], mixed[2]);
  if (length > 1e-6 && chroma > 0) {
    // 1: one hue; 0: hues that cancel out. Squared, so only hues near each other get much back
    // (blue and yellow meet at a soft grey-blue, not a bright sky blue).
    var agreement = Math.pow(length / chroma, 2);
    var scale = (length + (chroma - length) * agreement) / length;
    mixed[1] *= scale;
    mixed[2] *= scale;
  }
  return oklabToHex(mixed);
}

// The light of a colour channel (0 to 1) as the screen gives it, and back
function toLinear(c) {
  return (c <= 0.04045) ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function fromLinear(c) {
  return (c <= 0.0031308) ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

// A #rrggbb colour in OKLab: [lightness, green-red, blue-yellow]
function rgbToOklab(colour) {
  var n = parseInt(colour.slice(1), 16);
  var r = toLinear((n >> 16) / 255);
  var g = toLinear(((n >> 8) & 255) / 255);
  var b = toLinear((n & 255) / 255);
  var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  var m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  var s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
  ];
}

// An OKLab colour as #rrggbb
function oklabToHex(lab) {
  var l = Math.pow(lab[0] + 0.3963377774 * lab[1] + 0.2158037573 * lab[2], 3);
  var m = Math.pow(lab[0] - 0.1055613458 * lab[1] - 0.0638541728 * lab[2], 3);
  var s = Math.pow(lab[0] - 0.0894841775 * lab[1] - 1.2914855480 * lab[2], 3);
  var rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  ];
  var hex = '#';
  for (var i = 0; i < 3; i++) {
    var v = Math.round(fromLinear(Math.max(0, Math.min(1, rgb[i]))) * 255);
    hex += (v < 16 ? '0' : '') + v.toString(16);
  }
  return hex;
}

// ---------------------------------------------------------------------------
// The Data and Visualization menus
// ---------------------------------------------------------------------------

// The small drawings of the shapes of the types
var shapeIcons = {
  circle: '<circle cx="12" cy="12" r="8"/>',
  triangle: '<path d="M12 4 21 19H3z"/>',
  star: '<path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z"/>',
  line: '<path d="M3 17c4-8 7 4 10-4s6-6 8-4"/>',
  area: '<path d="M4 8l7-4 9 5-2 10-11 1z"/>'
};

// Fills the menus: the photos, sessions and data, and the types of stickers, lines and areas
function fillMenus() {
  // The photos, sessions and data: each is a small picture with its name below. A click gathers
  // one, or leaves it out (it is faded while left out). A session or a data has a trash can,
  // above it.
  var list = document.getElementById('input-list');
  list.innerHTML = '';
  for (var i = 0; i < inputs.length; i++) {
    var box = document.createElement('div');
    box.className = 'entry';
    if (inputs[i].session) {
      box.innerHTML = '<button class="trash" title="Delete this session" onclick="askDeleteSession(' + i + ')">' + trashIcon + '</button>';
    }
    if (inputs[i].data) {
      box.innerHTML = '<button class="trash" title="Delete this data" onclick="askDeleteData(' + i + ')">' + trashIcon + '</button>';
    }
    var button = document.createElement('button');
    button.className = inputs[i].shown ? 'input' : 'input off';
    button.title = inputs[i].name;
    button.setAttribute('onclick', 'switchInput(' + i + ')');

    // A photo shows its picture (see digitize.js); a session or a data has none, so its
    // drawings are drawn
    if (inputs[i].picture) {
      var img = document.createElement('img');
      img.alt = '';
      showSmallPicture(img, inputs[i].picture);
      button.appendChild(img);
    } else {
      button.appendChild(drawingsPicture(inputs[i].drawings));
    }
    var name = document.createElement('span');
    name.textContent = inputs[i].name;   // a file name: plain text, never HTML
    button.appendChild(name);
    box.appendChild(button);
    list.appendChild(box);
  }
  if (inputs.length === 0) list.textContent = 'No photos, sessions or data yet.';

  showKind('photos-button', 'picture');
  showKind('sessions-button', 'session');
  showKind('data-button', 'data');
  fillTypes('sticker-types', 'No stickers.', function (type) { return type.shape !== 'line' && type.shape !== 'area'; });
  fillTypes('line-types', 'No lines.', function (type) { return type.shape === 'line'; });
  fillTypes('area-types', 'No areas.', function (type) { return type.shape === 'area'; });
  showView();
}

// A small picture of the drawings of a session or a data, on a canvas: its areas, its lines,
// and a dot for each sticker and text, in their colours, made as large as the canvas allows
function drawingsPicture(drawings) {
  var canvas = document.createElement('canvas');
  canvas.width = 168;    // twice its size on the screen, so that it stays sharp
  canvas.height = 112;
  var pen = canvas.getContext('2d');
  pen.fillStyle = '#f5f3f3';
  pen.fillRect(0, 0, canvas.width, canvas.height);

  // The areas, the lines and the points (the other drawings, like walking reaches, are not
  // results)
  var areas = [];
  var lines = [];
  var points = [];
  for (var i = 0; i < drawings.length; i++) {
    var tool = drawings[i].properties.tool;
    if (tool === 'area') areas.push(drawings[i]);
    if (tool === 'pen' || tool === 'path') lines.push(drawings[i]);
    if (tool === 'sticker' || tool === 'text') points.push(drawings[i]);
  }

  // The box around all their places, in degrees (of an area: its edge). They are looked at one
  // by one: data can have too many places to give them all to Math.min at once.
  var places = [];
  areas.forEach(function (area) { area.geometry.coordinates[0].forEach(function (c) { places.push(c); }); });
  lines.forEach(function (line) { line.geometry.coordinates.forEach(function (c) { places.push(c); }); });
  points.forEach(function (point) { places.push(point.geometry.coordinates); });
  var west = Infinity;
  var east = -Infinity;
  var south = Infinity;
  var north = -Infinity;
  places.forEach(function (c) {
    west = Math.min(west, c[0]);
    east = Math.max(east, c[0]);
    south = Math.min(south, c[1]);
    north = Math.max(north, c[1]);
  });

  // Away from the equator a degree of longitude is shorter than a degree of latitude. The
  // box is made at least 0.002 degrees (about 200 m) wide, for a session of one sticker.
  var across = Math.cos((south + north) / 2 * Math.PI / 180);
  var scale = Math.min((canvas.width - 24) / Math.max((east - west) * across, 0.002),
                       (canvas.height - 24) / Math.max(north - south, 0.002));
  function x(c) { return canvas.width / 2 + (c[0] - (west + east) / 2) * across * scale; }
  function y(c) { return canvas.height / 2 - (c[1] - (south + north) / 2) * scale; }

  // Each area: its edge, then the edges of its holes, which 'evenodd' leaves empty
  pen.globalAlpha = 0.5;
  areas.forEach(function (area) {
    pen.fillStyle = area.properties.colour;
    pen.beginPath();
    area.geometry.coordinates.forEach(function (ring) {
      pen.moveTo(x(ring[0]), y(ring[0]));   // a new ring, not joined to the last one
      ring.forEach(function (c) { pen.lineTo(x(c), y(c)); });
      pen.closePath();
    });
    pen.fill('evenodd');
  });
  pen.globalAlpha = 1;

  pen.lineWidth = 3;
  pen.lineCap = 'round';
  pen.lineJoin = 'round';
  lines.forEach(function (line) {
    pen.strokeStyle = line.properties.colour;
    pen.beginPath();
    line.geometry.coordinates.forEach(function (c) { pen.lineTo(x(c), y(c)); });
    pen.stroke();
  });

  pen.lineWidth = 2;
  pen.strokeStyle = '#ffffff';
  points.forEach(function (point) {
    var c = point.geometry.coordinates;
    pen.fillStyle = point.properties.colour;
    pen.beginPath();
    pen.arc(x(c), y(c), 6, 0, 2 * Math.PI);
    pen.fill();
    pen.stroke();
  });
  return canvas;
}

// The photos (kind: 'picture'), the sessions ('session') or the data ('data') of the project
function inputsOfKind(kind) {
  return inputs.filter(function (input) { return !!input[kind]; });
}

// Photos, Sessions or Data is on when all of its kind are gathered. It can't be used when the
// project has none of its kind.
function showKind(id, kind) {
  var ofKind = inputsOfKind(kind);
  var button = document.getElementById(id);
  button.disabled = (ofKind.length === 0);
  button.classList.toggle('chosen', ofKind.length > 0 && ofKind.every(function (input) { return input.shown; }));
}

// Fills one list of types: each is its shape in its colour, with how many there are below it,
// and a rainbow dot that changes its colour. 'which' says which types go in this list.
function fillTypes(id, empty, which) {
  var list = document.getElementById(id);
  list.innerHTML = '';
  for (var t = 0; t < types.length; t++) {
    if (!which(types[t])) continue;
    var type = types[t].type;
    var box = document.createElement('div');
    box.id = 'type-' + t;
    box.className = typeShown(type) ? 'type' : 'type off';
    box.innerHTML =
      '<button onclick="switchType(' + t + ')"><svg viewBox="0 0 24 24" class="' + types[t].shape + '">' + shapeIcons[types[t].shape] + '</svg><span></span></button>' +
      '<label class="recolour" title="Change its colour"><input type="color" oninput="colourType(' + t + ', this.value)"></label>';
    box.title = types[t].name + ': ' + types[t].count + '. A click hides it, or shows it again.';
    var svg = box.querySelector('svg');
    if (types[t].shape === 'line') {
      svg.style.stroke = typeColour(type);
    } else {
      svg.style.fill = typeColour(type);
    }
    box.querySelector('span').textContent = types[t].count;
    box.querySelector('input').value = typeColour(type);
    list.appendChild(box);
  }
  if (list.children.length === 0) list.textContent = empty;
}

// Marks in the Visualization menu how the results are drawn now
function showView() {
  var names = ['lines', 'stickers', 'areas', 'texts', 'heat'];
  for (var i = 0; i < names.length; i++) {
    document.getElementById('view-' + names[i]).classList.toggle('chosen', view[names[i]]);
  }

  // The settings of the heat map: those of its style only
  var density = (view.heatStyle === 'density');
  document.getElementById('heat-density').classList.toggle('chosen', density);
  document.getElementById('heat-hexagon').classList.toggle('chosen', !density);
  var settings = document.querySelectorAll('.density, .hexagon');
  for (var k = 0; k < settings.length; k++) {
    settings[k].style.display = (settings[k].classList.contains('density') === density) ? '' : 'none';
  }
  document.getElementById('heat-radius').value = view.radius;
  document.getElementById('heat-intensity').value = view.intensity;
  document.getElementById('hex-size').value = view.hexMetres;
  document.getElementById('hex-mix').checked = view.mix;
}

// A click on a photo, a session or a data: it is gathered, or left out
function switchInput(i) {
  inputs[i].shown = !inputs[i].shown;
  showResults();
}

// Photos, Sessions or Data (kind: see inputsOfKind): all of that kind are gathered, or all left
// out when they all were
function switchKind(kind) {
  var ofKind = inputsOfKind(kind);
  var all = ofKind.every(function (input) { return input.shown; });
  for (var i = 0; i < ofKind.length; i++) ofKind[i].shown = !all;
  showResults();
}

// A click on Sticker, Line, Area, Text or Heat map: it shows, or not
function switchView(name) {
  view[name] = !view[name];
  keepView();
}

// A setting of the heat map: its style, a slider, or Mix colours
function setView(name, value) {
  view[name] = value;
  keepView();
}

// A click on a type: it hides, or shows again (faded while hidden)
function switchType(t) {
  var type = types[t].type;
  var shown = typeShown(type);
  view.hidden = view.hidden.filter(function (hidden) { return hidden !== type; });
  if (shown) view.hidden.push(type);
  document.getElementById('type-' + t).classList.toggle('off', shown);
  keepView();
}

// The colour of a type: its stickers, lines or areas, and hexagons, take it, and its shape in
// the list
function colourType(t, colour) {
  view.colours[types[t].type] = colour;
  var svg = document.querySelector('#type-' + t + ' svg');
  if (types[t].shape === 'line') {
    svg.style.stroke = colour;
  } else {
    svg.style.fill = colour;
  }
  keepView();
}

// Keeps the view for next time, and draws the results again. (The lists of types are not made
// again: a colour being chosen there would lose its colour window.)
function keepView() {
  localStorage.setItem('results', JSON.stringify(view));
  showView();
  drawResults();
}
