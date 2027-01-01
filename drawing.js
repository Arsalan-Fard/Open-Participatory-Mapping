// drawing.js: the drawing tools of the bar: pen, sticker, text, eraser, move, shortest path,
// walking reach, and the colours (Street view, in the same menu, is in streetview.js). The page makes the map (called 'map'), then calls
// startDrawing() once, after its other 'style.load' work: so the drawings are added last, on
// top of everything (see the end of project.js).

// What the tools draw on, as GeoJSON features: the drawings of the project, of the session
// being recorded, or of the photo shown in Digitize (the page puts the right list here).
// Their places are longitudes and latitudes, so a drawing stays at its place on the map when
// the map moves. One item can be made of several features: a path is a line, two pins and a
// label. They have the same number, called 'item' (the time, in milliseconds, when it was made).
var drawings = [];

// Drawings that show below them but that the tools can't change: the project's own, while a
// session is recorded (see workshop.js)
var lockedDrawings = [];

// While a session is recorded with steps (see steps.js): the step on the map now (1, 2…), or 0.
// New drawings belong to it, and only its drawings show.
var stepNow = 0;

var toolInUse = null;      // the tool in use, or null: then the mouse moves the map
var colour = '#ff5b5b';    // the colour of the next drawings
var shape = 'circle';      // the shape of the next stickers: 'circle', 'triangle' or 'star'

// Gets the map ready for drawing. The page calls it once, after making its map.
function startDrawing() {
  map.on('style.load', addDrawingLayers);
  map.on('styleimagemissing', makeStickerImage);

  // The mouse button goes down on the map. This listens before the map does ('true' at
  // the end), so Move can stop the map from moving when the mouse is on a drawing.
  map.getContainer().addEventListener('pointerdown', pressMap, true);
}

// The six layers of our drawings, on top of the map. They all read the same GeoJSON source.
// A new map layer starts from zero, so they are added again each time.
var drawingLayers = ['draw-areas', 'draw-edges', 'draw-lines', 'draw-stickers', 'draw-pins', 'draw-texts'];

function addDrawingLayers() {
  map.addSource('drawings', { type: 'geojson', data: { type: 'FeatureCollection', features: shownDrawings() } });

  // Walking reach: a light area with its edge
  map.addLayer({
    id: 'draw-areas', type: 'fill', source: 'drawings',
    filter: ['==', ['get', 'tool'], 'reach'],
    paint: { 'fill-color': ['get', 'colour'], 'fill-opacity': 0.18 }
  });
  map.addLayer({
    id: 'draw-edges', type: 'line', source: 'drawings',
    filter: ['==', ['get', 'tool'], 'reach'],
    paint: { 'line-color': ['get', 'colour'], 'line-width': 2.5, 'line-opacity': 0.85 }
  });

  // Pen lines and shortest paths
  map.addLayer({
    id: 'draw-lines', type: 'line', source: 'drawings',
    filter: ['in', ['get', 'tool'], ['literal', ['pen', 'path']]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['get', 'colour'], 'line-width': 5, 'line-opacity': 0.95 }
  });

  // Stickers: a circle, a triangle or a star with a white edge, that grows when zooming in.
  // Their pictures are named like 'sticker-star-#ff5b5b' (see makeStickerImage below).
  // Stickers of old have no shape: they are circles.
  map.addLayer({
    id: 'draw-stickers', type: 'symbol', source: 'drawings',
    filter: ['==', ['get', 'tool'], 'sticker'],
    layout: {
      'icon-image': ['concat', 'sticker-', ['coalesce', ['get', 'shape'], 'circle'], '-', ['get', 'colour']],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.33, 16, 0.58, 22, 1],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true
    }
  });

  // Pins: the start and the end of a path, the start of a walking reach
  map.addLayer({
    id: 'draw-pins', type: 'circle', source: 'drawings',
    filter: ['==', ['get', 'tool'], 'pin'],
    paint: {
      'circle-color': ['get', 'colour'],
      'circle-radius': 7,
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2
    }
  });

  // Texts in their colour, and the labels of paths and walking reaches in white on their colour,
  // just below their place. A long text is written smaller.
  map.addLayer({
    id: 'draw-texts', type: 'symbol', source: 'drawings',
    filter: ['has', 'text'],
    layout: {
      'text-field': ['get', 'text'],
      'text-font': ['Noto Sans Bold'],
      'text-size': ['match', ['get', 'tool'], 'label', 13,
        ['step', ['length', ['get', 'text']], 20, 31, 16, 61, 14, 121, 12]],
      'text-max-width': 15,
      'text-anchor': ['match', ['get', 'tool'], 'label', 'top', 'center'],
      'text-offset': ['match', ['get', 'tool'], 'label', ['literal', [0, 0.9]], ['literal', [0, 0]]],
      'text-allow-overlap': true
    },
    paint: {
      'text-color': ['match', ['get', 'tool'], 'label', '#ffffff', ['get', 'colour']],
      'text-halo-color': ['match', ['get', 'tool'], 'label', ['get', 'colour'], '#ffffff'],
      'text-halo-width': 2
    }
  });
}

// The map asks for a picture it does not have, like 'sticker-star-#ff5b5b': if it is a
// sticker, it is drawn here, in its shape and colour, with a white edge. Each picture is
// drawn once, the first time a sticker of that shape and colour shows.
function makeStickerImage(event) {
  var parts = event.id.split('-');   // 'sticker', the shape, the colour
  if (parts[0] !== 'sticker') return;

  // 48 pixels, shown as 24 on the screen (pixelRatio 2): sharp on every screen
  var canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  var pen = canvas.getContext('2d');

  // The outline of the shape, around the middle (24, 24)
  pen.beginPath();
  if (parts[1] === 'triangle') {
    pen.moveTo(24, 4);
    pen.lineTo(45, 41);
    pen.lineTo(3, 41);
  } else if (parts[1] === 'star') {
    // 10 points, one far from the middle and one near it, in turn
    for (var i = 0; i < 10; i++) {
      var far = (i % 2 === 0) ? 22 : 9;
      var angle = Math.PI * i / 5 - Math.PI / 2;
      pen.lineTo(24 + far * Math.cos(angle), 25 + far * Math.sin(angle));
    }
  } else {
    pen.arc(24, 24, 20, 0, 2 * Math.PI);
  }
  pen.closePath();

  pen.fillStyle = parts[2];
  pen.fill();
  pen.lineWidth = 3;
  pen.lineJoin = 'round';
  pen.strokeStyle = '#ffffff';
  pen.stroke();

  event.target.addImage(event.id, pen.getImageData(0, 0, 48, 48), { pixelRatio: 2 });
}

// What the map shows: the locked drawings, then the drawings (of the step on the map, if any)
function shownDrawings() {
  return lockedDrawings.concat(drawings.filter(function (feature) {
    return !stepNow || feature.properties.step === stepNow;
  }));
}

// Draws the drawings again, after a change
function showDrawings() {
  var source = map.getSource('drawings');
  if (source) source.setData({ type: 'FeatureCollection', features: shownDrawings() });

  // A page that wants to know about each change has a function drawingsChanged
  if (typeof drawingsChanged === 'function') drawingsChanged();
}

// Makes one feature of the drawings, and returns it.
// type: 'Point', 'LineString' or 'Polygon'. text: only for texts and labels.
function makeFeature(item, toolName, featureColour, type, coordinates, text) {
  var feature = {
    type: 'Feature',
    properties: { item: item, tool: toolName, colour: featureColour },
    // A copy of the places: two features must never share one place,
    // or Move would move that place twice
    geometry: { type: type, coordinates: JSON.parse(JSON.stringify(coordinates)) }
  };
  if (text) feature.properties.text = text;
  if (stepNow) feature.properties.step = stepNow;
  return feature;
}

// Makes one feature, adds it to the drawings and shows it. It is returned too.
function addFeature(item, toolName, featureColour, type, coordinates, text) {
  var feature = makeFeature(item, toolName, featureColour, type, coordinates, text);
  drawings.push(feature);
  showDrawings();
  return feature;
}

// The number of a new item: its time, but never twice the same, as two pointers can start in
// the same millisecond, and the eraser can cut a line into several at once
var lastItem = 0;
function newItem() {
  lastItem = Math.max(Date.now(), lastItem + 1);
  return lastItem;
}

// Removes all the features of one item
function removeItem(item) {
  drawings = drawings.filter(function (feature) { return feature.properties.item !== item; });
  showDrawings();

  // The start of a path that waits for its end, erased: the next click starts a new path
  if (pathStart && pathStart.properties.item === item) pathStart = null;
}

// The items under a point of the map (in pixels): the numbers of those that are at most
// some pixels away from it, the one on top first. The inside of a walking reach does not
// count, only its edge, pin and label. Locked drawings don't count either.
function itemsAt(point, pixels) {
  var box = [[point[0] - pixels, point[1] - pixels], [point[0] + pixels, point[1] + pixels]];
  var found = map.queryRenderedFeatures(box, { layers: drawingLayers.slice(1) });
  var items = found.map(function (feature) { return feature.properties.item; });
  return items.filter(function (item) {
    return drawings.some(function (feature) { return feature.properties.item === item; });
  });
}

// Takes a tool, or puts it away (null). Taking the tool in use again puts it away too.
function chooseTool(name) {
  if (name === toolInUse) name = null;
  cancelPath();   // a path that waits for its end is forgotten
  toolInUse = name;
  openMenu(null); // the menu closes, so the map below it is free at once

  // The menu marks the tool in use, and the bar button shows its icon
  var names = ['pen', 'sticker', 'text', 'eraser', 'move', 'path', 'reach', 'street'];
  for (var i = 0; i < names.length; i++) {
    document.getElementById(names[i] + '-tool').classList.toggle('chosen', names[i] === toolInUse);
  }
  var icon = toolInUse ? document.getElementById(toolInUse + '-tool') : document.getElementById('pen-tool');
  document.getElementById('tools-icon').innerHTML = icon.querySelector('svg').outerHTML;
  document.getElementById('tools-button').classList.toggle('on', toolInUse !== null);

  // The pen and the eraser use the drag of the mouse, so it can't move the map then.
  // With a tool, a double click does not zoom.
  if (toolInUse === 'pen' || toolInUse === 'eraser') map.dragPan.disable(); else map.dragPan.enable();
  if (toolInUse) map.doubleClickZoom.disable(); else map.doubleClickZoom.enable();

  // The mouse pointer on the map: the eraser hides it (its circle shows instead), Move shows
  // an arrow (and a hand on a drawing), the others a cross. With no tool: the hand of the map.
  var cursors = { text: 'text', move: 'default', eraser: 'none' };
  map.getCanvas().style.cursor = toolInUse ? (cursors[toolInUse] || 'crosshair') : '';
  if (toolInUse !== 'eraser') ring.style.display = 'none';

  // Street view (see streetview.js): Google's code loads when it is taken, and the view that the
  // mouse showed goes with it
  if (toolInUse === 'street') startStreetView();
  else if (streetBy === 'mouse') hideStreetView();
}

// The Esc key puts the tool away (but not while typing in a box)
document.addEventListener('keydown', function (event) {
  if (event.key === 'Escape' && event.target.tagName !== 'INPUT') chooseTool(null);
});

// Chooses the colour of the next drawings. button: the disk that was clicked, to mark it.
function chooseColour(newColour, button) {
  colour = newColour;
  document.getElementById('colour-dot').style.background = colour;

  var disks = document.querySelectorAll('.colours .disk');
  for (var i = 0; i < disks.length; i++) {
    disks[i].classList.toggle('chosen', disks[i] === button);
  }
}

// Chooses the shape of the next stickers, and takes the sticker tool.
// button: the shape that was clicked, to mark it.
function chooseShape(newShape, button) {
  shape = newShape;

  var shapes = document.querySelectorAll('.shapes button');
  for (var i = 0; i < shapes.length; i++) {
    shapes[i].classList.toggle('chosen', shapes[i] === button);
  }

  if (toolInUse !== 'sticker') chooseTool('sticker');
}

// --- The mouse on the map ---

var press = null;        // where the mouse button went down, in pixels of the map, or null
var penLine = null;      // the line the pen is drawing now
var moving = null;       // what Move is moving now: its item, its features and its last place

// The eraser erases what is less than this from the mouse, in pixels.
// Its circle (in index.html) gets this size.
var eraserRadius = 16;
var ring = document.getElementById('eraser-ring');
ring.style.width = 2 * eraserRadius + 'px';
ring.style.height = 2 * eraserRadius + 'px';

// The place of the mouse in pixels of the map
function pointOf(event) {
  var rectangle = map.getCanvas().getBoundingClientRect();
  return [event.clientX - rectangle.left, event.clientY - rectangle.top];
}

// The mouse button goes down on the map (see startDrawing)
function pressMap(event) {
  if (!toolInUse || event.button !== 0 || event.target !== map.getCanvas()) return;
  press = pointOf(event);
  var place = map.unproject(press).toArray();

  if (toolInUse === 'pen') {
    penLine = addFeature(Date.now(), 'pen', colour, 'LineString', [place, place]);
  }
  if (toolInUse === 'eraser') {
    erase(press, eraserRadius, []);
  }
  if (toolInUse === 'move') {
    var items = itemsAt(press, 8);
    if (items.length > 0) {
      var item = items[0];
      moving = { item: item, features: partsToMove(item, press), place: place };
      map.dragPan.disable();   // the drag moves the drawing, not the map
      map.getCanvas().style.cursor = 'grabbing';
    }
  }
}

window.addEventListener('pointermove', function (event) {
  var onMap = (event.target === map.getCanvas());

  // The circle of the eraser follows the mouse on the map
  ring.style.display = (toolInUse === 'eraser' && onMap) ? 'block' : 'none';
  ring.style.left = event.clientX + 'px';
  ring.style.top = event.clientY + 'px';

  // Move: a hand on a drawing that can be moved, an arrow elsewhere
  if (toolInUse === 'move' && onMap && !moving) {
    map.getCanvas().style.cursor = itemsAt(pointOf(event), 8).length > 0 ? 'grab' : 'default';
  }

  if (!press) return;
  var point = pointOf(event);
  var place = map.unproject(point).toArray();

  // The pen adds a point when the mouse has gone 3 pixels from the last one
  if (penLine) {
    var points = penLine.geometry.coordinates;
    var last = map.project(points[points.length - 1]);
    if (Math.hypot(point[0] - last.x, point[1] - last.y) >= 3) {
      points.push(place);
      showDrawings();
    }
  }

  if (toolInUse === 'eraser') erase(point, eraserRadius, []);

  // Move shifts the features it moves by the way the mouse went
  if (moving) {
    var shiftLng = place[0] - moving.place[0];
    var shiftLat = place[1] - moving.place[1];
    for (var i = 0; i < moving.features.length; i++) {
      shiftPlaces(moving.features[i].geometry.coordinates, shiftLng, shiftLat);
    }
    moving.place = place;
    showDrawings();
  }
});

window.addEventListener('pointerup', function (event) {
  if (!press) return;
  var point = pointOf(event);

  // A click: the mouse went up less than 5 pixels from where it went down
  // (more is a drag that moved the map, or a drawing)
  var click = Math.hypot(point[0] - press[0], point[1] - press[1]) <= 5;
  if (click) {
    var place = map.unproject(point).toArray();
    if (toolInUse === 'sticker') {
      var sticker = makeFeature(Date.now(), 'sticker', colour, 'Point', place);
      sticker.properties.shape = shape;
      drawings.push(sticker);
      showDrawings();
    }
    if (toolInUse === 'text') openTextBox(event.clientX, event.clientY, place);
    if (toolInUse === 'path') clickPath(place);
    if (toolInUse === 'reach') clickReach(place);
    if (toolInUse === 'street') clickStreetView(point);
  }

  // The end of a move: a path or a walking reach is asked again at its new place
  if (moving) {
    map.dragPan.enable();
    map.getCanvas().style.cursor = 'grab';
    if (!click) askAgain(moving.item);
  }
  press = null;
  penLine = null;
  moving = null;
});

// Shifts places by a longitude and a latitude. The places can be one place [lng, lat],
// or a list of places, or a list of lists (a Polygon): the function then calls itself
// on each part, until it reaches single places.
function shiftPlaces(places, shiftLng, shiftLat) {
  if (typeof places[0] === 'number') {
    places[0] += shiftLng;
    places[1] += shiftLat;
  } else {
    for (var i = 0; i < places.length; i++) shiftPlaces(places[i], shiftLng, shiftLat);
  }
}

// What Move moves: the whole item, except for the two pins of a path: a pin moves alone,
// to change the start or the end of the path. point: where the mouse went down.
function partsToMove(item, point) {
  var parts = drawings.filter(function (feature) { return feature.properties.item === item; });
  var pins = parts.filter(function (feature) { return feature.properties.tool === 'pin'; });

  if (pins.length === 2) {
    for (var i = 0; i < pins.length; i++) {
      var pin = map.project(pins[i].geometry.coordinates);
      if (Math.hypot(pin.x - point[0], pin.y - point[1]) <= 10) return [pins[i]];
    }
  }
  return parts;
}

// The eraser removes what is in its circle (its centre and radius in pixels of the map): of a pen
// line, only the part in the circle; every other item it touches goes whole (a sticker, a text,
// a path, a walking reach). keep: the items not to erase (the lines that pointers are drawing).
function erase(point, radius, keep) {
  var items = itemsAt(point, radius);
  for (var i = 0; i < items.length; i++) {
    if (keep.indexOf(items[i]) >= 0) continue;
    var parts = drawings.filter(function (feature) { return feature.properties.item === items[i]; });
    if (parts.length === 1 && parts[0].properties.tool === 'pen') cutLine(parts[0], point, radius);
    else removeItem(items[i]);
  }
}

// Cuts away the part of a pen line that is in the circle. Each segment of the line (from one
// place to the next) keeps what is outside the circle; where the line goes in and comes out, a
// place is added, on the edge of the circle. What is left of the line takes its place: one line
// or more, each a new item (or none, if it was all in the circle).
function cutLine(line, point, radius) {
  var places = line.geometry.coordinates;
  var centre = { x: point[0], y: point[1] };
  var pieces = [];   // the parts left, each a list of places
  var piece = [];    // the part being followed now
  var cut = false;
  var a = map.project(places[0]);
  if (Math.hypot(a.x - centre.x, a.y - centre.y) > radius) piece.push(places[0]);
  for (var i = 1; i < places.length; i++) {
    var b = map.project(places[i]);
    var inside = insideCircle(a, b, centre, radius);
    if (!inside) {
      piece.push(places[i]);
    } else {
      cut = true;
      if (inside[0] > 0) piece.push(placeAlong(a, b, inside[0]));   // it goes into the circle here
      if (piece.length > 1) pieces.push(piece);
      piece = [];
      if (inside[1] < 1) piece.push(placeAlong(a, b, inside[1]), places[i]);   // and comes out here
    }
    a = b;
  }
  if (!cut) return;   // the line only passed near the circle
  if (piece.length > 1) pieces.push(piece);

  // The parts left go where the line was in the list, so they are drawn at the same height
  var at = drawings.indexOf(line);
  drawings.splice(at, 1);
  for (var k = 0; k < pieces.length; k++) {
    var properties = Object.assign({}, line.properties, { item: newItem() });
    drawings.splice(at + k, 0, { type: 'Feature', properties: properties, geometry: { type: 'LineString', coordinates: pieces[k] } });
  }
  showDrawings();
}

// The part of the segment from a to b (points in pixels) that is in the circle: [from, to], as
// fractions of the way from a to b (0 is a, 1 is b), or null if none of it is. The points of the
// segment at the radius from the centre are found by solving a second degree equation.
function insideCircle(a, b, centre, radius) {
  var dx = b.x - a.x;
  var dy = b.y - a.y;
  var fx = a.x - centre.x;
  var fy = a.y - centre.y;
  var qa = dx * dx + dy * dy;
  var qc = fx * fx + fy * fy - radius * radius;
  if (qa === 0) return qc <= 0 ? [0, 1] : null;   // a and b are the same point
  var qb = 2 * (fx * dx + fy * dy);
  var d = qb * qb - 4 * qa * qc;
  if (d <= 0) return null;   // the line of the segment misses the circle
  var from = Math.max(0, (-qb - Math.sqrt(d)) / (2 * qa));
  var to = Math.min(1, (-qb + Math.sqrt(d)) / (2 * qa));
  return from < to ? [from, to] : null;
}

// The place at a fraction of the way from a to b (points in pixels)
function placeAlong(a, b, fraction) {
  return map.unproject([a.x + fraction * (b.x - a.x), a.y + fraction * (b.y - a.y)]).toArray();
}

// --- Text ---

// Opens a box at the place of the click (x, y on the screen). Enter, or a click somewhere
// else, puts the text on the map at that place; Esc forgets it.
function openTextBox(x, y, place) {
  var box = document.createElement('input');
  box.className = 'text-box';
  box.placeholder = 'Type, then press Enter';
  box.maxLength = 220;
  box.style.left = x + 'px';
  box.style.top = y + 'px';
  box.style.color = colour;
  box.style.borderColor = colour;
  document.body.appendChild(box);
  box.focus();

  var textColour = colour;
  var done = false;
  function finish(keep) {
    if (done) return;   // Enter, then the box losing the focus: only once
    done = true;
    var text = box.value.trim();
    if (keep && text !== '') addFeature(Date.now(), 'text', textColour, 'Point', place, text);
    box.remove();
  }

  box.onkeydown = function (event) {
    if (event.key === 'Enter') finish(true);
    if (event.key === 'Escape') finish(false);
  };
  box.onblur = function () { finish(true); };
}

// --- Shortest path ---

// The walking paths come from the OSRM server of FOSSGIS, the walking reaches from its
// Valhalla server: two free services made from OpenStreetMap (they are also used by
// openstreetmap.org). Only the two places are sent.
var pathStart = null;   // after the first click: the green pin of the start

// The first click puts a green pin, the second a red pin, then the path is asked for
function clickPath(place) {
  if (!pathStart) {
    pathStart = addFeature(Date.now(), 'pin', '#22b35e', 'Point', place);
    return;
  }

  var item = pathStart.properties.item;
  var start = pathStart.geometry.coordinates;   // (Move may have moved the pin since)
  pathStart = null;
  addFeature(item, 'pin', '#ff5555', 'Point', place);
  askPath(item, start, place, colour);
}

// Asks for the walking path between two places, and draws it with its label
function askPath(item, start, end, pathColour) {
  var address = 'https://routing.openstreetmap.de/routed-foot/route/v1/foot/'
    + start.join(',') + ';' + end.join(',') + '?overview=full&geometries=geojson';

  fetch(address)
    .then(function (answer) { return answer.json(); })
    .then(function (answer) {
      var route = answer.routes[0];
      var line = route.geometry.coordinates;
      addFeature(item, 'path', pathColour, 'LineString', line);

      // Its label at the middle of the path: the minutes, then the length
      var length = route.distance < 1000 ? Math.round(route.distance) + ' m' : (route.distance / 1000).toFixed(1) + ' km';
      var label = Math.round(route.duration / 60) + ' min · ' + length;
      addFeature(item, 'label', pathColour, 'Point', line[Math.floor(line.length / 2)], label);
    })
    .catch(function () {
      removeItem(item);
      alert('No walking path was found between these two places.');
    });
}

// Forgets a path that has its start but not its end
function cancelPath() {
  if (pathStart) removeItem(pathStart.properties.item);
  pathStart = null;
}

// --- Walking reach ---

// A click puts a pin, then asks for the area that can be reached from it in N minutes
// of walking (4.5 km/h, as for the paths).
function clickReach(place) {
  var item = Date.now();
  var minutes = Number(document.getElementById('reach-minutes').value) || 15;
  addFeature(item, 'pin', colour, 'Point', place);
  askReach(item, place, colour, minutes);
}

// Asks for the area that can be reached from a place, and draws it with its label
function askReach(item, place, reachColour, minutes) {
  var question = {
    locations: [{ lon: place[0], lat: place[1] }],
    costing: 'pedestrian',
    costing_options: { pedestrian: { walking_speed: 4.5 } },
    contours: [{ time: minutes }],
    polygons: true
  };

  fetch('https://valhalla1.openstreetmap.de/isochrone?json=' + encodeURIComponent(JSON.stringify(question)))
    .then(function (answer) { return answer.json(); })
    .then(function (answer) {
      var shape = answer.features[0].geometry;
      var area = addFeature(item, 'reach', reachColour, shape.type, shape.coordinates);
      area.properties.minutes = minutes;   // kept, to ask again after a move
      addFeature(item, 'label', reachColour, 'Point', place, minutes + ' min walk');
    })
    .catch(function () {
      removeItem(item);
      alert('The walking reach could not be found here.');
    });
}

// --- After a move ---

// A path or a walking reach that was moved is asked again at its new place:
// the streets there are not the same. Its pins stay; its line or area, and its label, go.
function askAgain(item) {
  var parts = drawings.filter(function (feature) { return feature.properties.item === item; });
  var pins = parts.filter(function (feature) { return feature.properties.tool === 'pin'; });
  var shape = parts.filter(function (feature) {
    return feature.properties.tool === 'path' || feature.properties.tool === 'reach';
  })[0];
  if (!shape) return;   // not a path or a walking reach

  drawings = drawings.filter(function (feature) {
    return feature.properties.item !== item || feature.properties.tool === 'pin';
  });
  showDrawings();

  var start = pins[0].geometry.coordinates;
  if (shape.properties.tool === 'path') {
    askPath(item, start, pins[1].geometry.coordinates, shape.properties.colour);
  } else {
    askReach(item, start, shape.properties.colour, shape.properties.minutes || 15);   // (15: for a reach saved without its minutes)
  }
}
