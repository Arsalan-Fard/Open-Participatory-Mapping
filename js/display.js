// display.js: the display: where the page shown by the projector is, in the camera's view.
//
// The projector shows this page on the table, and the camera looks at the table. The 4 corners
// of the page, as the camera sees them, will tell where each tag on the table is on the page,
// and so on the map. They are set by hand on the camera view, or found by the camera on a grid
// of 16 tags that the page shows over everything, as in the first version of this app (its
// backend/surface.py). Its buttons are in the Camera window (see camera.js).

// The 4 corners, clockwise from the top left: { x, y } in parts (0 to 1) of the width and the
// height of the camera's picture, or null while not set. They are kept in this browser.
var cornerPlaces = JSON.parse(localStorage.getItem('display') || '[null, null, null, null]');

function keepDisplay() {
  localStorage.setItem('display', JSON.stringify(cornerPlaces));
}

// The corners in pixels of the camera's picture (null for those not set)
function displayCorners() {
  var size = pictureSize();
  return cornerPlaces.map(function (c) {
    return c ? { x: c.x * size.width, y: c.y * size.height } : null;
  });
}

// The line of text beside the buttons of the display
function showDisplayText(text) {
  document.getElementById('display-text').textContent = text;
}

// ---------------------------------------------------------------------------
// By hand: a click on the camera view puts a corner there
// ---------------------------------------------------------------------------

var cornerChosen = null;   // the corner (0 to 3) that a click on the camera view puts, or null

// Manual: shows the buttons 1 to 4, with the first corner not set chosen (a second click hides
// them). Meanwhile the pointer is a cross over the camera view.
function defineByHand() {
  var buttons = document.getElementById('corner-buttons');
  buttons.hidden = !buttons.hidden;
  document.getElementById('hand-button').classList.toggle('chosen', !buttons.hidden);
  document.getElementById('camera-popup').classList.toggle('by-hand', !buttons.hidden);
  stopGrid();
  chooseCorner(buttons.hidden ? null : nextCorner(-1));
}

// The first corner not set after corner i (going round), or null when all are set
function nextCorner(i) {
  for (var k = 1; k <= 4; k++) {
    if (!cornerPlaces[(i + k) % 4]) return (i + k) % 4;
  }
  return null;
}

// A button 1 to 4: that corner is chosen (a second click lets it go)
function chooseCorner(i) {
  cornerChosen = (cornerChosen === i) ? null : i;
  var buttons = document.querySelectorAll('#corner-buttons button');
  for (var k = 0; k < 4; k++) {
    buttons[k].classList.toggle('chosen', k === cornerChosen);
    buttons[k].classList.toggle('set', cornerPlaces[k] !== null);
  }
  var count = cornerPlaces.filter(function (c) { return c; }).length;
  if (cornerChosen !== null) {
    showDisplayText('Corner ' + (cornerChosen + 1) + ' chosen: click the camera view where it is.');
  } else if (!document.getElementById('corner-buttons').hidden && count < 4) {
    showDisplayText(count + ' of 4 corners set: choose a number, then click the camera view where that corner is.');
  }
}

// A click on the camera view, while a corner is chosen: it goes there, and the next corner not
// set is chosen
function clickView(event) {
  if (cornerChosen === null || !cameraOn) return;
  var view = event.target.getBoundingClientRect();
  var box = pictureBox();
  var size = pictureSize();
  var x = (event.clientX - view.left - box.left) / box.scale;
  var y = (event.clientY - view.top - box.top) / box.scale;
  if (x < 0 || y < 0 || x > size.width || y > size.height) return;   // in an empty band

  cornerPlaces[cornerChosen] = { x: x / size.width, y: y / size.height };
  keepDisplay();
  var next = nextCorner(cornerChosen);
  cornerChosen = null;
  chooseCorner(next);
  if (next === null) showDisplayText('All 4 corners set ✓');
  drawMarks();
  showSetupState();
}

// Reset: no corner is set
function resetDisplay() {
  cornerPlaces = [null, null, null, null];
  keepDisplay();
  chooseCorner(null);
  showDisplayText('');
  drawMarks();
  showSetupState();
}

// ---------------------------------------------------------------------------
// By the camera: the page shows a grid of 16 tags, and the camera finds them
// ---------------------------------------------------------------------------

// The places of the tags of the grid on the page, in parts of its width and height: tag n is
// in row n / 4 and column n % 4. They come close to the edges (6%), so the corners of the page
// are found between tags, not beyond them.
var gridX = [0.06, 0.36, 0.64, 0.94];
var gridY = [0.06, 0.37, 0.63, 0.94];

var gridShown = false;   // is the grid shown? (camera.js then calls fitGrid for each picture)
var gridTries = [];      // the corners found in the last pictures, as long as they agree

// What to do, when the corners can't be found yet
var gridAdvice = {
  dark: 'The camera\'s picture is black: is its lens covered? Or turn its exposure up (in the Camera window).',
  few: 'Need at least 4. Lower the camera exposure, and keep the whole screen in view.',
  bunched: 'The tags seen are bunched together. More of the screen has to be in view.',
  loose: 'The fit is not tight enough yet. Keep the camera still and in focus.',
  none: 'No consistent fit yet.'
};

// The round Auto button beside the bar: the Camera window opens, as the camera only runs there,
// and Auto starts by itself with the first picture of the camera (see cameraStarted in
// camera.js). Once the corners are found, the window closes: the map is back. If the grid is
// stopped before, the window stays, to change the exposure or to set the corners by hand.
var autoFromMap = false;

function autoFromBar() {
  autoFromMap = true;
  openCamera();
}

// Auto: the grid covers the page. Esc or Backspace stops it.
function defineAutomatically() {
  if (!cameraOn) {
    showDisplayText('Choose a camera first: the phone or a webcam, above.');
    return;
  }
  if (!document.getElementById('corner-buttons').hidden) defineByHand();   // hides the buttons 1 to 4
  showDisplayText('Getting OpenCV ready…');
  whenOpenCvReady(function () {
    showDisplayText('');
    if (!cameraOn) return;   // the window was closed meanwhile
    var grid = document.getElementById('grid');
    grid.querySelectorAll('img').forEach(function (img) { img.remove(); });
    for (var n = 0; n < 16; n++) {
      var img = document.createElement('img');
      img.src = tagPicture(n);
      img.style.left = gridX[n % 4] * 100 + '%';
      img.style.top = gridY[Math.floor(n / 4)] * 100 + '%';
      grid.appendChild(img);
    }
    gridShown = true;
    gridTries = [];
    showGridText(0, null, '');
    grid.showModal();
  });
}

// The grid goes away (with Esc, Backspace, or once the corners are found)
function stopGrid() {
  autoFromMap = false;
  if (!gridShown) return;
  gridShown = false;
  document.getElementById('grid').close();
}

// The text in the middle of the grid: how many tags are seen, how well they fit, what to do
function showGridText(seen, error, advice) {
  var text = seen + ' of 16 tags seen';
  if (error !== null) text += ' · fit ' + error.toFixed(1) + ' px';
  document.getElementById('grid-text').textContent = text + '\n' + advice + '\nEsc or Backspace to cancel';
}

// For each picture of the camera while the grid is shown: the tags of the grid that are seen
// get a green frame, and the corners of the page are found from them. When 5 pictures in a row
// give the same corners (within 8 pixels), their average is kept.
function fitGrid() {
  var seen = tags.filter(function (tag) { return tag.id < 16; });
  var imgs = document.querySelectorAll('#grid img');
  for (var n = 0; n < 16; n++) {
    imgs[n].classList.toggle('seen', seen.some(function (tag) { return tag.id === n; }));
  }

  var fit = gridCorners(seen);
  if (!fit.corners) {
    showGridText(seen.length, fit.error, gridAdvice[brightness < 20 ? 'dark' : fit.why]);
    return;
  }
  if (gridTries.length > 0) {
    var average = averageCorners(gridTries);
    var moved = fit.corners.some(function (p, i) {
      return Math.hypot(p.x - average[i].x, p.y - average[i].y) > 8;
    });
    if (moved) gridTries = [];   // the corners moved: counting starts again
  }
  gridTries.push(fit.corners);
  showGridText(seen.length, fit.error, 'Locking ' + gridTries.length + ' / 5');
  if (gridTries.length < 5) return;

  var size = pictureSize();
  cornerPlaces = averageCorners(gridTries).map(function (p) {
    return { x: p.x / size.width, y: p.y / size.height };
  });
  keepDisplay();
  var backToMap = autoFromMap;
  stopGrid();
  showDisplayText('All 4 corners set ✓ (automatically)');
  chooseCorner(null);
  drawMarks();
  showSetupState();
  if (backToMap) closeCamera();
}

// The average of some lists of 4 corners
function averageCorners(lists) {
  return [0, 1, 2, 3].map(function (i) {
    return middle(lists.map(function (list) { return list[i]; }));
  });
}

// The corners of the page in the camera's picture, from the tags of the grid that are seen:
// { corners, error }, or { why, error } when they can't be found. The grid is a page of 1280 by
// 720 pixels; the camera's view of it is matched to it (a homography, with RANSAC: a tag that
// does not fit, by more than 8 pixels, is left out). The fit must keep 65% of the tags, with a
// mean error of at most 10 pixels. The corners of the page are then taken back to the camera.
function gridCorners(seen) {
  if (seen.length < 4) return { why: 'few', error: null };
  var onPage = seen.map(function (tag) {
    return { x: gridX[tag.id % 4] * 1280, y: gridY[Math.floor(tag.id / 4)] * 720 };
  });
  var xs = onPage.map(function (p) { return p.x; });
  var ys = onPage.map(function (p) { return p.y; });
  if ((Math.max.apply(null, xs) - Math.min.apply(null, xs)) / 1280 < 0.55 ||
      (Math.max.apply(null, ys) - Math.min.apply(null, ys)) / 720 < 0.55) {
    return { why: 'bunched', error: null };
  }

  var fromCamera = pointsMat(seen.map(function (tag) { return middle(tag.corners); }));
  var toPage = pointsMat(onPage);
  var kept = new cv.Mat();
  var match = cv.findHomography(fromCamera, toPage, cv.RANSAC, 8, kept);
  var result = { why: 'none', error: null };
  if (!match.empty()) {
    var moved = new cv.Mat();
    cv.perspectiveTransform(fromCamera, moved, match);
    var squares = 0, count = 0;
    onPage.forEach(function (p, i) {
      if (!kept.data[i]) return;
      squares += Math.pow(moved.data32F[2 * i] - p.x, 2) + Math.pow(moved.data32F[2 * i + 1] - p.y, 2);
      count++;
    });
    moved.delete();
    if (count > 0) {
      var error = Math.sqrt(squares / count);
      if (count / onPage.length < 0.65 || error > 10) {
        result = { why: 'loose', error: error };
      } else {
        var back = new cv.Mat();
        var pageCorners = pointsMat([{ x: 0, y: 0 }, { x: 1279, y: 0 }, { x: 1279, y: 719 }, { x: 0, y: 719 }]);
        var found = new cv.Mat();
        if (cv.invert(match, back) !== 0) {
          cv.perspectiveTransform(pageCorners, found, back);
          var d = found.data32F;
          var points = [{ x: d[0], y: d[1] }, { x: d[2], y: d[3] }, { x: d[4], y: d[5] }, { x: d[6], y: d[7] }];
          if (Array.from(d).every(isFinite) && area(points) >= 100) result = { corners: points, error: error };
        }
        back.delete();
        pageCorners.delete();
        found.delete();
      }
    }
  }
  fromCamera.delete();
  toPage.delete();
  kept.delete();
  match.delete();
  return result;
}

// Points { x, y } as a list of OpenCV (one point in each row)
function pointsMat(points) {
  var numbers = [];
  points.forEach(function (p) { numbers.push(p.x, p.y); });
  return cv.matFromArray(points.length, 1, cv.CV_32FC2, numbers);
}

// When the page starts: Workshop and Camera pulse if the setup is not done yet (see camera.js)
showSetupState();
