// data.js: the data of the open project: places from files, like the open data of a city (its
// accidents, its trees, its cycle lanes), shown with the results (see results.js), beside what
// the participants drew. Import, in the Data menu, reads files: a table (CSV) with a point in
// its 'lon' and 'lat' columns, or a line or an area in its 'geometry_wkt' column; or GeoJSON.
// Only what is in the area of the project is kept: the box around its printed sheet, else
// around the map as it is on the screen. So a file of the whole city gives the places of the
// project's map, and the file itself is not changed.
//
// Points become stickers, lines become pen lines and areas (polygons) become areas, each data in
// its own colour, with what the file says of them (its other columns) in their properties. But a
// file of digitized drawings says the colour and the shape of each one: they are kept (see
// keepType), so its green triangles are counted with those of the photos.
//
// The data of a project are kept in the database of the browser, under 'data-' and the key of
// the project. Each is { name, colour, drawings }: its name is the name of its file.

var dataSets = [];   // the data of the open project

// The colours of the data, one each, in turn. They are not those of the drawing tools: a type
// of the results is a colour and a shape, so a data in red would be counted with the red
// stickers of the participants.
var dataColours = ['#7c3aed', '#0e7490', '#a16207', '#db2777', '#475569', '#65a30d'];

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

// Import: the files chosen are read one after the other, and cut to the area of the project
function importData(input) {
  var files = [];
  for (var i = 0; i < input.files.length; i++) files.push(input.files[i]);
  input.value = '';   // so the same files can be chosen again
  readDataFile(files, 0, projectArea(), []);
}

// Reads the file number n, then the next one. 'nothing': the names of the files that gave
// nothing, the only ones a message tells of, at the end (the others show on the map).
function readDataFile(files, n, box, nothing) {
  if (n === files.length) {
    keepInBrowser('data-' + projects[current].key, dataSets);
    showResults();
    showMessage(nothing.length > 0 ? 'Nothing for this map in: ' + nothing.join(', ') + '.' : '');
    return;
  }
  var name = files[n].name.replace(/\.[^.]*$/, '');   // its name, without '.csv'

  files[n].text().then(function (text) {
    var kept = [];   // the features of the file that are in the box
    try {
      if (/\.csv$/i.test(files[n].name)) {
        cutTable(text, box, kept);
      } else {
        var file = JSON.parse(text);
        (file.features || []).forEach(function (feature) {
          cutPieces(feature.geometry, feature.properties || {}, box, kept);
        });
      }
    } catch (error) {
      kept = [];
      name = name + ' (could not be read)';
    }

    if (kept.length > 0) addData(name, kept);
    else nothing.push(name);
    readDataFile(files, n + 1, box, nothing);
  });
}

// The area of the open project, as a box [west, south, east, north] in degrees: around its
// printed sheet, else around the map on the screen
function projectArea() {
  if (printed && printed.corners) {
    var lngs = printed.corners.map(function (c) { return c[0]; });
    var lats = printed.corners.map(function (c) { return c[1]; });
    return [Math.min.apply(null, lngs), Math.min.apply(null, lats), Math.max.apply(null, lngs), Math.max.apply(null, lats)];
  }
  var bounds = map.getBounds();
  return [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
}

// Does the box around these places [longitude, latitude] meet the box? (An area larger than
// the box, around it, meets it too.)
function meetsBox(places, box) {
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
  return west <= box[2] && east >= box[0] && south <= box[3] && north >= box[1];
}

// Adds the data to the project, at the end of the row: in its own colour, but for the drawings
// that have a type already. Data of the same name is replaced, and keeps its colour: so a file
// can be imported again, after the area changed.
function addData(name, features) {
  var colour = null;
  for (var i = inputs.length - 1; i >= 0; i--) {
    if (inputs[i].data && inputs[i].name === name) {
      colour = inputs[i].data.colour;
      dataSets.splice(dataSets.indexOf(inputs[i].data), 1);
      inputs.splice(i, 1);
    }
  }
  if (!colour) colour = freeColour();

  features.forEach(function (feature) {
    if (keepType(feature.properties)) return;
    if (feature.geometry.type === 'Point') {
      feature.properties.tool = 'sticker';
      feature.properties.shape = 'circle';
    } else if (feature.geometry.type === 'LineString') {
      feature.properties.tool = 'pen';
    } else {
      feature.properties.tool = 'area';
    }
    feature.properties.colour = colour;
  });
  var data = { name: name, colour: colour, drawings: features };
  dataSets.push(data);
  inputs.push({ name: name, drawings: features, shown: true, data: data });
}

// Does the file say what this is: a drawing, with its colour and its shape? Then they are kept.
// Two kinds of files do: those of Export ('tool', 'colour'), and those of the digitizer of the
// first version of this app, in other words ('kind', 'color'), put here in those of this one.
function keepType(about) {
  if (about.kind === 'sticker' || about.kind === 'line') {
    about.tool = (about.kind === 'line') ? 'pen' : 'sticker';
    about.colour = about.color;
  }
  var tools = ['sticker', 'pen', 'text', 'path', 'pin', 'label', 'reach', 'area'];
  return tools.indexOf(about.tool) >= 0 && /^#[0-9a-f]{6}$/i.test(about.colour);
}

// The first colour that no data of the project has; when all are taken, they are used again
function freeColour() {
  var used = dataSets.map(function (data) { return data.colour; });
  var free = dataColours.filter(function (colour) { return used.indexOf(colour) < 0; });
  return (free.length > 0) ? free[0] : dataColours[dataSets.length % dataColours.length];
}

// ---------------------------------------------------------------------------
// Reading the files
// ---------------------------------------------------------------------------

// The rows of a table (CSV), cut to the box. A row is a point, in its 'lon' and 'lat' columns,
// or else a line or an area in its 'geometry_wkt' column (see wktGeometry). Its other columns
// are what is said of it.
function cutTable(text, box, kept) {
  var lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);   // \uFEFF: a mark some programs put at the start
  var header = csvValues(lines[0]);
  var lon = header.indexOf('lon');
  var lat = header.indexOf('lat');
  var wkt = header.indexOf('geometry_wkt');

  for (var i = 1; i < lines.length; i++) {
    if (lines[i] === '') continue;
    var values = csvValues(lines[i]);
    var geometry = null;
    if (lon >= 0 && lat >= 0 && values[lon] !== '') {
      geometry = { type: 'Point', coordinates: [Number(values[lon]), Number(values[lat])] };
    } else if (wkt >= 0 && values[wkt]) {
      geometry = wktGeometry(values[wkt]);
    }
    var about = {};
    for (var k = 0; k < header.length; k++) {
      if (k !== lon && k !== lat && k !== wkt) about[header[k]] = values[k];
    }
    cutPieces(geometry, about, box, kept);
  }
}

// The values of one line of a table (CSV), split at its commas. A value in quotes may hold
// commas ("LINESTRING (2.39 48.88, 2.40 48.89)"), and two quotes in it are one quote.
function csvValues(line) {
  if (line.indexOf('"') < 0) return line.split(',');   // no quotes: quicker
  var values = [];
  var value = '';
  var quoted = false;
  for (var i = 0; i < line.length; i++) {
    var c = line[i];
    if (quoted && c === '"' && line[i + 1] === '"') {
      value += '"';
      i++;
    } else if (c === '"') {
      quoted = !quoted;
    } else if (c === ',' && !quoted) {
      values.push(value);
      value = '';
    } else {
      value += c;
    }
  }
  values.push(value);
  return values;
}

// A geometry written as WKT, like 'LINESTRING (2.394 48.886, 2.395 48.887)', in GeoJSON. Each
// innermost pair of brackets holds a point, the points of a line, or a ring of an area (its
// edge, then the edges of its holes), as 'longitude latitude' separated by commas. A
// MULTIPOLYGON has several areas, each in its own brackets: '(((edge), (hole)), ((edge)))'.
function wktGeometry(text) {
  var kind = text.trim().split(/[\s(]/)[0].toUpperCase();   // the word before the brackets
  if (kind === 'MULTIPOLYGON') {
    var areas = text.match(/\(\s*\([^()]*\)(\s*,\s*\([^()]*\))*\s*\)/g) || [];   // each '((edge), (hole))'
    return (areas.length === 0) ? null : { type: 'MultiPolygon', coordinates: areas.map(wktGroups) };
  }
  var groups = wktGroups(text);
  if (groups.length === 0) return null;   // an empty geometry: 'LINESTRING EMPTY'
  if (kind === 'POINT') return { type: 'Point', coordinates: groups[0][0] };
  if (kind === 'LINESTRING') return { type: 'LineString', coordinates: groups[0] };
  if (kind === 'MULTILINESTRING') return { type: 'MultiLineString', coordinates: groups };
  if (kind === 'POLYGON') return { type: 'Polygon', coordinates: groups };
  return null;   // another kind: not read
}

// The places in each innermost pair of brackets of WKT text: [[[longitude, latitude], …], …]
function wktGroups(text) {
  return (text.match(/\([^()]*\)/g) || []).map(function (group) {
    return group.slice(1, -1).split(',').map(function (pair) {
      var xy = pair.trim().split(/\s+/);
      return [Number(xy[0]), Number(xy[1])];
    });
  });
}

// Adds to 'kept' the points, lines and areas of a geometry (GeoJSON) that meet the box (a line
// or an area: the box around it). A MultiLineString is several lines, a MultiPolygon several
// areas.
function cutPieces(geometry, about, box, kept) {
  if (!geometry) return;
  var pieces = [];
  if (geometry.type === 'Point' || geometry.type === 'LineString' || geometry.type === 'Polygon') {
    pieces = [geometry];
  } else if (geometry.type === 'MultiLineString') {
    pieces = geometry.coordinates.map(function (line) { return { type: 'LineString', coordinates: line }; });
  } else if (geometry.type === 'MultiPolygon') {
    pieces = geometry.coordinates.map(function (rings) { return { type: 'Polygon', coordinates: rings }; });
  }

  for (var i = 0; i < pieces.length; i++) {
    var places = pieces[i].coordinates;                                  // the points of a line
    if (pieces[i].type === 'Point') places = [pieces[i].coordinates];    // the point itself
    if (pieces[i].type === 'Polygon') places = pieces[i].coordinates[0]; // the edge of an area
    if (meetsBox(places, box)) {
      kept.push({ type: 'Feature', properties: Object.assign({}, about), geometry: pieces[i] });
    }
  }
}

// ---------------------------------------------------------------------------
// Deleting
// ---------------------------------------------------------------------------

// The trash can of a data, in the Data menu: the popup asks first
function askDeleteData(i) {
  askDelete('Delete this data?',
            inputs[i].name + ' will be removed from this project. The file it came from is not changed.',
            function () { deleteData(i); });
}

// The data is forgotten
function deleteData(i) {
  showMessage(inputs[i].name + ' was deleted.');
  dataSets.splice(dataSets.indexOf(inputs[i].data), 1);
  inputs.splice(i, 1);
  keepInBrowser('data-' + projects[current].key, dataSets);
  showResults();
}
