// pointers.js: the printed tags on the table act on the map, while a session is recorded (see
// workshop.js), if a camera is chosen and the display is defined (see camera.js and display.js).
// This is how the first version of this app did it (its foldPen.js, toolModes.js and
// tagPolling.js):
//  - each tag the camera sees has a dot on the map;
//  - a pointer (see markers.js) is folded cardboard with a tag on each wing. A disk shows where
//    it points. Pinched open, it acts with its tool: Draw (a line in its colour), Erase, Select
//    (moves a drawing) or Mark (held still for a second, it puts a sticker);
//  - its back has two more tags: when they are seen, a ring of the four tools shows where they
//    are. Opened while their point aims at a tool, they choose it.
// The page is shown by the projector on the table, so a place on the page is a place on the map.

var tagsOn = false;       // do the tags act on the map now?
var pointerStates = [];   // what each pointer is doing (see pointerState)
var smoothed = {};        // the corners of each tag of a pointer, smoothed (see smooth)

// The tools of a pointer, on the ring of its back: their angles (in an arc above the ring) and
// their colours
var pointerTools = [
  { mode: 'draw', name: 'Draw', angle: -157.5, colour: '#ff6b6b' },
  { mode: 'erase', name: 'Erase', angle: -112.5, colour: '#e5e7eb' },
  { mode: 'select', name: 'Select', angle: -67.5, colour: '#7dd3fc' },
  { mode: 'mark', name: 'Mark', angle: -22.5, colour: '#facc15' }
];

// Run started: the camera runs, if one is chosen and the display is defined
function startTags() {
  if (!camera.source || cornerPlaces.indexOf(null) >= 0) return;
  tagsOn = true;
  startCamera();
}

// Run stopped: the pointers let go, and what the tags showed goes
function stopTags() {
  if (!tagsOn) return;
  tagsOn = false;
  pointerStates.forEach(function (state) {
    if (state.moving) askAgain(state.moving.item);
    if (state.ring) state.ring.remove();
  });
  pointerStates = [];
  smoothed = {};
  showPointerMarks([]);
  if (streetBy === 'tag') hideStreetView();
  if (!cameraOpen) stopCamera();
}

// ---------------------------------------------------------------------------
// From the camera to the page
// ---------------------------------------------------------------------------

// The 9 numbers that take a point of the camera's picture to the page, in pixels: the 4 corners
// of the display (see display.js) go to the 4 corners of the window (a perspective transform)
function pageMatrix() {
  var size = pictureSize();
  var from = [];
  cornerPlaces.forEach(function (c) { from.push(c.x * size.width, c.y * size.height); });
  var w = window.innerWidth;
  var h = window.innerHeight;
  var a = cv.matFromArray(4, 1, cv.CV_32FC2, from);
  var b = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, w, 0, w, h, 0, h]);
  var matrix = cv.getPerspectiveTransform(a, b);
  var numbers = Array.from(matrix.data64F);
  a.delete();
  b.delete();
  matrix.delete();
  return numbers;
}

// A point of the camera's picture, on the page
function toPage(p, m) {
  var d = m[6] * p.x + m[7] * p.y + m[8];
  return { x: (m[0] * p.x + m[1] * p.y + m[2]) / d, y: (m[3] * p.x + m[4] * p.y + m[5]) / d };
}

// For each picture of the camera (see lookForTags in camera.js): the tags act
function useTags(found) {
  var matrix = pageMatrix();
  var onPage = {};   // tag number -> its 4 corners on the page
  found.forEach(function (tag) {
    onPage[tag.id] = tag.corners.map(function (p) { return toPage(p, matrix); });
  });

  var marks = [];    // what shows on the map: a disk for each pointer, a dot for each other tag
  var paired = {};   // the tags of a pointer whose other tag is seen too: its disk shows instead
  markers.pointers.forEach(function (pointer, i) {
    usePointer(pointer, i, onPage, marks, paired);
  });

  // The street view pointer (the first of the other tools, see markers.js) shows the street
  // where it stands (see streetview.js)
  var streetTag = onPage[markers.tools[0].ids[0]];
  if (streetTag) streetViewAtTag(streetTag);
  else streetViewTagGone();

  found.forEach(function (tag) {
    if (paired[tag.id]) return;
    var pointer = markers.pointers.find(function (p) { return p.ids.indexOf(tag.id) >= 0; });
    marks.push(mark(anchor(onPage[tag.id]), pointer ? pointer.colour : '#1f2a44', 5, 0));
  });
  showPointerMarks(marks);
}

// The point of a tag: the middle of its bottom edge (its corners 3 and 4)
function anchor(corners) {
  return middle([corners[2], corners[3]]);
}

// ---------------------------------------------------------------------------
// A pointer
// ---------------------------------------------------------------------------

// What a pointer is doing: its tool, whether its front and its back are open, its line, what
// it moves, where it holds still to Mark, and the ring of its back
function pointerState(i) {
  if (!pointerStates[i]) {
    pointerStates[i] = { mode: 'draw', open: false, backOpen: false, line: null, lastTip: null, missing: 0,
                         moving: null, hold: null, lastMark: null, ring: null, ringCentre: null };
  }
  return pointerStates[i];
}

// One pointer, in one picture
function usePointer(pointer, i, onPage, marks, paired) {
  var state = pointerState(i);
  var ids = pointer.ids;

  // Where it acts in this picture, on the page, or null: at its point, when it is open. Alone,
  // its first tag erases or moves too, at its own point.
  var front = fold(ids[0], ids[1], pointer.offsetCm, onPage, state.open);
  state.open = front ? front.open : false;
  var at = null;
  if (front) {
    paired[ids[0]] = paired[ids[1]] = true;
    if (front.open) at = front.tip;
  } else if (ids[0] !== null && onPage[ids[0]] && (state.mode === 'erase' || state.mode === 'select')) {
    at = anchor(onPage[ids[0]]);
  }
  var place = at ? map.unproject([at.x, at.y]).toArray() : null;

  // Draw. The line ends when the pointer has not drawn for 3 pictures (closed, or not seen):
  // so a picture where the camera missed it does not cut the line.
  if (place && state.mode === 'draw') drawLine(state, pointer, at, place);
  else if (state.line && ++state.missing >= 3) state.line = null;

  if (place && state.mode === 'erase') eraseAt(at);

  // Select: what it took is asked again at its new place when it lets go (a path, a walking reach)
  if (place && state.mode === 'select') moveWith(state, at, place);
  else if (state.moving) {
    askAgain(state.moving.item);
    state.moving = null;
  }

  var progress = 0;
  if (place && state.mode === 'mark') progress = markAt(state, pointer, at, place);
  else state.hold = null;

  // Its disk: in its colour, or in that of its tool when it erases or selects. It glows when
  // open, and more while it holds still to Mark.
  if (front) {
    var colour = pointer.colour;
    if (state.mode === 'erase' || state.mode === 'select') colour = toolOf(state.mode).colour;
    marks.push(mark(front.tip, colour, 6, front.open ? 16 + 16 * progress : 0));
  }

  useBack(pointer, i, state, onPage, marks, paired);
}

// The two tags of a pointer, on its two wings: where its point is on the page, whether it is
// open, and the middle of the two tags. null if one of them is not seen.
// The wings are hinged: the two edges of the tags that face each other and are the closest are
// the hinge, and the angle between them tells how open the pointer is. It opens at 10°, and
// closes below 8° (so it does not flicker between the two). Its point is 'offsetCm' beyond the
// bottom edge of each tag (from its corner 3 to its corner 4), in the middle of the two.
function fold(a, b, offsetCm, onPage, wasOpen) {
  if (a === null || b === null || !onPage[a] || !onPage[b]) {
    delete smoothed[a];
    delete smoothed[b];
    return null;
  }
  var cornersA = smooth(a, onPage[a]);
  var cornersB = smooth(b, onPage[b]);
  var edgesA = tagEdges(cornersA);
  var edgesB = tagEdges(cornersB);
  var angle = hingeAngle(edgesA, edgesB);
  var tipA = beyond(edgesA[2], offsetCm / markers.sizeCm * meanSide(cornersA));
  var tipB = beyond(edgesB[2], offsetCm / markers.sizeCm * meanSide(cornersB));
  return {
    tip: middle([tipA, tipB]),
    open: wasOpen ? angle > 8 : angle >= 10,
    centre: middle([middle(cornersA), middle(cornersB)])
  };
}

// A still tag seems to shake a little from one picture to the next: each corner moves only
// 35% of the way to where it is seen now
function smooth(id, corners) {
  var before = smoothed[id];
  if (!before) {
    smoothed[id] = corners;
    return corners;
  }
  smoothed[id] = corners.map(function (p, k) {
    return { x: 0.35 * p.x + 0.65 * before[k].x, y: 0.35 * p.y + 0.65 * before[k].y };
  });
  return smoothed[id];
}

// The 4 edges of a tag: the middle of each (x, y), its way along (tx, ty) and its way out of the
// tag (nx, ny)
function tagEdges(corners) {
  var centre = middle(corners);
  return corners.map(function (a, k) {
    var b = corners[(k + 1) % 4];
    var length = Math.hypot(b.x - a.x, b.y - a.y);
    var edge = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, tx: (b.x - a.x) / length, ty: (b.y - a.y) / length };
    edge.nx = -edge.ty;
    edge.ny = edge.tx;
    if (edge.nx * (edge.x - centre.x) + edge.ny * (edge.y - centre.y) < 0) {
      edge.nx = -edge.nx;
      edge.ny = -edge.ny;
    }
    return edge;
  });
}

// The angle of the hinge, in degrees: between the closest edges of the two tags that face each
// other (or, if none do, the closest edges)
function hingeAngle(edgesA, edgesB) {
  var closest = null;
  var closestFacing = null;
  edgesA.forEach(function (ea) {
    edgesB.forEach(function (eb) {
      var dx = eb.x - ea.x;
      var dy = eb.y - ea.y;
      var gap = Math.hypot(dx, dy);
      var facing = 1;
      if (gap > 1e-6) facing = Math.min((ea.nx * dx + ea.ny * dy) / gap, -(eb.nx * dx + eb.ny * dy) / gap);
      var along = Math.min(1, Math.abs(ea.tx * eb.tx + ea.ty * eb.ty));
      var hinge = { gap: gap, angle: Math.acos(along) * 180 / Math.PI };
      if (!closest || gap < closest.gap) closest = hinge;
      if (facing > 0.05 && (!closestFacing || gap < closestFacing.gap)) closestFacing = hinge;
    });
  });
  return (closestFacing || closest).angle;
}

// The mean side of a tag, in pixels
function meanSide(corners) {
  var sum = 0;
  corners.forEach(function (a, k) {
    var b = corners[(k + 1) % 4];
    sum += Math.hypot(b.x - a.x, b.y - a.y);
  });
  return sum / 4;
}

// The point some pixels out of a tag, from the middle of one of its edges
function beyond(edge, pixels) {
  return { x: edge.x + edge.nx * pixels, y: edge.y + edge.ny * pixels };
}

// ---------------------------------------------------------------------------
// The tools of a pointer
// ---------------------------------------------------------------------------

// The number of a new item: its time, but never twice the same, as two pointers can start in
// the same millisecond
var lastItem = 0;
function newItem() {
  lastItem = Math.max(Date.now(), lastItem + 1);
  return lastItem;
}

// Draw: the first point starts a line in the pointer's colour; the next ones are added to it
// when they are 3 pixels from the last one. A line erased while drawn, or of another step (see
// steps.js), is not drawn on: a new one starts.
function drawLine(state, pointer, at, place) {
  state.missing = 0;
  if (state.line && (drawings.indexOf(state.line) < 0 || (state.line.properties.step || 0) !== stepNow)) state.line = null;
  if (!state.line) {
    state.line = addFeature(newItem(), 'pen', pointer.colour, 'LineString', [place, place]);
    state.lastTip = at;
  } else if (Math.hypot(at.x - state.lastTip.x, at.y - state.lastTip.y) >= 3) {
    state.line.geometry.coordinates.push(place);
    state.lastTip = at;
    showDrawings();
  }
}

// Erase: every item less than 32 pixels away goes, but not a line that a pointer is drawing
function eraseAt(at) {
  itemsAt([at.x, at.y], 32).forEach(function (item) {
    var drawn = pointerStates.some(function (state) { return state.line && state.line.properties.item === item; });
    if (!drawn) removeItem(item);
  });
}

// Select: the pointer takes the item at most 48 pixels away, and moves it with it (as Move
// does with the mouse, see drawing.js)
function moveWith(state, at, place) {
  if (!state.moving) {
    var items = itemsAt([at.x, at.y], 48);
    if (items.length > 0) state.moving = { item: items[0], features: partsToMove(items[0], [at.x, at.y]), place: place };
    return;
  }
  state.moving.features.forEach(function (feature) {
    shiftPlaces(feature.geometry.coordinates, place[0] - state.moving.place[0], place[1] - state.moving.place[1]);
  });
  state.moving.place = place;
  showDrawings();
}

// Mark: held still (within 14 pixels) for a second, the pointer puts a sticker in its colour.
// The next one needs it to have gone 20 pixels from there. Returns how much of the second has
// passed (0 to 1).
function markAt(state, pointer, at, place) {
  var now = Date.now();
  var away = !state.lastMark || Math.hypot(at.x - state.lastMark.x, at.y - state.lastMark.y) >= 20;
  if (!away || !state.hold || Math.hypot(at.x - state.hold.x, at.y - state.hold.y) > 14) {
    state.hold = { x: at.x, y: at.y, since: now };
    return 0;
  }
  var progress = (now - state.hold.since) / 1000;
  if (progress < 1) return progress;

  var sticker = makeFeature(newItem(), 'sticker', pointer.colour, 'Point', place);
  sticker.properties.shape = 'circle';
  drawings.push(sticker);
  showDrawings();
  state.lastMark = { x: at.x, y: at.y };
  state.hold = null;
  return 0;
}

// ---------------------------------------------------------------------------
// The back of a pointer: the ring of its tools
// ---------------------------------------------------------------------------

// Its two tags show the ring where they first appear; opened while their point aims at a tool,
// they choose it. (A back needs the pointer's first tag, and two different tags.)
function useBack(pointer, i, state, onPage, marks, paired) {
  var ids = pointer.ids;
  var back = (ids[0] !== null && ids[2] !== ids[3]) ? fold(ids[2], ids[3], pointer.offsetCm, onPage, state.backOpen) : null;
  if (!back) {
    if (state.ring) state.ring.remove();
    state.ring = null;
    state.backOpen = false;
    return;
  }
  paired[ids[2]] = paired[ids[3]] = true;
  if (!state.ring) {
    state.ringCentre = back.centre;
    state.ring = makeRing(back.centre, i);
  }
  if (back.open && !state.backOpen) {
    var tool = toolAimedAt(state.ringCentre, back.tip);
    if (tool) state.mode = tool.mode;
  }
  state.backOpen = back.open;
  state.ring.querySelectorAll('span').forEach(function (span) {
    span.classList.toggle('chosen', span.classList.contains(state.mode));
  });
  marks.push(mark(back.tip, toolOf(state.mode).colour, 6, back.open ? 16 : 0));
}

function toolOf(mode) {
  return pointerTools.find(function (tool) { return tool.mode === mode; });
}

// The ring of the tools, on the page: its centre, the name of the pointer above, and the four
// tools in an arc, 96 pixels from the centre
function makeRing(centre, i) {
  var ring = document.createElement('div');
  ring.className = 'tool-ring';
  ring.style.left = centre.x + 'px';
  ring.style.top = centre.y + 'px';
  var html = '<b>Pointer ' + (i + 1) + '</b>';
  pointerTools.forEach(function (tool) {
    var angle = tool.angle * Math.PI / 180;
    html += '<span class="' + tool.mode + '" style="left:' + (96 * Math.cos(angle)) + 'px; top:' + (96 * Math.sin(angle)) + 'px">' + tool.name + '</span>';
  });
  ring.innerHTML = html;
  document.body.appendChild(ring);
  return ring;
}

// The tool the point aims at, from the centre of the ring: it must be above the centre, at
// least 22 pixels from it, and at most 34° from the direction of a tool
function toolAimedAt(centre, tip) {
  var dx = tip.x - centre.x;
  var dy = tip.y - centre.y;
  if (dy >= 0 || Math.hypot(dx, dy) < 22) return null;
  var angle = Math.atan2(dy, dx) * 180 / Math.PI;
  var aimed = null;
  var nearest = 34;
  pointerTools.forEach(function (tool) {
    if (Math.abs(angle - tool.angle) <= nearest) {
      nearest = Math.abs(angle - tool.angle);
      aimed = tool;
    }
  });
  return aimed;
}

// ---------------------------------------------------------------------------
// What the tags show on the map
// ---------------------------------------------------------------------------

// A disk or a dot at a point of the page, with a dark edge (so that the light grey of Erase
// shows on a light map too), and a glow around it (0: none)
function mark(at, colour, radius, glow) {
  return {
    type: 'Feature',
    properties: { colour: colour, radius: radius, glow: glow },
    geometry: { type: 'Point', coordinates: map.unproject([at.x, at.y]).toArray() }
  };
}

// The disks and dots go on top of the map and of the drawings. After a change of layer, the map
// has lost them: they are added again.
function showPointerMarks(marks) {
  if (!map.getSource('pointer-marks')) {
    if (!map.isStyleLoaded()) return;
    map.addSource('pointer-marks', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'pointer-glows', type: 'circle', source: 'pointer-marks',
      paint: { 'circle-color': ['get', 'colour'], 'circle-radius': ['get', 'glow'], 'circle-blur': 1, 'circle-opacity': 0.45 }
    });
    map.addLayer({
      id: 'pointer-disks', type: 'circle', source: 'pointer-marks',
      paint: {
        'circle-color': ['get', 'colour'],
        'circle-radius': ['get', 'radius'],
        'circle-stroke-color': '#1f2a44',
        'circle-stroke-width': 2
      }
    });
  }
  map.getSource('pointer-marks').setData({ type: 'FeatureCollection', features: marks });
}
