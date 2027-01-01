// camera.js: the camera of the workshop, and the printed tags it sees.
//
// The camera looks down at the table. It is a phone with the IP Webcam app, or a webcam of this
// computer. The page shows the phone's video (http://<its address>/video) and reads its photos
// (/shot.jpg): the app allows any page to read them. OpenCV (see vision.js) finds the tags
// (AprilTags 16h5) in each picture, the way
// the first version of this app did it (its backend/detection.py).
//
// The Camera window (Workshop menu) shows what the camera sees, with the tags it finds, where
// the projected page is in its view (see display.js), and the settings of the camera and of the
// search. The camera only runs while this window is open, or while a session is recorded: the
// tags then act on the map (see pointers.js).

// What is kept in this browser: the camera chosen, its settings, and the settings of the search
var camera = {
  source: '',               // 'phone' or 'webcam', once one has been seen working; '' before
  address: '',              // the phone's address, like 192.168.1.20:8080
  webcam: '',               // which webcam: its id in this browser ('' for the first one)
  resolution: '1920x1080',
  exposureAuto: 1,
  exposure: 8,              // in milliseconds (8 ms is dark, but the tags stay sharp under a projector)
  focusAuto: 1,
  focus: 1,                 // in diopters, 1 / metres: higher focuses nearer
  winMax: 53,               // the search, with the values the first version found best for the tags
  poly: 100,
  minPerim: 10,
  pixCell: 8,
  upscale: 0,               // the second search, in small parts made larger (off: it is slow)
  upTarget: 190,
  upMinSide: 12,
  upMaxSide: 110
};
var keptCamera = JSON.parse(localStorage.getItem('camera') || '{}');
for (var key in keptCamera) camera[key] = keptCamera[key];

function keepCamera() {
  localStorage.setItem('camera', JSON.stringify(camera));
}

var cameraOpen = false;   // is the Camera window open?
var cameraOn = false;     // do pictures come from the camera?
var cameraKind = '';      // the camera that is running now: 'phone', 'webcam' or ''
var tags = [];            // the tags found in the last picture (see findTags)

// The two kinds of camera have each their own element: an image for the phone's video, a video
// for the webcam. Only the one of the camera that runs shows.
var phoneView = document.getElementById('phone-view');
var webcamView = document.getElementById('webcam-view');

// The search reads photos of the phone, not its video: Firefox shows the video, but gives the
// page no picture of it (a video of this kind never ends loading, and Firefox only gives a
// picture of what has). The phone sends the picture it has now at /shot.jpg; the next one is
// asked for as soon as one is read (see findTags).
var phoneShot = new Image();
phoneShot.crossOrigin = 'anonymous';
var shotIsNew = false;   // has a photo come that was not searched yet?
phoneShot.onload = function () { shotIsNew = true; };
phoneShot.onerror = function () { setTimeout(askPhoneShot, 500); };   // one lost: ask again

function askPhoneShot() {
  if (cameraKind !== 'phone' || !cameraOn) return;
  phoneShot.src = 'http://' + camera.address + '/shot.jpg?' + Date.now();
}

// ---------------------------------------------------------------------------
// The window
// ---------------------------------------------------------------------------

// Workshop, then Camera: the window opens, with the camera, the display and the settings
function openCamera() {
  openMenu(null);
  var popup = document.getElementById('camera-popup');
  if (!popup.open) popup.showModal();
  cameraOpen = true;
  showCameraSettings();
  startCamera();
  if (!camera.source) showCameraNote('Choose the phone or a webcam below.');
  showDisplayText(cornerPlaces.indexOf(null) < 0 ? 'Defined ✓' : 'Not defined yet: Auto, or Manual.');
  chooseCorner(null);
}

// The x button (or Esc): the window closes, and the camera stops (unless the tags are in use)
function closeCamera() {
  stopGrid();
  finding = false;   // a Find under way stops (see findPhone)
  cameraOpen = false;
  if (!tagsOn) stopCamera();
  document.getElementById('camera-popup').close();
}

// The kept camera starts, if it is not running yet, and the tags are looked for in its pictures
function startCamera() {
  loadOpenCv();
  if (!cameraKind && camera.source === 'phone') connectPhone();
  if (!cameraKind && camera.source === 'webcam') connectWebcam();
  lookForTags();
}

// A line over the camera view, when there is no picture: what to do ('' takes it away)
function showCameraNote(text) {
  var note = document.getElementById('camera-note');
  note.textContent = text;
  note.hidden = !text;
}

// The settings take the kept values. A slider shows its value beside it.
function showCameraSettings() {
  document.getElementById('phone-address').value = camera.address;
  document.getElementById('phone-button').classList.toggle('chosen', camera.source === 'phone');
  document.getElementById('webcam-button').classList.toggle('chosen', camera.source === 'webcam');
  var inputs = document.querySelectorAll('#camera-popup [data-key]');
  for (var i = 0; i < inputs.length; i++) {
    var value = camera[inputs[i].dataset.key];
    if (inputs[i].type === 'checkbox') inputs[i].checked = value === 1;
    else inputs[i].value = value;
    showSettingValue(inputs[i]);
  }
}

function showSettingValue(input) {
  var shown = input.parentNode.querySelector('output');
  if (shown) shown.textContent = input.value;
}

// ---------------------------------------------------------------------------
// The phone, or a webcam
// ---------------------------------------------------------------------------

// The Phone button: the address typed is kept (on the phone, the IP Webcam app shows it at the
// bottom of its screen once Start server is tapped), and the phone's video is read
function choosePhone() {
  var typed = document.getElementById('phone-address').value.trim();
  camera.address = typed.replace(/^https?:\/\//, '').replace(/\/.*$/, '');   // only the address and port
  connectPhone();
}

// The page reads the video of the IP Webcam app, at the kept address
function connectPhone() {
  var typed = camera.address;
  if (!typed) {
    showCameraNote('Type the address the IP Webcam app shows (like 192.168.1.20:8080), then click Phone.');
    return;
  }
  stopCamera();
  cameraKind = 'phone';
  showCameraNote('Looking for the phone at ' + typed + '…');
  phoneView.onload = function () {
    phoneView.onload = null;   // some browsers say it again for each picture of the video
    cameraStarted('phone');
    readPhoneSettings();
    askPhoneShot();
  };
  phoneView.onerror = function () {
    if (cameraKind !== 'phone' || cameraOn) return;
    showCameraNote('No phone at ' + typed + ': is IP Webcam started, on the same network? Trying again every 10 s.');
    setTimeout(function () {
      if ((cameraOpen || tagsOn) && cameraKind === 'phone' && !cameraOn) phoneView.src = 'http://' + typed + '/video?' + Date.now();
    }, 10000);
  };
  phoneView.src = 'http://' + typed + '/video';
}

// The Find button: the page tries each address of the network, and keeps the one where the IP
// Webcam app answers. (A page can't ask the network where the phone is: it can only knock at
// each address.) The network is the one of the address typed or kept, as the phone often gets
// another number on the same Wi-Fi; then the usual home networks. The address typed is tried
// first, on its port (or 8080, the app's own). 64 addresses are tried at once, each for 1.5 s.
var finding = false;

function findPhone() {
  if (finding) return;
  var typed = document.getElementById('phone-address').value.trim() || camera.address;
  var parts = typed.match(/(\d+\.\d+\.\d+)\.(\d+)(:\d+)?/);   // its network, its number, its port
  var port = (parts && parts[3]) || ':8080';
  var networks = ['192.168.0', '192.168.1'];
  if (parts && networks.indexOf(parts[1]) < 0) networks.unshift(parts[1]);
  var addresses = parts ? [parts[1] + '.' + parts[2]] : [];
  networks.forEach(function (network) {
    for (var n = 1; n < 255; n++) {
      if (network + '.' + n !== addresses[0]) addresses.push(network + '.' + n);
    }
  });

  finding = true;
  var next = 0;
  var running = 0;
  function tryNext() {
    var address = addresses[next++] + port;
    running++;
    showCameraNote('Looking for the phone on ' + networks.join('.…, ') + '.…: ' + next + ' of ' + addresses.length + ' addresses tried');
    var stop = new AbortController();
    var timer = setTimeout(function () { stop.abort(); }, 1500);
    fetch('http://' + address + '/status.json', { signal: stop.signal })
      .then(function (answer) { return answer.json(); })
      .then(function (status) {
        if (!status.curvals || !finding) return;
        finding = false;   // found: the other tries stop
        document.getElementById('phone-address').value = address;
        camera.address = address;
        connectPhone();
      })
      .catch(function () {})   // no answer there, or not from IP Webcam
      .then(function () {
        clearTimeout(timer);
        running--;
        if (!finding) return;
        if (next < addresses.length) tryNext();
        else if (running === 0) {
          finding = false;
          showCameraNote('No phone found on ' + networks.join('.…, ') + '.… Is IP Webcam started (Start server), ' +
                         'on the same Wi-Fi as this computer? Then type the address it shows.');
        }
      });
  }
  for (var k = 0; k < 64; k++) tryNext();
}

// The Webcam button: the browser asks once if the page may use the camera. The list beside it
// names the webcams once that is allowed.
function connectWebcam() {
  stopCamera();
  cameraKind = 'webcam';
  showCameraNote('Opening the webcam…');
  var size = camera.resolution.split('x');
  var wanted = { width: { ideal: Number(size[0]) }, height: { ideal: Number(size[1]) } };
  if (camera.webcam) wanted.deviceId = { exact: camera.webcam };
  navigator.mediaDevices.getUserMedia({ video: wanted }).then(function (stream) {
    if (cameraKind !== 'webcam') {   // the phone was chosen while the browser was asking
      stream.getTracks()[0].stop();
      return;
    }
    webcamView.srcObject = stream;
    webcamView.play();   // (a video that plays by itself would pause while the window is closed)
    webcamView.onloadedmetadata = function () {
      cameraStarted('webcam');
      listWebcams();
    };
  }).catch(function () {
    cameraKind = '';
    showCameraNote('No webcam could be opened (or the browser was not allowed to use it).');
  });
}

// The webcams of this computer, in the list beside the Webcam button
function listWebcams() {
  var list = document.getElementById('webcam-list');
  var running = webcamView.srcObject.getVideoTracks()[0].getSettings().deviceId;
  navigator.mediaDevices.enumerateDevices().then(function (devices) {
    list.innerHTML = '';
    devices.forEach(function (device) {
      if (device.kind !== 'videoinput') return;
      var option = document.createElement('option');
      option.value = device.deviceId;
      option.textContent = device.label || 'Webcam ' + (list.length + 1);
      option.selected = device.deviceId === running;
      list.appendChild(option);
    });
    list.hidden = list.length < 2;   // only when there is a choice
  });
}

// Another webcam was chosen in the list
function chooseWebcam(id) {
  camera.webcam = id;
  connectWebcam();
}

// The first picture came: the camera works, and is kept as the camera of the workshop
function cameraStarted(kind) {
  if (cameraOn || cameraKind !== kind) return;
  cameraOn = true;
  camera.source = kind;
  keepCamera();
  showCameraNote('');
  showCameraSettings();
  showWebcamControls();
  showSetupState();
  if (autoFromMap) defineAutomatically();
}

// The camera stops: the phone's video is no longer read, the webcam is turned off
function stopCamera() {
  phoneView.onload = null;
  phoneView.onerror = null;
  phoneView.removeAttribute('src');
  if (webcamView.srcObject) {
    webcamView.srcObject.getTracks().forEach(function (track) { track.stop(); });
    webcamView.srcObject = null;
  }
  cameraKind = '';
  cameraOn = false;
  shotIsNew = false;
  tags = [];
  drawMarks();
  showSetupState();
}

// The picture of the camera that runs, for the search (a photo of the phone), and the size of
// its pictures in the view, in pixels
function cameraPicture() {
  return cameraKind === 'phone' ? phoneShot : webcamView;
}

function pictureSize() {
  if (cameraKind === 'phone') return { width: phoneView.naturalWidth, height: phoneView.naturalHeight };
  return { width: webcamView.videoWidth, height: webcamView.videoHeight };
}

// ---------------------------------------------------------------------------
// The settings of the camera
// ---------------------------------------------------------------------------

var settingTimer;

// A setting was changed. Those of the search apply to the next picture; those of the camera
// are sent to it a moment after the slider stops, so that the phone is not flooded.
function setCamera(input) {
  var key = input.dataset.key;
  if (input.type === 'checkbox') camera[key] = input.checked ? 1 : 0;
  else if (input.type === 'range') camera[key] = Number(input.value);
  else camera[key] = input.value;
  showSettingValue(input);

  // Moving the exposure or the focus means setting it by hand: its Auto box is unticked
  if (key === 'exposure') camera.exposureAuto = 0;
  if (key === 'focus') camera.focusAuto = 0;
  document.querySelector('[data-key="exposureAuto"]').checked = camera.exposureAuto === 1;
  document.querySelector('[data-key="focusAuto"]').checked = camera.focusAuto === 1;
  keepCamera();

  if (input.closest('.search-settings')) {
    newSearch();
    return;
  }
  clearTimeout(settingTimer);
  settingTimer = setTimeout(function () { sendSetting(key); }, 130);
}

// Sends one setting to the camera that runs
function sendSetting(key) {
  if (!cameraOn) return;
  if (cameraKind === 'phone') sendPhoneSetting(key);
  else sendWebcamSetting(key);
}

// The phone: the IP Webcam app takes its settings as addresses, one after the other
function askPhone(queries) {
  var next = Promise.resolve();
  queries.forEach(function (query) {
    next = next.then(function () {
      return fetch('http://' + camera.address + '/' + query).catch(function () {});
    });
  });
  return next;
}

function sendPhoneSetting(key) {
  var nanoseconds = Math.round(camera.exposure * 1e6);
  if ((key === 'exposureAuto' || key === 'exposure') && camera.exposureAuto === 1) {
    askPhone(['settings/manual_sensor?set=off']);
  } else if (key === 'exposureAuto' || key === 'exposure') {
    // The time of one picture limits the exposure (33 ms at 30 pictures a second): it grows with it
    askPhone(['settings/manual_sensor?set=on', 'settings/iso?set=100',
              'settings/exposure_ns?set=' + nanoseconds, 'settings/frame_duration?set=' + nanoseconds]);
  } else if ((key === 'focusAuto' || key === 'focus') && camera.focusAuto === 1) {
    askPhone(['settings/focusmode?set=continuous-video']);
  } else if (key === 'focusAuto' || key === 'focus') {
    askPhone(['settings/focusmode?set=off', 'settings/focus_distance?set=' + camera.focus]);
  } else if (key === 'resolution') {
    // The video starts again at its new size
    askPhone(['settings/video_size?set=' + camera.resolution]).then(connectPhone);
  }
}

// The phone's own settings, when it connects: the sliders show them
function readPhoneSettings() {
  fetch('http://' + camera.address + '/status.json').then(function (answer) {
    return answer.json();
  }).then(function (status) {
    var now = status.curvals || {};
    if (now.exposure_ns) camera.exposure = Math.max(1, Math.min(300, Math.round(now.exposure_ns / 1e6)));
    if (now.manual_sensor) camera.exposureAuto = now.manual_sensor === 'on' ? 0 : 1;
    if (now.focus_distance) camera.focus = Math.max(0.5, Math.min(3, Number(now.focus_distance)));
    if (now.focusmode) camera.focusAuto = now.focusmode === 'off' ? 0 : 1;
    if (now.video_size) camera.resolution = now.video_size;
    keepCamera();
    showCameraSettings();
  }).catch(function () {});
}

// A webcam: only some webcams, in Chrome and Edge, let a page set their exposure and focus.
// The controls a webcam does not have are faded.
function webcamCan() {
  var track = webcamView.srcObject ? webcamView.srcObject.getVideoTracks()[0] : null;
  return track && track.getCapabilities ? track.getCapabilities() : {};
}

function showWebcamControls() {
  var can = webcamCan();
  var keys = { exposureAuto: 'exposureMode', exposure: 'exposureTime', focusAuto: 'focusMode', focus: 'focusDistance' };
  for (var key in keys) {
    var input = document.querySelector('[data-key="' + key + '"]');
    input.disabled = cameraKind === 'webcam' && !can[keys[key]];
    input.parentNode.title = input.disabled ? 'This webcam (or this browser) does not let a page set it' : '';
  }
}

function sendWebcamSetting(key) {
  if (key === 'resolution') {
    connectWebcam();
    return;
  }
  var wanted = {};
  if (key === 'exposureAuto' || key === 'exposure') {
    wanted.exposureMode = camera.exposureAuto === 1 ? 'continuous' : 'manual';
    if (camera.exposureAuto === 0) wanted.exposureTime = camera.exposure * 10;   // in 0.1 ms
  } else {
    wanted.focusMode = camera.focusAuto === 1 ? 'continuous' : 'manual';
    if (camera.focusAuto === 0) wanted.focusDistance = 1 / camera.focus;        // in metres
  }
  webcamView.srcObject.getVideoTracks()[0].applyConstraints({ advanced: [wanted] }).catch(function () {});
}

// ---------------------------------------------------------------------------
// Finding the tags
// ---------------------------------------------------------------------------

var detector = null;                         // OpenCV's search for tags, with our settings
var grab = document.createElement('canvas'); // a copy of the picture, whose pixels can be read
var lookTimer;

// The search is made again, with new settings (see findTags)
function newSearch() {
  if (detector) detector.delete();   // OpenCV's objects are freed by hand
  detector = null;
}

// While the window is open, or the tags are in use, the tags are looked for in the camera's
// pictures, one after the other, with a short pause between them so that the page stays quick.
// (Starting it again stops the wait of the one before, so only one runs.) The next search is
// asked for first: a picture that fails does not stop the search. Its error shows over the
// camera's view (with the grid of the display's Auto taken away, as it would hide it).
function lookForTags() {
  clearTimeout(lookTimer);
  if (!cameraOpen && !tagsOn) return;
  lookTimer = setTimeout(lookForTags, 40);
  if (!cameraOn || !(window.cv && cv.Mat)) return;
  if (cameraKind === 'phone' && !shotIsNew) return;   // the next photo of the phone has not come yet
  try {
    tags = findTags();
    if (cameraOpen) {
      drawMarks();
      var count = document.getElementById('tag-count');
      count.textContent = tags.length + (tags.length === 1 ? ' tag found' : ' tags found');
      count.classList.toggle('none', tags.length === 0);
    }
    if (gridShown) fitGrid();
    if (tagsOn && cornerPlaces.indexOf(null) < 0) useTags(tags);
  } catch (error) {
    stopGrid();
    showCameraNote('The tags could not be looked for: ' + error);
  }
}

var brightness = 0;   // how light the last picture is, from 0 (black) to 255 (white)

// The tags of the picture of the camera, each { id, corners, anchor }. Its 4 corners go round
// it from the top left of the printed tag, in pixels of the picture. Its anchor is the middle of
// its bottom edge (corners 3 and 4): so it turns with the tag.
function findTags() {
  var size = pictureSize();
  if (!size.width) return [];
  if (grab.width !== size.width || grab.height !== size.height) {
    grab.width = size.width;
    grab.height = size.height;
  }
  // (at the size of the view: the overlay and the corners of the display are in its pixels)
  grab.getContext('2d', { willReadFrequently: true }).drawImage(cameraPicture(), 0, 0, size.width, size.height);
  if (cameraKind === 'phone') {
    shotIsNew = false;
    askPhoneShot();   // it comes while this one is searched
  }
  var colour = cv.imread(grab);
  var grey = new cv.Mat();
  cv.cvtColor(colour, grey, cv.COLOR_RGBA2GRAY);
  colour.delete();
  brightness = cv.mean(grey)[0];

  if (!detector) detector = makeDetector();
  var found = searchTags(grey, detector);
  if (camera.upscale) searchAgain(grey, found);
  grey.delete();

  // A number found twice keeps the first one, and a tag smaller than 200 pixels is left out:
  // it is most likely not a tag
  var result = [];
  var seen = [];
  found.squares.forEach(function (corners, i) {
    var id = found.ids[i];
    if (seen.indexOf(id) >= 0 || area(corners) < 200) return;
    seen.push(id);
    result.push({ id: id, corners: corners, anchor: middle([corners[2], corners[3]]) });
  });
  return result;
}

// The tags of the workshop (AprilTags 16h5, see markers.js), and our settings of the search
function makeDetector() {
  var settings = new cv.aruco_DetectorParameters();
  settings.adaptiveThreshWinSizeMax = camera.winMax;
  settings.polygonalApproxAccuracyRate = camera.poly / 1000;
  settings.minMarkerPerimeterRate = camera.minPerim / 1000;
  settings.perspectiveRemovePixelPerCell = camera.pixCell;
  var dictionary = cv.getPredefinedDictionary(cv.DICT_APRILTAG_16h5);
  var refine = new cv.aruco_RefineParameters(10, 3, true);   // OpenCV's own values
  var made = new cv.aruco_ArucoDetector(dictionary, settings, refine);
  settings.delete();
  dictionary.delete();
  refine.delete();
  return made;
}

// One search in a grey picture: { squares, ids, rejected }. 'squares' are the 4 corners of
// each tag found, 'rejected' those of what looked a little like a tag, but could not be read.
function searchTags(grey, search) {
  var corners = new cv.MatVector();
  var numbers = new cv.Mat();
  var rejected = new cv.MatVector();
  search.detectMarkers(grey, corners, numbers, rejected);
  var found = { squares: listCorners(corners), ids: Array.from(numbers.data32S), rejected: listCorners(rejected) };
  corners.delete();
  numbers.delete();
  rejected.delete();
  return found;
}

// The corners of each square of a list of OpenCV, as points { x, y }
function listCorners(list) {
  var squares = [];
  for (var i = 0; i < list.size(); i++) {
    var mat = list.get(i);
    var d = mat.data32F;
    squares.push([{ x: d[0], y: d[1] }, { x: d[2], y: d[3] }, { x: d[4], y: d[5] }, { x: d[6], y: d[7] }]);
    mat.delete();
  }
  return squares;
}

// The second search: each square that was rejected, but has the size and shape of a tag, is
// cut out with room around it, made 2 to 10 times larger, and searched again. This finds small
// or far tags. A tag found there counts if its middle is in that square, and if it was not
// found already (the same number, less than 15 pixels away).
function searchAgain(grey, found) {
  var middles = found.squares.map(middle);
  found.rejected.forEach(function (square) {
    var side = tagSide(square);
    if (side === null) return;
    var xs = square.map(function (p) { return p.x; });
    var ys = square.map(function (p) { return p.y; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var left = Math.max(0, Math.floor(x0 - (Math.floor(x1 - x0) + 4)));
    var top = Math.max(0, Math.floor(y0 - (Math.floor(y1 - y0) + 4)));
    var right = Math.min(grey.cols, Math.floor(x1 + Math.floor(x1 - x0) + 4));
    var bottom = Math.min(grey.rows, Math.floor(y1 + Math.floor(y1 - y0) + 4));
    if (right - left < 8 || bottom - top < 8) return;

    var times = Math.min(10, Math.max(2, camera.upTarget / side));
    var part = grey.roi(new cv.Rect(left, top, right - left, bottom - top));
    var larger = new cv.Mat();
    cv.resize(part, larger, new cv.Size(0, 0), times, times, cv.INTER_CUBIC);
    part.delete();
    var again = searchTags(larger, detector);
    larger.delete();

    again.squares.forEach(function (corners, i) {
      var id = again.ids[i];
      corners = corners.map(function (p) { return { x: p.x / times + left, y: p.y / times + top }; });
      var centre = middle(corners);
      if (centre.x < x0 - 2 || centre.x > x1 + 2 || centre.y < y0 - 2 || centre.y > y1 + 2) return;
      for (var k = 0; k < found.ids.length; k++) {
        if (found.ids[k] === id && Math.hypot(centre.x - middles[k].x, centre.y - middles[k].y) < 15) return;
      }
      found.squares.push(corners);
      found.ids.push(id);
      middles.push(centre);
    });
  });
}

// The mean side of a square that has the shape and size of a tag, or null: its longest side is
// at most 1.7 times its shortest, and its mean side is between the two Upscale sliders
function tagSide(square) {
  var sides = square.map(function (p, i) {
    var q = square[(i + 1) % 4];
    return Math.hypot(q.x - p.x, q.y - p.y);
  });
  var shortest = Math.min.apply(null, sides);
  if (shortest < 0.001 || Math.max.apply(null, sides) / shortest > 1.7) return null;
  var side = (sides[0] + sides[1] + sides[2] + sides[3]) / 4;
  if (side < camera.upMinSide || side > camera.upMaxSide) return null;
  return side;
}

// The middle of some points
function middle(points) {
  var x = 0, y = 0;
  points.forEach(function (p) { x += p.x; y += p.y; });
  return { x: x / points.length, y: y / points.length };
}

// The area of a square of 4 corners, in pixels
function area(c) {
  return Math.abs((c[0].x * c[1].y - c[1].x * c[0].y) + (c[1].x * c[2].y - c[2].x * c[1].y) +
                  (c[2].x * c[3].y - c[3].x * c[2].y) + (c[3].x * c[0].y - c[0].x * c[3].y)) / 2;
}

// ---------------------------------------------------------------------------
// What is drawn over the camera view
// ---------------------------------------------------------------------------

// The picture fits in the view without being cut: it may have empty bands on two sides. This
// gives where it is in the view: its left, top, and how many view pixels a picture pixel takes.
function pictureBox() {
  var size = pictureSize();
  var view = document.getElementById('camera-marks').getBoundingClientRect();
  var scale = Math.min(view.width / size.width, view.height / size.height);
  return {
    left: (view.width - size.width * scale) / 2,
    top: (view.height - size.height * scale) / 2,
    scale: scale
  };
}

// Over the camera view: each tag found, outlined in green, with its anchor and its number; and
// the corners of the display (see display.js), numbered 1 to 4
function drawMarks() {
  var marks = document.getElementById('camera-marks');
  var view = marks.getBoundingClientRect();
  marks.width = Math.round(view.width);
  marks.height = Math.round(view.height);
  var pen = marks.getContext('2d');
  if (!cameraOn || !pictureSize().width) return;
  var box = pictureBox();
  function x(p) { return box.left + p.x * box.scale; }
  function y(p) { return box.top + p.y * box.scale; }

  tags.forEach(function (tag) {
    pen.beginPath();
    tag.corners.forEach(function (p) { pen.lineTo(x(p), y(p)); });
    pen.closePath();
    pen.lineWidth = 2;
    pen.strokeStyle = '#00ff66';
    pen.stroke();
    pen.beginPath();
    pen.arc(x(tag.anchor), y(tag.anchor), 4, 0, 2 * Math.PI);
    pen.fillStyle = '#ff2222';
    pen.fill();
    pen.font = '13px system-ui, sans-serif';
    pen.lineWidth = 3;
    pen.strokeStyle = 'rgba(0, 0, 0, 0.75)';
    pen.strokeText('id ' + tag.id, x(tag.anchor) + 7, y(tag.anchor) - 7);
    pen.fillStyle = '#ffffff';
    pen.fillText('id ' + tag.id, x(tag.anchor) + 7, y(tag.anchor) - 7);
  });

  // The corners of the display: the area between them is filled when all 4 are set
  var corners = displayCorners();
  if (corners.indexOf(null) < 0) {
    pen.beginPath();
    corners.forEach(function (p) { pen.lineTo(x(p), y(p)); });
    pen.closePath();
    pen.fillStyle = 'rgba(47, 143, 134, 0.2)';
    pen.fill();
    pen.lineWidth = 2;
    pen.strokeStyle = '#2f8f86';
    pen.stroke();
  }
  pen.font = 'bold 14px system-ui, sans-serif';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  corners.forEach(function (p, i) {
    if (!p) return;
    pen.beginPath();
    pen.arc(x(p), y(p), 9, 0, 2 * Math.PI);
    pen.fillStyle = '#ffd24d';
    pen.fill();
    pen.lineWidth = 2;
    pen.strokeStyle = '#1c3a36';
    pen.stroke();
    pen.fillStyle = '#1c3a36';
    pen.fillText(String(i + 1), x(p), y(p));
  });
}

// ---------------------------------------------------------------------------
// The Workshop menu
// ---------------------------------------------------------------------------

// The Workshop button, and Camera in its menu, pulse until the setup is done: a camera was seen
// working, and the 4 corners of the display are set. Once there is a camera, only the corners
// are left to set: the round Auto button shows beside the bar, and Auto pulses in the Camera
// window while the camera runs (see display.js).
function showSetupState() {
  var noCorners = cornerPlaces.indexOf(null) >= 0;
  var toDo = !camera.source || noCorners;
  document.getElementById('workshop-button').classList.toggle('pulse', toDo);
  document.getElementById('camera-item').classList.toggle('pulse', toDo);
  document.getElementById('bar-auto').hidden = !camera.source || !noCorners;
  document.getElementById('auto-button').classList.toggle('pulse', cameraOn && noCorners);
}
