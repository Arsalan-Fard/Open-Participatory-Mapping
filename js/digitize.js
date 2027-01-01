// digitize.js: the Digitize overlay. It opens over the map, on the printed sheet of the open
// project. Its photos (photos of the sheet, filled in by groups of people) are in a row: one is
// laid on the map, what was drawn on it is found (see vision.js) and becomes drawings, that the
// tools can fix. Its bar has the tools, Digitize again, how much of the photo and of the
// drawings shows, and Import and Export, for the whole project (the Project menu has them too,
// for a project that has no generated map yet).
//
// The photos of each printed sheet are kept in the database of the browser, with their
// drawings, under 'photos-' and the name of the picture of the sheet: a list of
// { name, picture, drawings }. Each picture is kept under its own name.

var digitizing = false;   // is the overlay open?
var photos = [];          // the photos of the printed sheet of the open project (see loadResults)
var chosen = -1;          // the place in that list of the photo on the map, or -1 for none

// The Tools of the bar: they move into the bar of the overlay while it is open
var toolsTool = document.getElementById('tools-tool');

// The Digitize button of the bar: the overlay opens, on the printed sheet of the project
function openDigitize() {
  if (!printed || !printed.corners) {
    showMessage('Generate the map first (Generate, then PDF or Word): Digitize lays the photos of the printed sheet on it.');
    return;
  }
  stopRecording();
  closeSteps();       // the moves of the map in Digitize are not those of a step
  chooseTool(null);   // the tool drew on the project: it is put away
  openMenu(null);

  digitizing = true;
  document.body.classList.add('digitizing');   // the overlay shows, the bar of the page hides (see digitize.css)
  var bar = document.getElementById('digitize-bar');
  bar.insertBefore(toolsTool, bar.firstChild);
  showResultLayers('none');
  loadOpenCv();

  // The map shows the sheet in the window of the overlay, left of its column of photos
  map.fitBounds([printed.corners[3], printed.corners[1]],
                { padding: { top: 60, bottom: 150, left: 60, right: 220 }, duration: 0 });

  choosePhoto(photos.length - 1);   // the last photo added
  showOpacity();
  showMessage(photos.length === 0 ? 'Add the photos of the printed sheet: the + on the right.' : '');
}

// The x button of the overlay: it closes, and the map shows the project and its results again
function closeDigitize() {
  savePhotos();
  choosePhoto(-1);

  digitizing = false;
  document.body.classList.remove('digitizing');
  document.getElementById('main-bar').insertBefore(toolsTool, document.getElementById('after-tools'));
  chooseTool(null);
  openMenu(null);

  drawings = projectDrawings;
  showDrawings();
  showOpacity();        // the drawings of the project show fully
  showResultLayers('visible');
  gatherInputs();       // the photos may have changed
  showMessage('');
}

// Shows or hides the results on the map: 'visible' or 'none'
function showResultLayers(visibility) {
  for (var i = 0; i < resultLayers.length; i++) {
    map.setLayoutProperty(resultLayers[i], 'visibility', visibility);
  }
}

// OpenCV, a library of computer vision made for the browser, finds the sheet on a photo and
// what was drawn on it (see vision.js). It is large (about 10 MB): it is only downloaded the
// first time the overlay opens (see whenOpenCvReady in vision.js).
function loadOpenCv() {
  if (document.getElementById('opencv')) return;
  var script = document.createElement('script');
  script.id = 'opencv';
  script.src = 'https://docs.opencv.org/4.10.0/opencv.js';
  document.head.appendChild(script);
}

// ---------------------------------------------------------------------------
// Pictures
// ---------------------------------------------------------------------------

// Each picture kept in the browser gets an address in this page, to be shown by an <img>
// or by the map. It is made once, the first time it is asked for.
var addresses = {};

// Gives the address of a kept picture to 'done' (null if the picture is not kept)
function pictureAddress(key, done) {
  if (addresses[key]) {
    done(addresses[key]);
    return;
  }
  findInBrowser(key, function (picture) {
    if (picture) addresses[key] = URL.createObjectURL(picture);
    done(addresses[key] || null);
  });
}

// Loads a picture from its address, then gives it to 'done' as a canvas
function loadCanvas(address, done) {
  var image = new Image();
  image.onload = function () {
    var canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext('2d').drawImage(image, 0, 0);
    done(canvas);
  };
  image.src = address;
}

// The map of the printed sheet, cut out of the picture of the sheet, given to 'done' as a
// canvas (vision.js makes it as large as each photo). It is made once for each sheet.
var sheetMap = null;
var sheetMapName = null;

function getSheetMap(done) {
  if (sheetMapName === printed.picture) {
    done(sheetMap);
    return;
  }
  pictureAddress(printed.picture, function (address) {
    if (!address) {
      showMessage('The picture of the printed sheet is missing in this browser: generate the map again.');
      return;
    }
    var image = new Image();
    image.onload = function () {
      sheetMap = document.createElement('canvas');
      sheetMap.width = Math.round(printed.area[2]);
      sheetMap.height = Math.round(printed.area[3]);
      sheetMap.getContext('2d').drawImage(image, printed.area[0], printed.area[1], printed.area[2], printed.area[3],
                                          0, 0, sheetMap.width, sheetMap.height);
      sheetMapName = printed.picture;
      done(sheetMap);
    };
    image.src = address;
  });
}

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

// Fills the column of photos: each photo is a small picture with its name, and its trash can
// in its corner
function showPhotos() {
  var list = document.getElementById('photo-list');
  list.innerHTML = '';

  for (var i = 0; i < photos.length; i++) {
    var box = document.createElement('div');
    box.className = 'entry';
    box.innerHTML =
      '<button class="trash" title="Delete this photo" onclick="askDeletePhoto(' + i + ')">' + trashIcon + '</button>' +
      '<button onclick="choosePhoto(' + i + ')"><img alt=""><span></span></button>';

    var button = box.lastChild;
    button.lastChild.textContent = photos[i].name;
    button.title = photos[i].name;
    if (i === chosen) button.className = 'chosen';
    showSmallPicture(button.firstChild, photos[i].picture);

    list.appendChild(box);
  }

  list.parentNode.classList.toggle('long', list.scrollHeight > list.clientHeight);
}

// Puts a kept picture in an <img>, when the browser has found it
function showSmallPicture(img, key) {
  pictureAddress(key, function (address) {
    if (address) img.src = address;
  });
}

// The name of the photo on the map, just above the top left corner of its picture.
// A marker of the map: it stays at that corner when the map moves.
var photoLabel = document.createElement('div');
photoLabel.className = 'photo-label';
var photoMarker = new maplibregl.Marker({ element: photoLabel, anchor: 'bottom-left', offset: [0, -6] });

// Shows one photo on the map, with its drawings and its name (-1: none)
function choosePhoto(i) {
  chosen = i;
  drawings = (i >= 0) ? photos[i].drawings : [];
  showDrawings();
  showPhotos();

  if (i < 0) {
    photoMarker.remove();
    if (map.getLayer('photo')) {
      map.removeLayer('photo');
      map.removeSource('photo');
    }
    return;
  }

  photoLabel.textContent = photos[i].name;
  photoMarker.setLngLat(printed.corners[0]).addTo(map);   // corners: top left first

  var key = photos[i].picture;
  pictureAddress(key, function (address) {
    // The user may have chosen another photo meanwhile
    if (address && chosen >= 0 && photos[chosen].picture === key) showPhotoOnMap(address);
  });
}

// Lays a straightened photo on the map, on the place of the map of its sheet,
// below the drawings
function showPhotoOnMap(address) {
  var source = map.getSource('photo');
  if (source) {
    source.updateImage({ url: address, coordinates: printed.corners });
  } else {
    map.addSource('photo', { type: 'image', url: address, coordinates: printed.corners });
    map.addLayer({
      id: 'photo', type: 'raster', source: 'photo',
      paint: { 'raster-fade-duration': 0 }
    }, 'draw-areas');   // just below the first layer of the drawings
    showOpacity();
  }
}

// The + of the row: the photos chosen in the file window are added, one after the other
function addPhotos(input) {
  var files = [];
  for (var i = 0; i < input.files.length; i++) files.push(input.files[i]);
  input.value = '';   // so the same photos can be chosen again

  showMessage('Getting OpenCV ready…');
  whenOpenCvReady(function () {
    addPhoto(files, 0, []);
  });
}

// Adds the photo number n of the list, then the next one. 'report' gathers a sentence
// for each photo, shown at the end.
function addPhoto(files, n, report) {
  if (n >= files.length) {
    showMessage(report.join('   ·   '));
    return;
  }

  var file = files[n];
  showMessage('Finding the sheet on ' + file.name + ' (' + (n + 1) + ' of ' + files.length + ')…');

  var image = new Image();
  image.onerror = function () {
    report.push(file.name + ': this file is not a picture.');
    addPhoto(files, n + 1, report);
  };
  image.onload = function () {
    var result = straightenPhoto(image, printed);
    URL.revokeObjectURL(image.src);

    if (result.problem) {
      report.push(file.name + ': ' + result.problem);
      addPhoto(files, n + 1, report);
      return;
    }

    // The page stops while the drawings are looked for: the message is shown first
    showMessage('Finding the drawings on ' + file.name + ' (' + (n + 1) + ' of ' + files.length + '): about a minute…');
    setTimeout(function () {
      getSheetMap(function (sheetMap) {
        var found = findDrawings(result.canvas, sheetMap, printed);
        var photo = { name: file.name, picture: 'photo-' + Date.now(), drawings: toDrawings(found) };
        report.push(file.name + ': ' + saying(found, result.tags));

        // The photo, lined up with the sheet, is kept as WebP, a small kind of file that keeps
        // the see-through parts (a browser that can't write WebP writes PNG instead)
        found.photo.toBlob(function (picture) {
          keepInBrowser(photo.picture, picture);
          addresses[photo.picture] = URL.createObjectURL(picture);

          photos.push(photo);
          choosePhoto(photos.length - 1);
          savePhotos();
          addPhoto(files, n + 1, report);
        }, 'image/webp', 0.9);
      });
    }, 50);
  };
  image.src = URL.createObjectURL(file);
}

// A sentence that says what was found
function saying(found, tags) {
  var text = found.stickers.length + ' sticker' + (found.stickers.length === 1 ? '' : 's') + ' and ' +
             found.lines.length + ' line' + (found.lines.length === 1 ? '' : 's') + ' found';
  if (tags) text = text + ' (' + tags + ' tags)';
  return text;
}

// Turns what vision.js found, in pixels of the straightened photo, into drawings on the map.
// They are marked 'found', so that Digitize again knows them from what was drawn by hand.
function toDrawings(found) {
  var list = [];
  var item = Date.now();

  for (var i = 0; i < found.stickers.length; i++) {
    var sticker = found.stickers[i];
    var feature = makeFeature(item++, 'sticker', sticker.colour, 'Point', toPlace(sticker.x, sticker.y, found));
    feature.properties.shape = sticker.shape;
    feature.properties.found = true;
    list.push(feature);
  }

  for (var j = 0; j < found.lines.length; j++) {
    var line = found.lines[j];
    var places = [];
    for (var k = 0; k < line.points.length; k++) places.push(toPlace(line.points[k][0], line.points[k][1], found));
    var pen = makeFeature(item++, 'pen', line.colour, 'LineString', places);
    pen.properties.found = true;
    list.push(pen);
  }
  return list;
}

// The place on the earth [longitude, latitude] of a pixel of the straightened photo ('size':
// its width and height). The map of a sheet is a rectangle on the flat plane of web maps (called
// 'Mercator'), so the place is found there, in proportion between the corners of the sheet.
function toPlace(x, y, size) {
  var topLeft = maplibregl.MercatorCoordinate.fromLngLat(printed.corners[0]);
  var bottomRight = maplibregl.MercatorCoordinate.fromLngLat(printed.corners[2]);
  var place = new maplibregl.MercatorCoordinate(
    topLeft.x + (bottomRight.x - topLeft.x) * (x + 0.5) / size.width,
    topLeft.y + (bottomRight.y - topLeft.y) * (y + 0.5) / size.height);
  return place.toLngLat().toArray();
}

// Digitize again: looks for the drawings of the photo on the map again. What was found before
// is replaced; what was drawn by hand stays.
function digitizeAgain() {
  if (chosen < 0) {
    showMessage('Add a photo first: the + below.');
    return;
  }
  var key = photos[chosen].picture;
  showMessage('Finding the drawings again: about a minute…');

  whenOpenCvReady(function () {
    pictureAddress(key, function (address) {
      // A project imported from a file without images has its drawings, not its photos
      if (!address) {
        showMessage('This photo is not in this browser: import the file with images.');
        return;
      }
      loadCanvas(address, function (photo) {
        getSheetMap(function (sheetMap) {
          var found = findDrawings(photo, sheetMap, printed);

          var byHand = [];
          for (var i = 0; i < drawings.length; i++) {
            if (!drawings[i].properties.found) byHand.push(drawings[i]);
          }
          drawings = byHand.concat(toDrawings(found));
          showDrawings();
          showMessage(saying(found));
        });
      });
    });
  });
}

// ---------------------------------------------------------------------------
// Keeping the photos
// ---------------------------------------------------------------------------

var photoTimer;

// A change of the drawings of the photo shown (see drawingsChanged in project.js). They are
// kept half a second later: a pen line changes at each move of the mouse, it is kept once, at
// the end.
function photoChanged() {
  if (chosen < 0) return;
  photos[chosen].drawings = drawings;
  clearTimeout(photoTimer);
  photoTimer = setTimeout(savePhotos, 500);
}

// Keeps the list of photos of the printed sheet, with their drawings
function savePhotos() {
  clearTimeout(photoTimer);
  keepInBrowser('photos-' + printed.picture, photos);
}

// The trash can of a photo: the popup asks first
function askDeletePhoto(i) {
  askDelete('Delete this photo?',
            photos[i].name + ' and its drawings will be removed. This cannot be undone.',
            function () { deletePhoto(i); });
}

// The photo and its picture are forgotten
function deletePhoto(i) {
  forgetInBrowser(photos[i].picture);
  photos.splice(i, 1);

  if (i < chosen) {
    chosen = chosen - 1;   // the photo on the map has moved one place to the left
    showPhotos();
  } else if (i === chosen) {
    choosePhoto(Math.min(i, photos.length - 1));   // the one that took its place
  } else {
    showPhotos();
  }
  savePhotos();
}

// ---------------------------------------------------------------------------
// View
// ---------------------------------------------------------------------------

// The two sliders of the overlay: how much the photo and the drawings show (0 to 100).
// Without the overlay, the drawings show fully.
function showOpacity() {
  var photo = document.getElementById('photo-opacity').value / 100;
  var drawn = digitizing ? document.getElementById('drawing-opacity').value / 100 : 1;

  if (map.getLayer('photo')) map.setPaintProperty('photo', 'raster-opacity', photo);
  map.setPaintProperty('draw-lines', 'line-opacity', 0.95 * drawn);
  map.setPaintProperty('draw-stickers', 'icon-opacity', drawn);
  map.setPaintProperty('draw-texts', 'text-opacity', drawn);
}

// ---------------------------------------------------------------------------
// Export and Import
// ---------------------------------------------------------------------------

// Export: what was drawn for the open project (on the photos of its sheet, and in its workshop
// sessions), and its data (see data.js), in one GeoJSON file. Each drawing says which project,
// and which photo, session or data, it comes from, so map programs (QGIS, uMap…) can use the
// file. The file also has what Import needs to open it again, under 'app' (map programs leave
// it aside): the project (with its steps and its own drawings), its photos, its sessions and
// its data. With images, it has the picture of the generated map and the photos too, each
// written as text (a 'data URL': the bytes of the picture, as letters).
function exportDrawings(withImages) {
  keepChanges();
  var project = projects[current];
  var file = {
    type: 'FeatureCollection',
    features: [],
    app: { project: project, photos: [], sessions: [], data: [], pictures: {} }
  };
  var keys = printed ? [printed.picture] : [];   // the pictures to put in, with images
  for (var i = 0; i < photos.length; i++) {
    file.app.photos.push({ name: photos[i].name, picture: photos[i].picture });
    addToFile(file, photos[i].drawings, { project: project.name, photo: photos[i].name });
    keys.push(photos[i].picture);
  }
  for (var j = 0; j < sessions.length; j++) {
    file.app.sessions.push({ name: sessions[j].name, start: sessions[j].start, end: sessions[j].end });
    addToFile(file, sessions[j].drawings, { project: project.name, session: sessions[j].name });
  }
  for (var d = 0; d < dataSets.length; d++) {
    file.app.data.push({ name: dataSets[d].name, colour: dataSets[d].colour });
    addToFile(file, dataSets[d].drawings, { project: project.name, data: dataSets[d].name });
  }

  var name = 'Project ' + project.name;
  if (!withImages) {
    giveFile(file, name + '.geojson');
    return;
  }
  showMessage('Putting the photos in the file…');
  picturesAsText(keys, 0, file.app.pictures, function () {
    showMessage('');
    giveFile(file, name + ' with images.geojson');
  });
}

// Adds a copy of these drawings to the file, each with where it comes from (in 'from')
function addToFile(file, drawings, from) {
  for (var i = 0; i < drawings.length; i++) {
    var feature = JSON.parse(JSON.stringify(drawings[i]));
    for (var name in from) feature.properties[name] = from[name];
    file.features.push(feature);
  }
}

// Gives a file to the user: the browser saves it in the Downloads folder
function giveFile(file, name) {
  var link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/geo+json' }));
  link.download = name;
  link.click();
}

// Writes the pictures of these keys as text into 'pictures', one after the other, then calls 'done'
function picturesAsText(keys, n, pictures, done) {
  if (n === keys.length) {
    done();
    return;
  }
  findInBrowser(keys[n], function (picture) {
    if (!picture) {
      picturesAsText(keys, n + 1, pictures, done);
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      pictures[keys[n]] = reader.result;
      picturesAsText(keys, n + 1, pictures, done);
    };
    reader.readAsDataURL(picture);
  });
}

// Import: the files chosen in the file window are read one after the other. Each adds its
// project to the list, with its photos, its sessions and their drawings, and its pictures
// (when it has them). A project that this browser has already (the same key) is replaced by the
// one of the file. The overlay closes, if it is open; at the end, the last project added opens,
// with its results on the map. A file of API keys gives its keys (see streetview.js).
var importedKeys = false;   // was there a file of keys?

function importFiles(input) {
  var files = [];
  for (var i = 0; i < input.files.length; i++) files.push(input.files[i]);
  input.value = '';   // so the same files can be chosen again
  importedKeys = false;
  if (digitizing) closeDigitize();
  saveProject();
  showMessage('Importing…');
  importFile(files, 0, -1);
}

// Imports the file number n, then the next one. 'place': where the last project added is in the list.
function importFile(files, n, place) {
  if (n === files.length) {
    if (place < 0) {
      // (the file of keys says itself whether its key works)
      if (!importedKeys) showMessage('These files were not made by Export.');
      return;
    }
    localStorage.setItem('projects', JSON.stringify(projects));
    openProject(place);   // not saved first: the open project may have been replaced
    showMessage('Project ' + projects[place].name + ' was imported.');
    return;
  }

  files[n].text().then(function (text) {
    var file = null;
    try {
      file = JSON.parse(text);
    } catch (error) {
      file = null;   // not JSON
    }

    // A file of keys, like { "apiKeys": { "google": "…" } }: the key is kept in this browser
    if (file && file.apiKeys) {
      if (file.apiKeys.google) setGoogleKey(file.apiKeys.google);
      importedKeys = true;
      importFile(files, n + 1, place);
      return;
    }
    // Files made before projects were named so call the project 'id'
    var project = file && file.app && (file.app.project || file.app.id);
    if (!project) {
      importFile(files, n + 1, place);   // not a file made by Export
      return;
    }

    keepPictures(Object.keys(file.app.pictures), 0, file.app.pictures, function () {
      // Each drawing goes back to its photo, its session or its data, without what Export
      // added to it
      var photoList = file.app.photos;
      var sessionList = file.app.sessions || [];   // files made before sessions have none
      var dataList = file.app.data || [];          // nor before data
      for (var p = 0; p < photoList.length; p++) photoList[p].drawings = [];
      for (var s = 0; s < sessionList.length; s++) sessionList[s].drawings = [];
      for (var d = 0; d < dataList.length; d++) dataList[d].drawings = [];
      for (var f = 0; f < file.features.length; f++) {
        var feature = file.features[f];
        var properties = feature.properties;
        // (A drawing of data may also say the photo or the session it was made in, in the file
        // it came from: it only goes back to its data)
        for (var q = 0; q < photoList.length; q++) {
          if (!properties.data && photoList[q].name === properties.photo) photoList[q].drawings.push(feature);
        }
        for (var r = 0; r < sessionList.length; r++) {
          if (!properties.data && sessionList[r].name === properties.session) sessionList[r].drawings.push(feature);
        }
        for (var u = 0; u < dataList.length; u++) {
          if (dataList[u].name === properties.data) dataList[u].drawings.push(feature);
        }
        delete properties.project;
        delete properties.id;
        delete properties.photo;
        delete properties.session;
        delete properties.data;
      }

      // A project of a file made before keys were used takes the name of its printed sheet
      if (!project.key) project.key = project.printed.picture;
      if (project.printed) keepInBrowser('photos-' + project.printed.picture, photoList);
      keepInBrowser('sessions-' + project.key, sessionList);
      keepInBrowser('data-' + project.key, dataList);

      var at = projects.length;
      for (var i = 0; i < projects.length; i++) {
        if (projects[i].key === project.key) at = i;
      }
      projects[at] = project;
      importFile(files, n + 1, at);
    });
  });
}

// Puts the pictures written as text back into the database, one after the other.
// fetch reads a data URL as it reads an address: it gives the picture back.
function keepPictures(keys, n, pictures, done) {
  if (n === keys.length) {
    done();
    return;
  }
  fetch(pictures[keys[n]])
    .then(function (answer) { return answer.blob(); })
    .then(function (picture) {
      keepInBrowser(keys[n], picture);
      keepPictures(keys, n + 1, pictures, done);
    });
}
