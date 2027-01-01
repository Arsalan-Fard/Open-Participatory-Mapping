// vision.js: finds the printed sheet on a photo, and what was drawn on it: stickers and pen
// lines. It is the method of the digitizer of our first app (Low-Barrier Digital Participatory
// Mapping, written in Python), written again in JavaScript, step by step:
//
//  1. straightenPhoto: the tags of the sheet say where its map is on the photo. The map is cut
//     out of the photo, turned and stretched until it lies straight, as on the sheet.
//  2. lineUp: paper is never flat. The straight photo is moved a little, piece by piece, until
//     its streets lie exactly on the streets of the sheet.
//  3. whatWasAdded: where the photo has a colour that the sheet does not have around that
//     place, something was added: ink.
//  4. findStickers: thick ink is stickers. Circles, triangles and stars of the known sizes are
//     laid on it until they explain it all, one colour at a time.
//  5. Colours: each sticker and line gets the name of the nearest colour of the stock (the
//     stickers and pens of our workshops, measured on photos).
//  6. findRoutes: the thin ink is made one pixel thin, and its pieces are joined into lines.
//
// OpenCV keeps its pictures (called Mat) outside of JavaScript, so each one is deleted with
// .delete() when it is no longer needed. mat.data shows the numbers of a Mat where OpenCV keeps
// them: it is read once before a loop (reading it is slow), and copied (see fromMat) when OpenCV
// is used before the numbers are, as OpenCV may move its pictures elsewhere then. Our own pictures are arrays with one number for each
// pixel, row after row (a 'mask' has 1 where something is, 0 elsewhere). Colours are in 'Lab',
// as OpenCV gives them (0 to 255): L is how light, a goes from green to red, b from blue to yellow.

// ---------------------------------------------------------------------------
// The stock: the stickers and pens of our workshops
// ---------------------------------------------------------------------------

// Each colour has examples: how it looks on photos (Lab), measured on the workshops of September
// 2026 (two kinds of pink were used). 'colour' is the colour it is drawn with on the map.
var stock = {
  // From tip to tip, in mm, of the sharp shape. Die-cut stickers have round corners, so they
  // look a little smaller (triangles about 15 mm, stars about 21 mm).
  sizes: { circle: 10, triangle: 17, star: 24 },
  colours: [
    { name: 'Blue', colour: '#2f6fe0', examples: [[122, 142, 67], [110, 147, 66], [130, 141, 67], [117, 145, 65]] },
    { name: 'Pink', colour: '#e8508a', examples: [[130, 199, 154], [125, 199, 158], [196, 163, 123], [190, 174, 118]] },
    { name: 'Red', colour: '#d93a2f', examples: [[125, 194, 182], [123, 194, 182]] },
    { name: 'Yellow', colour: '#f2c919', examples: [[228, 122, 212], [226, 123, 215], [230, 120, 214]] },
    { name: 'Green', colour: '#2e9e4f', examples: [[168, 67, 168], [156, 68, 173], [81, 93, 163], [72, 93, 163]] },
    { name: 'Black', colour: '#262626', examples: [[43, 131, 132], [31, 132, 139], [59, 131, 136]] },
    // Gold foil, photographed bright down to dull
    { name: 'Gold', colour: '#d9a92a', examples: [[231, 123, 178], [209, 125, 166], [148, 133, 163], [125, 126, 152]] }
  ],
  // Triangles come in these colours. Circles come in all of them but gold, and stars only in
  // gold: so the colour of a star is never measured, and gold is never given to a circle or a
  // triangle. A triangle is never black.
  triangleColours: ['Blue', 'Pink', 'Red', 'Yellow', 'Green'],
  // The pens, measured on the core of the lines. The navy pen looks dark grey on photos.
  pens: [
    { name: 'Red', colour: '#e0301e', examples: [[118, 194, 174], [133, 183, 160]] },
    { name: 'Blue', colour: '#1f4fd1', examples: [[97, 132, 128]] }
  ]
};

// What is drawn for a colour that is near none of the stock
var unknownColour = '#888888';

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

// Calls 'next' as soon as OpenCV is ready. It is large and arrives after the page.
function whenOpenCvReady(next) {
  if (window.cv && cv.Mat) {
    next();
  } else {
    setTimeout(function () { whenOpenCvReady(next); }, 200);
  }
}

// A picture of OpenCV made from one of our arrays: bytes (Uint8Array) or numbers with
// decimals (Float32Array), with 'channels' numbers for each pixel (1 or 3)
function toMat(array, width, height, channels) {
  var bytes = !(array instanceof Float32Array);
  var type = bytes ? cv.CV_8UC1 : cv.CV_32FC1;
  if (channels === 3) type = bytes ? cv.CV_8UC3 : cv.CV_32FC3;
  return cv.matFromArray(height, width, type, array);
}

// The numbers of a picture of OpenCV, copied into one of our arrays
function fromMat(mat) {
  if (mat.depth() === cv.CV_32F) return new Float32Array(mat.data32F);
  if (mat.depth() === cv.CV_32S) return new Int32Array(mat.data32S);
  return new Uint8Array(mat.data);
}

// A mask changed by a shape of 'size' pixels laid on each of its pixels: 'grow' (dilate: a
// pixel is 1 if the shape there touches a 1), 'shrink' (erode: 1 if all under the shape is 1),
// 'open' (shrink then grow: what the shape can't fit in goes) or 'close' (grow then shrink:
// gaps smaller than the shape are filled). 'kind' is 'disc' or 'square'.
function morph(mask, width, height, change, kind, size) {
  var operations = { grow: cv.MORPH_DILATE, shrink: cv.MORPH_ERODE, open: cv.MORPH_OPEN, close: cv.MORPH_CLOSE };
  var shape = cv.getStructuringElement(kind === 'disc' ? cv.MORPH_ELLIPSE : cv.MORPH_RECT, new cv.Size(size, size));
  var mat = toMat(mask, width, height);
  cv.morphologyEx(mat, mat, operations[change], shape);
  var result = fromMat(mat);
  mat.delete();
  shape.delete();
  return result;
}

// For each pixel of a mask that is 1: how far the nearest 0 is, in pixels.
// 'care' is 3 or 5: how carefully OpenCV measures.
function distanceToPaper(mask, width, height, care) {
  var mat = toMat(mask, width, height);
  var distance = new cv.Mat();
  cv.distanceTransform(mat, distance, cv.DIST_L2, care);
  var result = fromMat(distance);
  mat.delete();
  distance.delete();
  return result;
}

// The parts of a mask: groups of pixels that touch (with 'touch' 8, a corner is enough; with
// 4 a side is needed). Returns { count, labels }: for each pixel the number of its part
// (0: the pixels that are 0, or with 4 the first part). With stats: the box and size of each
// part too ({ left, top, width, height, area }).
function partsOf(mask, width, height, touch, stats) {
  var mat = toMat(mask, width, height);
  var labels = new cv.Mat();
  var result = {};
  if (stats) {
    var table = new cv.Mat();
    var middles = new cv.Mat();
    result.count = cv.connectedComponentsWithStats(mat, labels, table, middles, touch, cv.CV_32S);
    result.boxes = [];
    for (var i = 0; i < result.count; i++) {
      var row = table.data32S.subarray(5 * i, 5 * i + 5);
      result.boxes.push({ left: row[0], top: row[1], width: row[2], height: row[3], area: row[4] });
    }
    table.delete();
    middles.delete();
  } else {
    result.count = cv.connectedComponents(mat, labels, touch, cv.CV_32S);
  }
  result.labels = fromMat(labels);
  mat.delete();
  labels.delete();
  return result;
}

// The parts of 'weak' that touch 'strong' somewhere (both masks): faint pixels count when they
// are joined to clear ones ('hysteresis')
function joinedToStrong(weak, strong, width, height) {
  var parts = partsOf(weak, width, height, 8);
  var keep = new Uint8Array(parts.count);
  for (var i = 0; i < weak.length; i++) {
    if (weak[i] && strong[i]) keep[parts.labels[i]] = 1;
  }
  keep[0] = 0;
  var result = new Uint8Array(weak.length);
  for (var p = 0; p < weak.length; p++) result[p] = keep[parts.labels[p]];
  return result;
}

// For each pixel: the sum of the pixels of 'picture' (a Mat of decimals) under 'shape' (a Mat of
// decimals) laid with its middle on that pixel. What is off the picture counts 0.
function sumUnder(picture, shape) {
  var result = new cv.Mat();
  cv.filter2D(picture, result, cv.CV_32F, shape, new cv.Point(-1, -1), 0, cv.BORDER_CONSTANT);
  var sums = fromMat(result);
  result.delete();
  return sums;
}

// A smaller (or larger) copy of one of our pictures, each pixel taking the nearest pixel
// (as OpenCV does it, with INTER_NEAREST)
function nearestResize(array, width, height, newWidth, newHeight) {
  var result = new array.constructor(newWidth * newHeight);
  for (var y = 0; y < newHeight; y++) {
    var fromY = Math.min(Math.floor(y * height / newHeight), height - 1);
    for (var x = 0; x < newWidth; x++) {
      var fromX = Math.min(Math.floor(x * width / newWidth), width - 1);
      result[y * newWidth + x] = array[fromY * width + fromX];
    }
  }
  return result;
}

// The middle of some numbers: half are smaller, half larger (with an even count, the halfway
// point between the two in the middle)
function median(numbers) {
  var sorted = Array.from(numbers).sort(function (a, b) { return a - b; });
  var half = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[half];
  return (sorted[half - 1] + sorted[half]) / 2;
}

// The number that a share 'q' (0 to 1) of some numbers is below, going smoothly between two
// numbers (as numpy's quantile does)
function quantile(numbers, q) {
  var sorted = Float64Array.from(numbers).sort();
  var place = (sorted.length - 1) * q;
  var below = Math.floor(place);
  var above = Math.min(below + 1, sorted.length - 1);
  return sorted[below] + (sorted[above] - sorted[below]) * (place - below);
}

// The middle of each of the 3 numbers (L, a, b) of a list of colours
function medianColour(colours) {
  return [0, 1, 2].map(function (c) {
    return median(colours.map(function (colour) { return colour[c]; }));
  });
}

// Multiplies two 3×3 matrices, given as lists of 9 numbers, row after row
function times3(a, b) {
  var result = [];
  for (var row = 0; row < 3; row++) {
    for (var column = 0; column < 3; column++) {
      result.push(a[3 * row] * b[column] + a[3 * row + 1] * b[3 + column] + a[3 * row + 2] * b[6 + column]);
    }
  }
  return result;
}

// Where the point (x, y) goes with the 3×3 matrix m (a 'homography': it turns, stretches and
// tilts a plane)
function project(m, x, y) {
  var w = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
}

// The grey of a picture (Mat of red, green, blue), as decimals
function greyOf(rgb) {
  var grey = new cv.Mat();
  cv.cvtColor(rgb, grey, cv.COLOR_RGB2GRAY);
  var result = Float32Array.from(grey.data);
  grey.delete();
  return result;
}

// A picture of red, green, blue in decimals (3 per pixel) as bytes: kept between 0 and 255,
// the decimals cut off
function toBytes(decimals) {
  var bytes = new Uint8Array(decimals.length);
  for (var i = 0; i < decimals.length; i++) bytes[i] = Math.min(255, Math.max(0, decimals[i]));
  return bytes;
}

// The Lab colours of a picture of red, green, blue (a Mat of bytes), as bytes, 3 per pixel
function labOf(rgb) {
  var lab = new cv.Mat();
  cv.cvtColor(rgb, lab, cv.COLOR_RGB2Lab);
  var result = fromMat(lab);
  lab.delete();
  return result;
}

// A picture of decimals ('channels' per pixel) blurred a lot: with a 'Gaussian' blur, each
// pixel takes the pixels around it, the near ones counting most ('sigma' says how far, in
// pixels). Such a blur keeps no detail smaller than sigma, so it is made on a picture 'sigma/4'
// times smaller, then made large again: the same result, many times faster.
function blurWide(decimals, width, height, channels, sigma) {
  var times = Math.max(1, Math.floor(sigma / 4));
  var mat = toMat(decimals, width, height, channels);
  var small = new cv.Mat();
  cv.resize(mat, small, new cv.Size(Math.ceil(width / times), Math.ceil(height / times)), 0, 0, cv.INTER_AREA);
  cv.GaussianBlur(small, small, new cv.Size(0, 0), sigma / times);
  cv.resize(small, mat, new cv.Size(width, height), 0, 0, cv.INTER_LINEAR);
  var result = fromMat(mat);
  mat.delete();
  small.delete();
  return result;
}

// ---------------------------------------------------------------------------
// 1. The sheet on the photo
// ---------------------------------------------------------------------------

// The size of the paper of a sheet, in mm
var paperSizes = { A4: [297, 210], A3: [420, 297] };

// Where a tag is on the straight map of a sheet, when the map is 'width' pixels wide: the left,
// top and side of its picture (the black square and its white edge). A tag of sheet.tags is its
// number, then the left, top and side of its picture on the sheet; sheet.area is where the map
// is on the sheet: left, top, width and height, in pixels of the picture of the sheet.
function tagBox(sheet, tag, width) {
  var times = width / sheet.area[2];
  return {
    left: (tag[1] - sheet.area[0]) * times,
    top: (tag[2] - sheet.area[1]) * times,
    side: tag[3] * times
  };
}

// Finds the sheet on a photo (an <img>). Returns { canvas, tags }: a canvas with the map of the
// sheet, straight (what is not on the photo stays see-through), and how many tags were found.
// If the sheet can't be found, it returns { problem } instead: a text that says why.
function straightenPhoto(image, sheet) {
  var canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext('2d').drawImage(image, 0, 0);
  var rgba = cv.imread(canvas);
  var photo = new cv.Mat();
  cv.cvtColor(rgba, photo, cv.COLOR_RGBA2RGB);
  rgba.delete();
  var grey = new cv.Mat();
  cv.cvtColor(photo, grey, cv.COLOR_RGB2GRAY);

  // The tags are AprilTags of the family 16h5. Their corners are found to a part of a pixel.
  var dictionary = cv.getPredefinedDictionary(cv.DICT_APRILTAG_16h5);
  var settings = new cv.aruco_DetectorParameters();
  settings.cornerRefinementMethod = cv.CORNER_REFINE_SUBPIX;
  var refine = new cv.aruco_RefineParameters(10, 3, true);
  var detector = new cv.aruco_ArucoDetector(dictionary, settings, refine);
  var corners = new cv.MatVector();    // the 4 corners of each tag found
  var numbers = new cv.Mat();          // the number of each tag found
  var rejected = new cv.MatVector();   // what looked a little like a tag, but was not
  detector.detectMarkers(grey, corners, numbers, rejected);

  // For each tag of the sheet found on the photo: the 4 corners of its black square on the sheet
  // ('from') and on the photo ('to'). The black square goes from 18/156 to 138/156 of the picture
  // of a tag (the rest is its white edge). OpenCV gives the corners clockwise, from the top left.
  // A number found twice (a false tag): the last one counts.
  var from = [];
  var to = [];
  var middles = [];
  var ids = Array.from(numbers.data32S);
  for (var t = 0; t < sheet.tags.length; t++) {
    var tag = sheet.tags[t];
    var last = ids.lastIndexOf(tag[0]);
    if (last < 0) continue;
    var near = tag[3] * 18 / 156;
    var far = tag[3] * 138 / 156;
    from.push(tag[1] + near, tag[2] + near, tag[1] + far, tag[2] + near,
              tag[1] + far, tag[2] + far, tag[1] + near, tag[2] + far);
    var square = corners.get(last);
    to.push.apply(to, Array.from(square.data32F));
    square.delete();
    middles.push(tag[1] + tag[3] / 2, tag[2] + tag[3] / 2);
  }
  var found = middles.length / 2;

  var answer = null;
  var page = paperSizes[sheet.paper] || paperSizes.A4;
  if (found < 3) {
    answer = { problem: found + ' of the ' + sheet.tags.length + ' tags of the sheet found, at least 3 are needed. ' +
                        'Take the photo again, from above, with the whole sheet in it.' };
  } else {
    // The tags must be spread over the sheet (2 hundredths of it at least), or the sheet
    // could lie in many ways
    var points = cv.matFromArray(found, 1, cv.CV_32FC2, middles);
    var hull = new cv.Mat();
    cv.convexHull(points, hull);
    var spread = cv.contourArea(hull);
    points.delete();
    hull.delete();
    if (spread < page[0] * page[1] * sheet.pixelsPerMm * sheet.pixelsPerMm * 0.02) {
      answer = { problem: 'The tags found are all close together. Take the photo again with the whole sheet in it.' };
    }
  }

  var turn = null;
  if (!answer) {
    // The 'homography': how the sheet is turned, stretched and tilted on the photo. RANSAC
    // leaves out the corners that disagree with the others by more than 5 pixels of the photo.
    var fromPoints = cv.matFromArray(from.length / 2, 1, cv.CV_64FC2, from);
    var toPoints = cv.matFromArray(to.length / 2, 1, cv.CV_64FC2, to);
    turn = cv.findHomography(fromPoints, toPoints, cv.RANSAC, 5);
    fromPoints.delete();
    toPoints.delete();
    if (turn.empty()) answer = { problem: 'The tags found do not fit together. Take the photo again, from above.' };
  }

  if (!answer) {
    var sheetToPhoto = Array.from(turn.data64F);
    var area = sheet.area;
    var mmWide = area[2] / sheet.pixelsPerMm;
    var mmHigh = area[3] / sheet.pixelsPerMm;

    // How many pixels of the photo there are for each mm of the map: from its corners on the photo
    var c = [project(sheetToPhoto, area[0], area[1]), project(sheetToPhoto, area[0] + area[2], area[1]),
             project(sheetToPhoto, area[0] + area[2], area[1] + area[3]), project(sheetToPhoto, area[0], area[1] + area[3])];
    function apart(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
    var photoPixelsPerMm = ((apart(c[0], c[1]) + apart(c[3], c[2])) / 2 / mmWide +
                            (apart(c[0], c[3]) + apart(c[1], c[2])) / 2 / mmHigh) / 2;

    // The straight map has as many pixels as the photo has there, but not more than the picture
    // of the sheet (more would make the sheet blurry, and blurry printed edges look like ink),
    // and between 1600 and 2800 pixels wide: a thin pen line stays visible, and a large photo
    // does not take twice the time.
    var width = Math.floor(Math.min(Math.round(area[2]), 2800, Math.max(1600, Math.round(photoPixelsPerMm * mmWide))));
    var height = Math.round(width * area[3] / area[2]);

    // From a pixel of the straight map to the sheet, then to the photo
    var grid = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, width - 1, 0, width - 1, height - 1, 0, height - 1]);
    var place = cv.matFromArray(4, 1, cv.CV_32FC2, [area[0], area[1], area[0] + area[2], area[1],
                                                    area[0] + area[2], area[1] + area[3], area[0], area[1] + area[3]]);
    var gridToSheet = cv.getPerspectiveTransform(grid, place);
    var mapToPhoto = times3(sheetToPhoto, Array.from(gridToSheet.data64F));
    grid.delete();
    place.delete();
    gridToSheet.delete();

    // When a pixel of the map covers many pixels of the photo, the photo is blurred first:
    // else each pixel of the map takes only one pixel of the photo, and the map gets grainy.
    var a = project(mapToPhoto, width / 2, height / 2);
    var b = project(mapToPhoto, width / 2 + 1, height / 2);
    var step = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (step > 1.6) cv.GaussianBlur(photo, photo, new cv.Size(0, 0), 0.45 * step);

    var matrix = cv.matFromArray(3, 3, cv.CV_64F, mapToPhoto);
    var size = new cv.Size(width, height);
    var straight = new cv.Mat();
    cv.warpPerspective(photo, straight, matrix, size, cv.INTER_LINEAR | cv.WARP_INVERSE_MAP, cv.BORDER_REPLICATE);

    // What the photo shows of the map: 255 where it shows, 0 where the map is off the photo
    var inside = new cv.Mat(photo.rows, photo.cols, cv.CV_8U, new cv.Scalar(255));
    var shown = new cv.Mat();
    cv.warpPerspective(inside, shown, matrix, size, cv.INTER_NEAREST | cv.WARP_INVERSE_MAP, cv.BORDER_CONSTANT, new cv.Scalar(0));

    var result = document.createElement('canvas');
    showOnCanvas(result, fromMat(straight), shown.data, width, height);
    answer = { canvas: result, tags: found };

    matrix.delete();
    straight.delete();
    inside.delete();
    shown.delete();
  }

  if (turn) turn.delete();
  photo.delete();
  grey.delete();
  dictionary.delete();
  settings.delete();
  refine.delete();
  detector.delete();
  corners.delete();
  numbers.delete();
  rejected.delete();
  return answer;
}

// Paints a picture (red, green, blue: 3 bytes for each pixel) on a canvas, see-through where
// 'shown' is 0
function showOnCanvas(canvas, rgb, shown, width, height) {
  canvas.width = width;
  canvas.height = height;
  var pen = canvas.getContext('2d');
  var picture = pen.createImageData(width, height);
  for (var i = 0; i < width * height; i++) {
    picture.data[4 * i] = rgb[3 * i];
    picture.data[4 * i + 1] = rgb[3 * i + 1];
    picture.data[4 * i + 2] = rgb[3 * i + 2];
    picture.data[4 * i + 3] = shown[i] ? 255 : 0;
  }
  pen.putImageData(picture, 0, 0);
}

// ---------------------------------------------------------------------------
// What was drawn on the sheet: all the steps
// ---------------------------------------------------------------------------

// Finds what was drawn on a straightened photo. paperCanvas: the map of the printed sheet (any
// size: it is made as large as the photo). Returns { stickers, lines, photo, width, height }, in
// pixels of the photo: each sticker is { x, y, shape, name, colour } and each line is
// { points, name, colour } (name: the name of its colour, null when it is none of the stock).
// photo is a canvas of the photo, lined up with the sheet.
function findDrawings(photoCanvas, paperCanvas, sheet) {
  var width = photoCanvas.width;
  var height = photoCanvas.height;
  var pixelsPerMm = width / (sheet.area[2] / sheet.pixelsPerMm);

  // The photo: its red, green, blue, and where it shows the map (see straightenPhoto)
  var rgba = cv.imread(photoCanvas);
  var pixels = rgba.data;
  var shown = new Uint8Array(width * height);
  for (var i = 0; i < width * height; i++) shown[i] = pixels[4 * i + 3] ? 1 : 0;
  var photo = new cv.Mat();
  cv.cvtColor(rgba, photo, cv.COLOR_RGBA2RGB);
  rgba.delete();

  // The printed map, as large as the photo
  var paperRgba = cv.imread(paperCanvas);
  var paper = new cv.Mat();
  cv.cvtColor(paperRgba, paper, cv.COLOR_RGBA2RGB);
  paperRgba.delete();
  var clean = new cv.Mat();
  cv.resize(paper, clean, new cv.Size(width, height), 0, 0, cv.INTER_AREA);
  paper.delete();

  var valid = readableParts(shown, sheet, width, height, pixelsPerMm);
  var lined = lineUp(photo, clean, valid, width, height, pixelsPerMm);
  var added = whatWasAdded(lined, clean, valid, width, height, pixelsPerMm);

  // The colours of the photo (made as the sheet's colours) and of the printed map
  var correctedMat = toMat(added.corrected, width, height, 3);
  var lab = labOf(correctedMat);
  correctedMat.delete();
  var cleanBytes = fromMat(clean);
  var cleanLab = labOf(clean);

  var stickers = findStickers(lab, added.score, valid, added.covered, width, height, pixelsPerMm);
  var routes = findRoutes(added.score, valid, stickers.cover, lab, cleanBytes, cleanLab, width, height, pixelsPerMm);

  // The photo as it was lined up, to be shown on the map
  var linedCanvas = document.createElement('canvas');
  showOnCanvas(linedCanvas, fromMat(lined.photo), shown, width, height);

  if (lined.photo !== photo) lined.photo.delete();
  photo.delete();
  clean.delete();
  return { stickers: stickers.list, lines: routes, photo: linedCanvas, width: width, height: height };
}

// ---------------------------------------------------------------------------
// 2. Lining up the photo with the sheet
// ---------------------------------------------------------------------------

// Where the map can be read (a mask): not on the tags (with their white edge), nor on the
// 3.5 mm at the edge of the map, nor near what the photo does not show (4 mm around it).
function readableParts(shown, sheet, width, height, pixelsPerMm) {
  var valid = new Uint8Array(width * height).fill(1);

  for (var t = 0; t < sheet.tags.length; t++) {
    var box = tagBox(sheet, sheet.tags[t], width);
    var x0 = Math.max(0, Math.floor(box.left));
    var x1 = Math.min(width, Math.ceil(box.left + box.side));
    var y0 = Math.max(0, Math.floor(box.top));
    var y1 = Math.min(height, Math.ceil(box.top + box.side));
    for (var y = y0; y < y1; y++) valid.fill(0, y * width + x0, y * width + Math.max(x0, x1));
  }

  var edge = Math.max(2, Math.round(3.5 * pixelsPerMm));
  for (var row = 0; row < height; row++) {
    if (row < edge || row >= height - edge) {
      valid.fill(0, row * width, (row + 1) * width);
    } else {
      valid.fill(0, row * width, row * width + edge);
      valid.fill(0, (row + 1) * width - edge, (row + 1) * width);
    }
  }

  var margin = Math.max(3, Math.round(4 * pixelsPerMm));
  var inside = morph(shown, width, height, 'shrink', 'square', 2 * margin + 1);
  for (var i = 0; i < valid.length; i++) {
    if (!inside[i]) valid[i] = 0;
  }
  return valid;
}

// Lines up the straight photo with the printed map (two Mats of red, green, blue). Returns
// { photo, predicted, refined }: the photo lined up (a Mat), the printed map as this camera
// sees it (see fitColours), and whether the photo was moved.
function lineUp(photo, clean, valid, width, height, pixelsPerMm) {
  // First the whole photo, turned and tilted a little, as one piece ('ECC')
  var predicted = fitColours(clean, photo, valid, width, height);
  var ecc = refineWhole(photo, predicted, valid, width, height);
  var dense = refineInPieces(ecc.photo, fitColours(clean, ecc.photo, valid, width, height), valid,
                             width, height, 8 * pixelsPerMm);
  if (ecc.photo !== photo && ecc.photo !== dense.photo) ecc.photo.delete();
  return {
    photo: dense.photo,
    predicted: fitColours(clean, dense.photo, valid, width, height),
    refined: ecc.moved || dense.moved
  };
}

// The printed map as this camera, in this light, sees it (decimals, 3 for each pixel): each of
// red, green and blue of the photo is a sum of red, green and blue of the sheet (and a number),
// the sum that fits best on the pixels that can be read (one in 5, across and down). The pixels
// that fit worst (where something was drawn) are left out, 4 times over.
function fitColours(clean, photo, valid, width, height) {
  var c = clean.data;
  var p = photo.data;
  var samples = [];
  for (var y = 0; y < height; y += 5) {
    for (var x = 0; x < width; x += 5) {
      if (valid[y * width + x]) samples.push(y * width + x);
    }
  }
  var predicted = new Float32Array(width * height * 3);
  if (samples.length < 100) {
    for (var k = 0; k < predicted.length; k++) predicted[k] = c[k];
    return predicted;
  }

  var keep = samples.map(function () { return true; });
  var m;   // 4 rows (red, green, blue of the sheet, and 1) of 3 columns (red, green, blue of the photo)
  for (var round = 0; round < 4; round++) {
    m = leastSquares(samples, keep, c, p);
    var misfits = samples.map(function (s) {
      var error = 0;
      for (var out = 0; out < 3; out++) {
        var value = c[3 * s] * m[out] + c[3 * s + 1] * m[3 + out] + c[3 * s + 2] * m[6 + out] + m[9 + out];
        error += (value - p[3 * s + out]) * (value - p[3 * s + out]);
      }
      return Math.sqrt(error);
    });
    var limit = Math.max(4, quantile(misfits, 0.82));
    keep = misfits.map(function (misfit) { return misfit <= limit; });
  }

  for (var i = 0; i < width * height; i++) {
    for (var o = 0; o < 3; o++) {
      var v = c[3 * i] * m[o] + c[3 * i + 1] * m[3 + o] + c[3 * i + 2] * m[6 + o] + m[9 + o];
      predicted[3 * i + o] = Math.min(255, Math.max(0, v));
    }
  }
  return predicted;
}

// The 4×3 numbers m that make (red, green, blue, 1) of the sheet times m nearest to red, green,
// blue of the photo, on the kept samples ('least squares': the 'normal equations' are solved)
function leastSquares(samples, keep, c, p) {
  var a = [];   // 4×4: the sums of the sheet's values times each other
  var b = [];   // 4×3: the sums of the sheet's values times the photo's
  for (var i = 0; i < 16; i++) a.push(0);
  for (var j = 0; j < 12; j++) b.push(0);
  for (var s = 0; s < samples.length; s++) {
    if (!keep[s]) continue;
    var q = samples[s];
    var v = [c[3 * q], c[3 * q + 1], c[3 * q + 2], 1];
    for (var r = 0; r < 4; r++) {
      for (var k = 0; k < 4; k++) a[4 * r + k] += v[r] * v[k];
      for (var o = 0; o < 3; o++) b[3 * r + o] += v[r] * p[3 * q + o];
    }
  }
  // Gaussian elimination
  for (var col = 0; col < 4; col++) {
    var best = col;
    for (var row = col + 1; row < 4; row++) {
      if (Math.abs(a[4 * row + col]) > Math.abs(a[4 * best + col])) best = row;
    }
    for (var e = 0; e < 4; e++) { var t = a[4 * col + e]; a[4 * col + e] = a[4 * best + e]; a[4 * best + e] = t; }
    for (var f = 0; f < 3; f++) { var u = b[3 * col + f]; b[3 * col + f] = b[3 * best + f]; b[3 * best + f] = u; }
    for (var other = 0; other < 4; other++) {
      if (other === col || a[4 * col + col] === 0) continue;
      var times = a[4 * other + col] / a[4 * col + col];
      for (var g = 0; g < 4; g++) a[4 * other + g] -= times * a[4 * col + g];
      for (var h = 0; h < 3; h++) b[3 * other + h] -= times * b[3 * col + h];
    }
  }
  var m = [];
  for (var n = 0; n < 4; n++) {
    for (var z = 0; z < 3; z++) m.push(a[4 * n + n] ? b[3 * n + z] / a[4 * n + n] : 0);
  }
  return m;
}

// The photo turned and tilted a little as one piece, to lie on the printed map ('ECC', on
// pictures at most 900 pixels wide). Returns { photo, moved }: the same photo when it did not work.
function refineWhole(photo, predicted, valid, width, height) {
  var times = Math.min(1, 900 / Math.max(width, height));
  var small = new cv.Size(Math.max(32, Math.round(width * times)), Math.max(32, Math.round(height * times)));

  function prepare(rgb) {
    var grey = new cv.Mat();
    cv.cvtColor(rgb, grey, cv.COLOR_RGB2GRAY);
    cv.resize(grey, grey, small, 0, 0, cv.INTER_AREA);
    grey.convertTo(grey, cv.CV_32F);
    cv.GaussianBlur(grey, grey, new cv.Size(0, 0), 1.2);
    return grey;
  }
  var predictedMat = toMat(toBytes(predicted), width, height, 3);
  var template = prepare(predictedMat);
  var moving = prepare(photo);
  predictedMat.delete();
  var validMat = toMat(valid, width, height);
  var mask = new cv.Mat();
  cv.resize(validMat, mask, small, 0, 0, cv.INTER_NEAREST);
  validMat.delete();

  var warp = cv.Mat.eye(3, 3, cv.CV_32F);
  var worked = true;
  try {
    cv.findTransformECC(template, moving, warp, cv.MOTION_HOMOGRAPHY,
                        new cv.TermCriteria(cv.TermCriteria_EPS + cv.TermCriteria_COUNT, 60, 1e-6), mask, 5);
  } catch (error) {
    worked = false;   // it did not find how
  }
  var w = Array.from(warp.data32F);
  template.delete();
  moving.delete();
  mask.delete();
  warp.delete();
  if (!worked || !w.every(isFinite)) return { photo: photo, moved: false };

  // From the small picture to the whole photo
  var sx = small.width / width;
  var sy = small.height / height;
  var whole = times3(times3([1 / sx, 0, 0, 0, 1 / sy, 0, 0, 0, 1], w), [sx, 0, 0, 0, sy, 0, 0, 0, 1]);

  // A corner may not move by more than 6 pixels, or 2 hundredths of the width: more is a mistake
  var shift = 0;
  [[0, 0], [width - 1, 0], [width - 1, height - 1], [0, height - 1]].forEach(function (corner) {
    var moved = project(whole, corner[0], corner[1]);
    shift = Math.max(shift, Math.hypot(moved[0] - corner[0], moved[1] - corner[1]));
  });
  if (!isFinite(shift) || shift > Math.max(6, width * 0.02)) return { photo: photo, moved: false };

  var matrix = cv.matFromArray(3, 3, cv.CV_32F, whole);
  var lined = new cv.Mat();
  cv.warpPerspective(photo, lined, matrix, new cv.Size(width, height), cv.INTER_LINEAR | cv.WARP_INVERSE_MAP,
                     cv.BORDER_REPLICATE);
  matrix.delete();
  return { photo: lined, moved: true };
}

// Paper that curls between the tags is still a few mm off after that, and each printed edge that
// is off would look like ink. So the photo is cut in overlapping pieces (8 × 8, then 14 × 14,
// then 22 × 22), and how far each piece is from the printed map is measured. Pieces that can't
// say (blank paper, or covered with stickers) take the value of their neighbours, and the photo
// is moved smoothly, by a different amount at each place: paper bends slowly.
// Returns { photo, moved }.
function refineInPieces(photo, predicted, valid, width, height, largest) {
  var predictedMat = toMat(toBytes(predicted), width, height, 3);
  var printedGrey = greyOf(predictedMat);
  predictedMat.delete();
  var totalX = new Float32Array(width * height);
  var totalY = new Float32Array(width * height);
  var lined = photo;
  var moved = false;

  [8, 14, 22].forEach(function (cells) {
    var pieces = piecesShifts(printedGrey, greyOf(lined), valid, width, height, cells);
    var good = [];
    var count = 0;
    for (var k = 0; k < cells * cells; k++) {
      good.push(pieces.response[k] >= 0.08 && Math.hypot(pieces.dx[k], pieces.dy[k]) <= largest);
      if (good[k]) count++;
    }
    if (count < Math.max(4, cells)) return;

    smoothShifts(pieces.dx, pieces.dy, good, pieces.response, cells);
    var fieldX = shiftsEverywhere(pieces.dx, pieces.xs, pieces.ys, width, height, cells);
    var fieldY = shiftsEverywhere(pieces.dy, pieces.xs, pieces.ys, width, height, cells);
    for (var i = 0; i < width * height; i++) {
      totalX[i] += fieldX[i];
      totalY[i] += fieldY[i];
    }

    // Each pixel of the new photo takes the pixel of the photo that far away
    var mapX = new Float32Array(width * height);
    var mapY = new Float32Array(width * height);
    for (var y = 0; y < height; y++) {
      for (var x = 0; x < width; x++) {
        mapX[y * width + x] = x + totalX[y * width + x];
        mapY[y * width + x] = y + totalY[y * width + x];
      }
    }
    var matX = toMat(mapX, width, height);
    var matY = toMat(mapY, width, height);
    var next = new cv.Mat();
    cv.remap(photo, next, matX, matY, cv.INTER_LINEAR, cv.BORDER_REPLICATE);
    matX.delete();
    matY.delete();
    if (lined !== photo) lined.delete();
    lined = next;
    moved = true;
  });
  return { photo: lined, moved: moved };
}

// How far each piece of the photo is from the same piece of the printed map: pieces on a
// cells × cells grid, twice as large as a cell, so they overlap. Returns the middles of the
// pieces (xs, ys: the outer pieces are pushed inwards, to stay on the picture) and, for each
// piece, dx, dy (the photo at (x + dx, y + dy) is the map at (x, y)) and 'response': how sure.
function piecesShifts(printedGrey, photoGrey, valid, width, height, cells) {
  var stepX = width / cells;
  var stepY = height / cells;
  var size = Math.floor(Math.min(width, height, Math.round(2 * Math.max(stepX, stepY))));
  size -= size % 2;
  var window = hanningWindow(size);

  // How many readable pixels there are above and left of each pixel, to count them in any box fast
  var readable = new Int32Array((width + 1) * (height + 1));
  for (var y = 0; y < height; y++) {
    for (var x = 0; x < width; x++) {
      readable[(y + 1) * (width + 1) + x + 1] = valid[y * width + x] + readable[y * (width + 1) + x + 1] +
                                                readable[(y + 1) * (width + 1) + x] - readable[y * (width + 1) + x];
    }
  }

  var starts = function (step, length) {
    var list = [];
    for (var i = 0; i < cells; i++) list.push(Math.min(Math.max(0, Math.round((i + 0.5) * step - size / 2)), length - size));
    return list;
  };
  var lefts = starts(stepX, width);
  var tops = starts(stepY, height);
  var result = { dx: new Float32Array(cells * cells), dy: new Float32Array(cells * cells),
                 response: new Float32Array(cells * cells),
                 xs: lefts.map(function (x0) { return x0 + size / 2; }),
                 ys: tops.map(function (y0) { return y0 + size / 2; }) };

  var a = new Float32Array(size * size);
  var b = new Float32Array(size * size);
  for (var j = 0; j < cells; j++) {
    for (var i = 0; i < cells; i++) {
      var x0 = lefts[i];
      var y0 = tops[j];
      var count = readable[(y0 + size) * (width + 1) + x0 + size] - readable[y0 * (width + 1) + x0 + size] -
                  readable[(y0 + size) * (width + 1) + x0] + readable[y0 * (width + 1) + x0];
      if (count / (size * size) < 0.5) continue;
      for (var r = 0; r < size; r++) {
        for (var s = 0; s < size; s++) {
          a[r * size + s] = printedGrey[(y0 + r) * width + x0 + s];
          b[r * size + s] = photoGrey[(y0 + r) * width + x0 + s];
        }
      }
      var shift = phaseShift(a, b, window, size);
      result.dx[j * cells + i] = shift.dx;
      result.dy[j * cells + i] = shift.dy;
      result.response[j * cells + i] = shift.response;
    }
  }
  return result;
}

// A 'Hanning window': 1 in the middle of a square, going smoothly down to 0 at its edges. A piece
// is multiplied by it, so that its edges do not count.
function hanningWindow(size) {
  var window = new Float32Array(size * size);
  for (var r = 0; r < size; r++) {
    var down = 0.5 * (1 - Math.cos(2 * Math.PI * r / (size - 1)));
    for (var c = 0; c < size; c++) window[r * size + c] = down * 0.5 * (1 - Math.cos(2 * Math.PI * c / (size - 1)));
  }
  return window;
}

// How far picture b is from picture a (squares of 'size' pixels), by 'phase correlation' (as
// OpenCV's phaseCorrelate): both are turned into waves (a 'Fourier transform'), and the waves
// of b are late on those of a by the shift. Returns { dx, dy, response }: b at (x + dx, y + dy)
// is a at (x, y), and response (0 to 1) says how clearly.
function phaseShift(a, b, window, size) {
  var side = cv.getOptimalDFTSize(size);   // a size that OpenCV turns into waves fast
  function waves(picture) {
    var padded = cv.Mat.zeros(side, side, cv.CV_32F);
    var values = padded.data32F;
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) values[r * side + c] = picture[r * size + c] * window[r * size + c];
    }
    var result = new cv.Mat();
    cv.dft(padded, result, cv.DFT_COMPLEX_OUTPUT);
    padded.delete();
    return result;
  }
  var wa = waves(a);
  var wb = waves(b);
  var p = wa.data32F;
  var q = wb.data32F;
  // Each wave of a times the opposite of b's, kept to the size 1: only how late it is stays
  for (var k = 0; k < p.length; k += 2) {
    var re = p[k] * q[k] + p[k + 1] * q[k + 1];
    var im = p[k + 1] * q[k] - p[k] * q[k + 1];
    var length = Math.sqrt(re * re + im * im);
    p[k] = length > 0 ? re / length : 0;
    p[k + 1] = length > 0 ? im / length : 0;
  }
  var back = new cv.Mat();
  cv.dft(wa, back, cv.DFT_INVERSE | cv.DFT_REAL_OUTPUT);
  wa.delete();
  wb.delete();

  // The waves back as a picture: a bright point where the shift is. Its quarters are swapped
  // so that 'no shift' is in the middle (as OpenCV's fftShift).
  // swapped[i]: where row (or column) i of the swapped picture is in the picture
  var half = side >> 1;
  var swapped = [];
  for (var i = 0; i < side; i++) swapped.push(i < 2 * half ? (i + half) % (2 * half) : i);
  var values = back.data32F;
  function at(y, x) {
    return values[swapped[y] * side + swapped[x]];
  }
  var peakX = 0;
  var peakY = 0;
  var peak = -Infinity;
  for (var y = 0; y < side; y++) {
    var row = swapped[y] * side;
    for (var x = 0; x < side; x++) {
      if (values[row + swapped[x]] > peak) {
        peak = values[row + swapped[x]];
        peakX = x;
        peakY = y;
      }
    }
  }
  // The middle of the 5 × 5 pixels around the brightest one, each counting by its brightness
  var sum = 0;
  var sumX = 0;
  var sumY = 0;
  for (var yy = Math.max(0, peakY - 2); yy <= Math.min(side - 1, peakY + 2); yy++) {
    for (var xx = Math.max(0, peakX - 2); xx <= Math.min(side - 1, peakX + 2); xx++) {
      sum += at(yy, xx);
      sumX += at(yy, xx) * xx;
      sumY += at(yy, xx) * yy;
    }
  }
  back.delete();
  var middleX = sumX / (sum + 2.2e-16);
  var middleY = sumY / (sum + 2.2e-16);
  return { dx: side / 2 - middleX, dy: side / 2 - middleY, response: sum / (side * side) };
}

// The pieces that can't say take the middle value of their neighbours that can, until all can.
// A piece that is sure keeps its value even when its neighbours disagree: near a curled edge,
// the shift does change fast. At the end the values are blurred a little.
function smoothShifts(dx, dy, good, response, cells) {
  good = good.slice();
  for (var round = 0; round < 6; round++) {
    var changed = false;
    for (var j = 0; j < cells; j++) {
      for (var i = 0; i < cells; i++) {
        var xs = [];
        var ys = [];
        for (var n = Math.max(0, j - 1); n < Math.min(cells, j + 2); n++) {
          for (var m = Math.max(0, i - 1); m < Math.min(cells, i + 2); m++) {
            if ((n !== j || m !== i) && good[n * cells + m]) {
              xs.push(dx[n * cells + m]);
              ys.push(dy[n * cells + m]);
            }
          }
        }
        if (xs.length === 0) continue;
        var k = j * cells + i;
        var mx = median(xs);
        var my = median(ys);
        var disagreement = Math.hypot(dx[k] - mx, dy[k] - my);
        var outlier = good[k] && xs.length >= 3 &&
                      ((disagreement > 4 && response[k] < 0.2) || disagreement > 15);
        if (!good[k] || outlier) {
          dx[k] = mx;
          dy[k] = my;
          if (!good[k]) {
            good[k] = true;
            changed = true;
          }
        }
      }
    }
    if (!changed) break;
  }
  // Nothing could say anywhere near: the middle value of all
  var goodX = [];
  var goodY = [];
  for (var g = 0; g < good.length; g++) {
    if (good[g]) {
      goodX.push(dx[g]);
      goodY.push(dy[g]);
    }
  }
  for (var b = 0; b < good.length; b++) {
    if (!good[b]) {
      dx[b] = goodX.length ? median(goodX) : 0;
      dy[b] = goodY.length ? median(goodY) : 0;
    }
  }
  [dx, dy].forEach(function (values) {
    var mat = toMat(values, cells, cells);
    cv.GaussianBlur(mat, mat, new cv.Size(3, 3), 0.8);
    values.set(mat.data32F);
    mat.delete();
  });
}

// From the shifts of the pieces (at their middles xs, ys) to a shift at each pixel, going
// straight from one middle to the next ('linear'). Past the outer pieces the shift goes on the
// same way: curl is strongest at the edges of the sheet. It is kept within the shifts measured
// (and half as much again), blurred a little, and made on one pixel in 8, then enlarged.
function shiftsEverywhere(field, xs, ys, width, height, cells) {
  var lowest = Infinity;
  var highest = -Infinity;
  for (var f = 0; f < field.length; f++) {
    lowest = Math.min(lowest, field[f]);
    highest = Math.max(highest, field[f]);
  }
  var span = highest - lowest;

  // Where a value v falls on a grid of middles: the piece before it, and how far on to the next
  function between(grid, v) {
    var i = 0;
    while (i < grid.length && grid[i] < v) i++;
    i = Math.min(Math.max(i - 1, 0), grid.length - 2);
    return { i: i, t: (v - grid[i]) / (grid[i + 1] - grid[i]) };
  }

  var smallWidth = Math.ceil(width / 8);
  var smallHeight = Math.ceil(height / 8);
  var small = new Float32Array(smallWidth * smallHeight);
  for (var r = 0; r < smallHeight; r++) {
    var down = between(ys, r * 8);
    for (var c = 0; c < smallWidth; c++) {
      var across = between(xs, c * 8);
      var top = field[down.i * cells + across.i] * (1 - across.t) + field[down.i * cells + across.i + 1] * across.t;
      var bottom = field[(down.i + 1) * cells + across.i] * (1 - across.t) +
                   field[(down.i + 1) * cells + across.i + 1] * across.t;
      var value = top * (1 - down.t) + bottom * down.t;
      small[r * smallWidth + c] = Math.min(highest + 0.5 * span + 1, Math.max(lowest - 0.5 * span - 1, value));
    }
  }
  var mat = toMat(small, smallWidth, smallHeight);
  cv.GaussianBlur(mat, mat, new cv.Size(0, 0), Math.max(1, 0.35 * (xs[1] - xs[0]) / 8));
  var large = new cv.Mat();
  cv.resize(mat, large, new cv.Size(width, height), 0, 0, cv.INTER_LINEAR);
  var result = fromMat(large);
  mat.delete();
  large.delete();
  return result;
}

// ---------------------------------------------------------------------------
// 3. What was added on the sheet
// ---------------------------------------------------------------------------

// Compares the lined up photo with the printed map. Returns:
//  - score: for each pixel, how much was added there (0 to 255);
//  - corrected: the photo with its light made even, in the colours of the printed map, so that a
//    pink sticker has the same colour under a warm lamp and in daylight (3 bytes for each pixel);
//  - covered: where printed detail is gone under something that hides it (a mask).
function whatWasAdded(lined, clean, valid, width, height, pixelsPerMm) {
  var photo = fromMat(lined.photo);
  var predicted = lined.predicted;

  // The light: what differs from the printed map slowly, over 8 mm and more (a shadow, one side
  // darker), is taken away. Pen lines are thin: they stay.
  var difference = new Float32Array(width * height * 3);
  for (var i = 0; i < difference.length; i++) difference[i] = photo[i] - predicted[i];
  var sigma = 8 * pixelsPerMm;
  var light = blurWide(difference, width, height, 3, sigma);
  var even = evenLight(photo, light);

  var radius = Math.floor(Math.min(8, Math.max(2, Math.round((lined.refined ? 0.6 : 1) * pixelsPerMm))));
  var printed = printedRange(predicted, width, height, radius);
  var added = outsideColours(even, printed, valid, width, height);

  // Once more, with the ink left out of the light: a sticker is a large dark spot, and blurred
  // into the 'light' it would leave a dark ring around itself that hides the lines passing by
  var ink = new Uint8Array(width * height);
  for (var p = 0; p < ink.length; p++) ink[p] = added[p] >= 14 ? 1 : 0;
  ink = morph(ink, width, height, 'grow', 'disc', Math.floor(3 * pixelsPerMm) | 1);
  var paper = new Float32Array(width * height);
  var paperDifference = new Float32Array(width * height * 3);
  for (var q = 0; q < paper.length; q++) {
    paper[q] = (!ink[q] && valid[q]) ? 1 : 0;
    for (var c = 0; c < 3; c++) paperDifference[3 * q + c] = difference[3 * q + c] * paper[q];
  }
  var support = blurWide(paper, width, height, 1, sigma);
  var paperLight = blurWide(paperDifference, width, height, 3, sigma);
  for (var s = 0; s < support.length; s++) {
    // Little clean paper nearby: the first light is kept
    var trust = Math.min(1, Math.max(0, support[s] / 0.25));
    for (var d = 0; d < 3; d++) {
      var masked = paperLight[3 * s + d] / Math.max(support[s], 1e-3);
      light[3 * s + d] = trust * masked + (1 - trust) * light[3 * s + d];
    }
  }
  even = evenLight(photo, light);
  added = outsideColours(even, printed, valid, width, height);

  // The score: a 'median' filter takes away lonely pixels
  var score = new Uint8Array(width * height);
  for (var a = 0; a < score.length; a++) score[a] = Math.min(255, Math.floor(added[a]));
  var scoreMat = toMat(score, width, height);
  cv.medianBlur(scoreMat, scoreMat, pixelsPerMm < 5 ? 3 : 5);
  score = fromMat(scoreMat);
  scoreMat.delete();

  var gains = colourGains(clean.data, even, valid, width, height);
  var corrected = new Uint8Array(width * height * 3);
  for (var g = 0; g < corrected.length; g++) corrected[g] = Math.min(255, even[g] / gains[g % 3]);

  return { score: score, corrected: corrected, covered: coveredDetail(even, predicted, valid, width, height, pixelsPerMm) };
}

// The photo with the light taken away (bytes)
function evenLight(photo, light) {
  var even = new Uint8Array(photo.length);
  for (var i = 0; i < photo.length; i++) even[i] = Math.min(255, Math.max(0, photo[i] - light[i]));
  return even;
}

// The lowest and highest L, a and b that the printed map has near each pixel ('radius' pixels
// around), as this camera sees it. Returns { low, high }: 3 bytes for each pixel.
function printedRange(predicted, width, height, radius) {
  var lab = blurredLab(toBytes(predicted), width, height);
  var disc = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(2 * radius + 1, 2 * radius + 1));
  var lowest = new cv.Mat();
  var highest = new cv.Mat();
  cv.erode(lab, lowest, disc);
  cv.dilate(lab, highest, disc);
  var range = { low: fromMat(lowest), high: fromMat(highest) };
  lab.delete();
  disc.delete();
  lowest.delete();
  highest.delete();
  return range;
}

// A picture (red, green, blue: bytes) blurred a little (3 × 3), in Lab (a Mat)
function blurredLab(bytes, width, height) {
  var mat = toMat(bytes, width, height, 3);
  cv.GaussianBlur(mat, mat, new cv.Size(3, 3), 0);
  cv.cvtColor(mat, mat, cv.COLOR_RGB2Lab);
  return mat;
}

// How far the colour of each pixel of the photo is from the colours that the printed map has
// near it (see printedRange). The edges of printed things are always a little off on a photo,
// but their blur only mixes colours that are there; ink brings a colour that is not. Lightness
// counts less than colour: a printed name that is a little off differs most in lightness, ink in
// colour.
function outsideColours(even, printed, valid, width, height) {
  var photoLab = blurredLab(even, width, height);
  var weights = [0.42, 1.25, 1.25];
  var o = photoLab.data;
  var low = printed.low;
  var high = printed.high;
  var distance = new Float32Array(width * height);
  for (var i = 0; i < width * height; i++) {
    if (!valid[i]) continue;
    var sum = 0;
    for (var c = 0; c < 3; c++) {
      var k = 3 * i + c;
      var outside = (Math.max(o[k] - high[k], 0) + Math.max(low[k] - o[k], 0)) * weights[c];
      sum += outside * outside;
    }
    distance[i] = Math.sqrt(sum);
  }
  photoLab.delete();
  return distance;
}

// For each of red, green and blue: how much darker or lighter the photo is than the printed map
// (photo = gain × map), on the readable pixels. Pixels that fit badly are left out, 4 times over.
function colourGains(clean, even, valid, width, height) {
  var gains = [1, 1, 1];
  var samples = [];
  for (var y = 0; y < height; y += 5) {
    for (var x = 0; x < width; x += 5) {
      if (valid[y * width + x]) samples.push(y * width + x);
    }
  }
  if (samples.length < 100) return gains;
  for (var c = 0; c < 3; c++) {
    var keep = samples.map(function (s) { return clean[3 * s + c] > 8; });
    for (var round = 0; round < 4; round++) {
      var kept = keep.filter(Boolean).length;
      if (kept < 50) break;
      var up = 0;
      var down = 0;
      for (var k = 0; k < samples.length; k++) {
        if (!keep[k]) continue;
        up += clean[3 * samples[k] + c] * even[3 * samples[k] + c];
        down += clean[3 * samples[k] + c] * clean[3 * samples[k] + c];
      }
      var gain = up / Math.max(1e-6, down);
      var misfits = samples.map(function (s) { return Math.abs(clean[3 * s + c] * gain - even[3 * s + c]); });
      var limit = Math.max(3, quantile(misfits.filter(function (m, k) { return keep[k]; }), 0.82));
      keep = samples.map(function (s, k) { return clean[3 * s + c] > 8 && misfits[k] <= limit; });
      gains[c] = gain;
    }
  }
  return gains.map(function (gain) { return Math.min(2.8, Math.max(0.35, gain)); });
}

// Where the printed map has detail (letters, an icon) but the photo is flat there: something
// that hides it lies on it. A black sticker on a dark printed icon has almost the colour of the
// icon, but the white of the icon is gone. Only used where it joins clear ink.
function coveredDetail(even, predicted, valid, width, height, pixelsPerMm) {
  var window = Math.max(5, Math.round(2.2 * pixelsPerMm) | 1);
  function spread(bytes) {
    // How much the grey changes around each pixel ('standard deviation')
    var rgb = toMat(bytes, width, height, 3);
    var grey = new cv.Mat();
    cv.cvtColor(rgb, grey, cv.COLOR_RGB2GRAY);
    grey.convertTo(grey, cv.CV_32F);
    var squares = new cv.Mat();
    cv.multiply(grey, grey, squares);
    var mean = new cv.Mat();
    var meanSquares = new cv.Mat();
    cv.blur(grey, mean, new cv.Size(window, window));
    cv.blur(squares, meanSquares, new cv.Size(window, window));
    var m1 = mean.data32F;
    var m2 = meanSquares.data32F;
    var result = new Float32Array(width * height);
    for (var i = 0; i < result.length; i++) result[i] = Math.sqrt(Math.max(0, m2[i] - m1[i] * m1[i]));
    rgb.delete();
    grey.delete();
    squares.delete();
    mean.delete();
    meanSquares.delete();
    return result;
  }
  var printed = spread(toBytes(predicted));
  var photo = spread(even);
  var covered = new Uint8Array(width * height);
  for (var i = 0; i < covered.length; i++) {
    covered[i] = (printed[i] >= 14 && photo[i] <= 0.42 * printed[i] && valid[i]) ? 1 : 0;
  }
  covered = morph(covered, width, height, 'close', 'disc', window);
  return morph(covered, width, height, 'open', 'disc', window);
}

// ---------------------------------------------------------------------------
// 4. Stickers
// ---------------------------------------------------------------------------

var shapes = ['circle', 'triangle', 'star'];
var turns = { circle: 360, triangle: 120, star: 72 };   // after this many degrees a shape looks the same
var starInside = 0.48;      // the inner corners of a star, for 1 at its tips
var searchScale = 0.35;     // stickers are looked for first on a picture this many times smaller
var cornerRounding = { triangle: 0.10, star: 0.05 };   // round corners: this part of the size

// The corners of a shape around (cx, cy): 'size' is the circle through its tips (in pixels),
// 'angle' in degrees (0: a triangle or star points up). A circle has 40 corners.
function shapeCorners(shape, size, angle, cx, cy) {
  var radius = size / 2;
  var turn = angle * Math.PI / 180;
  var points = [];
  if (shape === 'circle') {
    for (var i = 0; i < 40; i++) points.push([cx + Math.cos(2 * Math.PI * i / 40) * radius, cy + Math.sin(2 * Math.PI * i / 40) * radius]);
  } else if (shape === 'triangle') {
    for (var t = 0; t < 3; t++) {
      var a = turn - Math.PI / 2 + t * 2 * Math.PI / 3;
      points.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius]);
    }
  } else {
    for (var s = 0; s < 10; s++) {
      var b = turn - Math.PI / 2 + s * Math.PI / 5;
      var r = (s % 2 === 0) ? radius : radius * starInside;
      points.push([cx + Math.cos(b) * r, cy + Math.sin(b) * r]);
    }
  }
  return points;
}

// Paints a shape (1 inside) on a mask of width × height, its corners rounded as a die-cut
// sticker's. Only the part around the shape is painted: returns { left, top, width, height, data }.
function paintShape(shape, size, angle, cx, cy, width, height) {
  var reach = size / 2 + 3;   // the shape, and a little paper around it
  var left = Math.max(0, Math.trunc(cx - reach));
  var top = Math.max(0, Math.trunc(cy - reach));
  var right = Math.min(width, Math.trunc(cx + reach) + 2);
  var bottom = Math.min(height, Math.trunc(cy + reach) + 2);
  var part = { left: left, top: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
  if (part.width === 0 || part.height === 0) {
    part.data = new Uint8Array(0);
    return part;
  }
  var mat = cv.Mat.zeros(part.height, part.width, cv.CV_8U);
  fillCorners(mat, shapeCorners(shape, size, angle, cx - left, cy - top));
  var radius = Math.round((cornerRounding[shape] || 0) * size);
  if (radius >= 1) {
    var disc = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(2 * radius + 1, 2 * radius + 1));
    cv.morphologyEx(mat, mat, cv.MORPH_OPEN, disc);
    disc.delete();
  }
  part.data = fromMat(mat);
  mat.delete();
  return part;
}

// Fills the inside of a list of corners with 1, on a Mat of bytes (to a quarter of a pixel)
function fillCorners(mat, points) {
  var numbers = [];
  for (var i = 0; i < points.length; i++) numbers.push(Math.round(points[i][0] * 4), Math.round(points[i][1] * 4));
  var corners = cv.matFromArray(points.length, 1, cv.CV_32SC2, numbers);
  var list = new cv.MatVector();
  list.push_back(corners);
  cv.fillPoly(mat, list, new cv.Scalar(1), cv.LINE_8, 2);
  corners.delete();
  list.delete();
}

// A painted part, as a whole mask of width × height
function wholeMask(part, width, height) {
  var mask = new Uint8Array(width * height);
  for (var y = 0; y < part.height; y++) {
    mask.set(part.data.subarray(y * part.width, (y + 1) * part.width), (part.top + y) * width + part.left);
  }
  return mask;
}

// The 'stamp' of a shape: a small square mask (side × side, side odd) with the shape in its
// middle, laid on the picture to count what is under it
function shapeStamp(shape, size, angle) {
  var side = Math.ceil(size) + 3;
  side += 1 - side % 2;
  var middle = (side - 1) / 2;
  return { side: side, mask: wholeMask(paintShape(shape, size, angle, middle, middle, side, side), side, side) };
}

// How far the edge of a shape comes near its middle: the largest disc that fits in it
function innerRadius(shape, size) {
  var radius = size / 2;
  if (shape === 'circle') return radius;
  if (shape === 'triangle') return radius / 2;
  // a star: from the middle to the line from a tip to the next inner corner
  var tip = [0, radius];
  var inner = [starInside * radius * Math.sin(Math.PI / 5), starInside * radius * Math.cos(Math.PI / 5)];
  var edge = [inner[0] - tip[0], inner[1] - tip[1]];
  return Math.abs(edge[0] * -tip[1] - edge[1] * -tip[0]) / Math.hypot(edge[0], edge[1]);
}

// All the stamps looked for: each shape at 3 sizes (9 tenths of its size, 1.02 and 1.15 times),
// turned every 10 degrees (triangles) or 9 (stars). Each is a list of 'runs': pieces of its rows,
// [row, first column, column after the last], counted from its middle.
function makeStamps(sizes) {
  var stamps = [];
  shapes.forEach(function (shape) {
    var angles = [0];
    var step = (shape === 'triangle') ? 10 : 9;
    if (shape !== 'circle') {
      for (var a = step; a < turns[shape]; a += step) angles.push(a);
    }
    [0.9, 1.02, 1.15].forEach(function (scale) {
      angles.forEach(function (angle) {
        var stamp = shapeStamp(shape, sizes[shape] * scale, angle);
        var middle = (stamp.side - 1) / 2;
        var runs = [];
        var area = 0;
        for (var row = 0; row < stamp.side; row++) {
          for (var column = 0; column < stamp.side; column++) {
            var k = row * stamp.side + column;
            if (!stamp.mask[k]) continue;
            area++;
            if (column > 0 && stamp.mask[k - 1]) {
              runs[runs.length - 1][2]++;
            } else {
              runs.push([row - middle, column - middle, column - middle + 1]);
            }
          }
        }
        stamps.push({ shape: shape, size: sizes[shape] * scale, angle: angle, runs: runs, area: area });
      });
    });
  });
  return stamps;
}

// Finds the stickers. lab: the colours of the photo; score, valid, covered: see whatWasAdded.
// Returns { list, cover }: the stickers ({ x, y, shape, name, colour }), and for each pixel the
// number of the sticker that covers it (from 1; 0 for none), so that it is not taken for a line.
function findStickers(lab, score, valid, covered, width, height, pixelsPerMm) {
  var sizes = {};
  shapes.forEach(function (shape) { sizes[shape] = stock.sizes[shape] * pixelsPerMm; });
  var smallest = sizes.circle;
  var circleArea = Math.PI * (smallest / 2) * (smallest / 2);

  // Clear ink (20) and faint ink (12) joined to it: pale foil, the edges of glare. And printed
  // detail hidden by something (see coveredDetail).
  var strong = new Uint8Array(width * height);
  var weak = new Uint8Array(width * height);
  for (var i = 0; i < strong.length; i++) {
    strong[i] = (score[i] >= 20 && valid[i]) ? 1 : 0;
    weak[i] = ((score[i] >= 12 && valid[i]) || covered[i]) ? 1 : 0;
  }
  var evidence = joinedToStrong(weak, strong, width, height);

  // Only the thick parts: opening with a disc a seventh of a circle sticker wide takes away
  // the pen lines (a felt pen is 1.7 mm wide) but keeps the stickers
  var radius = Math.max(2, Math.round(0.14 * smallest));
  var thick = morph(evidence, width, height, 'open', 'disc', 2 * radius + 1);
  var blobs = partsOf(thick, width, height, 8, true);

  var stamps = makeStamps({ circle: sizes.circle * searchScale, triangle: sizes.triangle * searchScale,
                            star: sizes.star * searchScale });
  var cover = new Int32Array(width * height);
  var found = [];
  var margin = Math.trunc(Math.max(sizes.circle, sizes.triangle, sizes.star));

  for (var b = 1; b < blobs.count; b++) {
    var box = blobs.boxes[b];
    if (box.area < 0.2 * circleArea) continue;

    // The blob with room for the largest sticker around it
    var x0 = Math.max(0, box.left - margin);
    var y0 = Math.max(0, box.top - margin);
    var x1 = Math.min(width, box.left + box.width + margin);
    var y1 = Math.min(height, box.top + box.height + margin);
    var piece = { x0: x0, y0: y0, width: x1 - x0, height: y1 - y0 };
    var n = piece.width * piece.height;
    var core = new Uint8Array(n);
    var pieceEvidence = new Uint8Array(n);
    var pieceValid = new Uint8Array(n);
    var pieceLab = new Uint8Array(3 * n);
    for (var y = 0; y < piece.height; y++) {
      for (var x = 0; x < piece.width; x++) {
        var whole = (y0 + y) * width + x0 + x;
        var here = y * piece.width + x;
        core[here] = (blobs.labels[whole] === b) ? 1 : 0;
        pieceEvidence[here] = evidence[whole];
        pieceValid[here] = valid[whole];
        pieceLab[3 * here] = lab[3 * whole];
        pieceLab[3 * here + 1] = lab[3 * whole + 1];
        pieceLab[3 * here + 2] = lab[3 * whole + 2];
      }
    }
    // Back to its whole size (the corners that opening rounded off), its holes filled
    var union = morph(core, piece.width, piece.height, 'grow', 'disc', 2 * radius + 7);
    for (var u = 0; u < n; u++) union[u] = union[u] && pieceEvidence[u] ? 1 : 0;
    fillHoles(union, piece.width, piece.height, 0.6 * circleArea);

    piece.union = union;
    piece.valid = pieceValid;
    piece.lab = pieceLab;
    var stickers = stickersOfBlob(piece, sizes, stamps, circleArea);
    for (var s = 0; s < stickers.length; s++) {
      var sticker = stickers[s];
      found.push(sticker);
      sticker.number = found.length;
      for (var p = 0; p < sticker.mask.length; p++) {
        if (!sticker.mask[p]) continue;
        var py = Math.floor(p / piece.width);
        var place = (y0 + py) * width + x0 + p - py * piece.width;
        if (cover[place] === 0) cover[place] = sticker.number;
      }
      sticker.x += x0;
      sticker.y += y0;
      sticker.mask = null;
    }
  }

  var kept = keepStickers(found, cover);
  nameStickers(kept);
  return {
    list: kept.map(function (s) {
      return { x: s.x, y: s.y, shape: s.shape, name: s.name, colour: colourOfName(stock.colours, s.name) };
    }),
    cover: cover
  };
}

// Fills the holes of a mask that are at most 'largest' pixels (glare and the shine of foil
// inside a sticker), and that do not touch its edge
function fillHoles(mask, width, height, largest) {
  var inverse = mask.map(function (v) { return v ? 0 : 1; });
  var holes = partsOf(inverse, width, height, 4, true);
  var fill = new Uint8Array(holes.count);
  for (var h = 1; h < holes.count; h++) {
    var box = holes.boxes[h];
    var touches = box.left === 0 || box.top === 0 || box.left + box.width === width || box.top + box.height === height;
    if (!touches && box.area <= largest) fill[h] = 1;
  }
  for (var i = 0; i < mask.length; i++) {
    if (fill[holes.labels[i]] && inverse[i]) mask[i] = 1;
  }
}

// The stickers of one blob: one sticker, or a pile of stickers that touch or lie on each other
function stickersOfBlob(piece, sizes, stamps, circleArea) {
  var width = piece.width;
  var height = piece.height;
  var n = width * height;
  var union = piece.union;

  // The paper around the blob (a pixel away from it), where it can be read
  var near = morph(union, width, height, 'grow', 'square', 3);
  var background = new Uint8Array(n);
  for (var i = 0; i < n; i++) background[i] = (!near[i] && piece.valid[i]) ? 1 : 0;

  // The colours of the blob, and which shapes each may be
  var clusters = colourClusters(piece.lab, union, width, height, circleArea);
  var allowed = [];
  for (var k = 0; k < clusters.count; k++) {
    var colours = [];
    for (var p = 0; p < n; p++) {
      if (clusters.labels[p] === k) colours.push([piece.lab[3 * p], piece.lab[3 * p + 1], piece.lab[3 * p + 2]]);
    }
    allowed.push(colours.length ? allowedShapes(medianColour(colours)) : { circle: true, triangle: true, star: true });
  }

  // The search, on a picture 0.35 times as large
  var smallWidth = Math.max(8, Math.round(width * searchScale));
  var smallHeight = Math.max(8, Math.round(height * searchScale));
  var unseen = piece.valid.map(function (v) { return v ? 0 : 1; });
  var small = {
    width: smallWidth,
    height: smallHeight,
    union: nearestResize(union, width, height, smallWidth, smallHeight),
    labels: nearestResize(clusters.labels, width, height, smallWidth, smallHeight),
    background: nearestResize(background, width, height, smallWidth, smallHeight),
    unseen: nearestResize(unseen, width, height, smallWidth, smallHeight),
    clusters: clusters.count,
    allowed: allowed
  };
  small.distance = distanceToPaper(small.union, smallWidth, smallHeight, 5);
  var found = layStamps(small, stamps);

  // Each sticker found, made exact on the whole picture, against its own colour. Other colours
  // count neither for nor against it (a sticker can lie on it, or under it), nor do other
  // stickers of its colour. When it is mostly hidden, or its shape was a close call, the other
  // shapes are tried too: a green triangle between two circles showed only a wedge and a tip,
  // and was first taken for a circle.
  var fits = found.map(function (item) {
    return { shape: item.shape, size: item.size / searchScale, angle: item.angle,
             x: (item.x + 0.5) / searchScale - 0.5, y: (item.y + 0.5) / searchScale - 0.5 };
  });
  var masks = fits.map(function (fit) {
    return wholeMask(paintShape(fit.shape, fit.size, fit.angle, fit.x, fit.y, width, height), width, height);
  });
  for (var f = 0; f < fits.length; f++) {
    var fit = fits[f];
    var cluster = found[f].cluster;
    var own = new Uint8Array(n);
    var neutral = new Uint8Array(n);
    for (var q = 0; q < n; q++) {
      var same = union[q] && clusters.labels[q] === cluster;
      var otherSame = false;
      for (var g = 0; g < fits.length; g++) {
        if (g !== f && found[g].cluster === cluster && masks[g][q]) otherSame = true;
      }
      own[q] = (same && !otherSame) ? 1 : 0;
      neutral[q] = ((union[q] && !same) || otherSame || !piece.valid[q]) ? 1 : 0;
    }
    var candidates = [bestFit(fit.shape, fit.size, fit.angle, fit.x, fit.y, own, neutral, width, height)];
    var doubtful = found[f].hidden > 0.25 * found[f].area || found[f].margin < 0.12 || found[f].gain < 0.7 * found[f].area;
    if (doubtful) {
      shapes.forEach(function (shape) {
        if (shape === fit.shape || !allowed[cluster][shape]) return;
        var seed = seedFit(shape, sizes[shape], fit.x, fit.y, own, neutral, width, height);
        candidates.push(bestFit(shape, sizes[shape], seed.angle, seed.x, seed.y, own, neutral, width, height));
      });
    }
    var best = candidates[0];
    for (var c = 1; c < candidates.length; c++) {
      if (candidates[c].overlap > best.overlap) best = candidates[c];
    }
    fits[f] = { shape: best.shape, size: best.size, angle: best.angle % turns[best.shape], x: best.x, y: best.y };
    masks[f] = wholeMask(paintShape(fits[f].shape, fits[f].size, fits[f].angle, fits[f].x, fits[f].y, width, height),
                         width, height);
  }

  var placed = [];
  for (var e = 0; e < fits.length; e++) placed.push({ item: found[e], fit: fits[e], mask: masks[e] });
  placed = dropBuried(placed, union, clusters.labels);

  return placed.map(function (entry) {
    var mask = entry.mask;
    var cluster = entry.item.cluster;
    // Its colour, measured on what shows of its own colour (not on another sticker of that colour)
    var own = new Uint8Array(n);
    var area = 0;
    var hiddenByOthers = 0;
    for (var p = 0; p < n; p++) {
      if (!mask[p]) continue;
      area++;
      var otherSame = false;
      placed.forEach(function (other) {
        if (other !== entry && other.item.cluster === cluster && other.mask[p]) otherSame = true;
      });
      if (union[p] && clusters.labels[p] === cluster && !otherSame) own[p] = 1;
      if (union[p] && clusters.labels[p] !== cluster && clusters.labels[p] >= 0) hiddenByOthers++;
    }
    return {
      shape: entry.fit.shape,
      x: entry.fit.x,
      y: entry.fit.y,
      size: entry.fit.size,
      fill: entry.item.gain / entry.item.area,     // how much of its shape its colour fills
      hidden: hiddenByOthers / Math.max(1, area),   // how much of it other colours hide
      score: entry.item.score / entry.item.area,
      lab: robustColour(piece.lab, own, width, height),
      mask: mask
    };
  });
}

// The colours of a blob (Lab, 'labels' for each pixel: -1 for glare and outside), found by
// 'k-means': k colours are placed, each pixel goes to the nearest, each colour moves to the
// middle of its pixels, and again. As many colours as the blob could hold stickers, plus one
// (at most 8); then colours nearer than 16 are joined, and colours of very few pixels dropped.
// Lightness counts a quarter: the lit and the shaded half of a sticker, or the dull and the
// shining part of a gold star, differ most in lightness, and must stay one colour.
function colourClusters(lab, blob, width, height, unitArea) {
  var labels = new Int32Array(width * height).fill(-1);
  var features = [];
  var places = [];
  var glare = [];
  for (var i = 0; i < blob.length; i++) {
    if (!blob[i]) continue;
    var l = lab[3 * i];
    var chroma = Math.hypot(lab[3 * i + 1] - 128, lab[3 * i + 2] - 128);
    features.push([l * 0.25, lab[3 * i + 1], lab[3 * i + 2]]);
    places.push(i);
    glare.push(l > 232 && chroma < 12);
  }
  var usable = features.filter(function (f, k) { return !glare[k]; });
  if (usable.length < 20) {
    places.forEach(function (place) { labels[place] = 0; });
    return { labels: labels, count: 1 };
  }

  var k = Math.min(8, Math.max(1, Math.floor(usable.length / 400)));
  k = Math.min(k, Math.ceil(usable.length / unitArea) + 1);
  // At most 20000 pixels are used to find the colours: one in every few
  var sample = usable;
  if (usable.length > 20000) {
    sample = [];
    for (var s = 0; s < 20000; s++) sample.push(usable[Math.floor(s * usable.length / 20000)]);
  }
  var data = cv.matFromArray(sample.length, 3, cv.CV_32F, [].concat.apply([], sample));
  var sampleLabels = new cv.Mat();
  var centresMat = new cv.Mat();
  cv.kmeans(data, k, sampleLabels, new cv.TermCriteria(cv.TermCriteria_EPS + cv.TermCriteria_MAX_ITER, 30, 0.5),
            3, cv.KMEANS_PP_CENTERS, centresMat);
  var centres = [];
  for (var c = 0; c < centresMat.rows; c++) centres.push(Array.from(centresMat.data32F.subarray(3 * c, 3 * c + 3)));
  data.delete();
  sampleLabels.delete();
  centresMat.delete();

  function nearestCentre(feature) {
    var best = 0;
    for (var j = 1; j < centres.length; j++) {
      if (dist3(feature, centres[j]) < dist3(feature, centres[best])) best = j;
    }
    return best;
  }
  // Join the two nearest colours while they are nearer than 16
  while (centres.length >= 2) {
    var closest = Infinity;
    var a = 0;
    var b = 1;
    for (var x = 0; x < centres.length; x++) {
      for (var y = x + 1; y < centres.length; y++) {
        if (dist3(centres[x], centres[y]) < closest) {
          closest = dist3(centres[x], centres[y]);
          a = x;
          b = y;
        }
      }
    }
    if (closest >= 16) break;
    var counts = new Array(centres.length).fill(0);
    usable.forEach(function (f) { counts[nearestCentre(f)]++; });
    var na = Math.max(1, counts[a]);
    var nb = Math.max(1, counts[b]);
    var joined = [0, 1, 2].map(function (d) { return (centres[a][d] * na + centres[b][d] * nb) / (na + nb); });
    centres = centres.filter(function (centre, index) { return index !== a && index !== b; });
    centres.push(joined);
  }
  // Colours of very few pixels are dropped
  var assigned = features.map(nearestCentre);
  var sizes = new Array(centres.length).fill(0);
  assigned.forEach(function (j, index) { if (!glare[index]) sizes[j]++; });
  var enough = sizes.map(function (size) { return size >= Math.max(30, 0.03 * usable.length); });
  if (enough.indexOf(false) >= 0 && enough.indexOf(true) >= 0) {
    centres = centres.filter(function (centre, index) { return enough[index]; });
    assigned = features.map(nearestCentre);
  }
  places.forEach(function (place, index) { labels[place] = glare[index] ? -1 : assigned[index]; });
  return { labels: labels, count: centres.length };
}

// The distance between two colours of 3 numbers
function dist3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

// Lays the stamps on a blob (the small picture), one sticker at a time: each time, the stamp
// that explains most of one colour of the blob wins, and its pixels are explained. Bare paper
// under a stamp counts against it (twice); the other colours count neither for nor against it
// (they may be a sticker lying on top). A sticker partly under stickers already found is judged
// on the part that shows. Stops when nothing left passes as a sticker (at most 12).
// Returns the stickers found: { shape, size, angle, x, y, cluster, score, gain, hidden, area, margin }.
function layStamps(blob, stamps) {
  var width = blob.width;
  var height = blob.height;
  var n = width * height;
  var count = blob.clusters;                     // how many colours the blob has
  var explained = new Uint8Array(n);
  var claimedBy = new Int32Array(n).fill(-1);    // the colour of the sticker that explained a pixel
  var found = [];
  var smallest = Infinity;
  var smallestStamp = Infinity;
  stamps.forEach(function (stamp) {
    if (stamp.shape === 'circle') smallest = Math.min(smallest, stamp.size);
    smallestStamp = Math.min(smallestStamp, stamp.area);
  });
  // The colour of a sticker has a solid body; the thin rings of mixed colours where two stickers
  // meet do not ('loose'). Where a sticker would be mostly hidden by one of its own colour, a
  // thicker body is needed ('strict'): a red pen line going back and forth beside a red triangle
  // was taken for a hidden star.
  var loose = Math.max(2, 0.12 * smallest);
  var strict = Math.max(2, 0.2 * smallest);

  // Where the middle of each stamp may be: a sticker is solid around its middle (the blob is
  // 0.55 of its inner radius deep there at least). Only these places are tried: no other place
  // can win.
  var middles = {};
  stamps.forEach(function (stamp) {
    var key = stamp.shape + stamp.size;
    if (middles[key]) return;
    var needed = 0.55 * innerRadius(stamp.shape, stamp.size);
    middles[key] = [];
    for (var q = 0; q < n; q++) {
      if (blob.distance[q] >= needed) middles[key].push(q);
    }
  });

  var own = new Float64Array(count);   // for each colour: its pixels under a stamp, not explained yet
  var paperSums = rowSums(blob.background, width, height);   // the paper around the blob

  for (var round = 0; round < 12; round++) {
    // For each pixel: what is left to explain, the colour it shows there (-1: none, or glare; with
    // one colour, all the blob left), and whether it is hidden (explained, or off the photo)
    var left = new Uint8Array(n);
    var colourOf = new Int32Array(n).fill(-1);
    var hidden = new Uint8Array(n);
    var leftCount = 0;
    for (var i = 0; i < n; i++) {
      left[i] = (blob.union[i] && !explained[i]) ? 1 : 0;
      leftCount += left[i];
      if (count > 1 && !explained[i]) colourOf[i] = blob.labels[i];
      if (count === 1 && left[i]) colourOf[i] = 0;
      hidden[i] = (explained[i] || blob.unseen[i]) ? 1 : 0;
    }
    if (leftCount < 0.12 * smallestStamp) break;
    // To count what is under a stamp: row sums of what is hidden, what is left, and for each colour
    // its pixels left, those in its solid and in its thicker body, and those that stickers of that
    // colour explain
    var hiddenSums = rowSums(hidden, width, height);
    var leftSums = rowSums(left, width, height);
    var ownSums = [];
    var looseSums = [];
    var strictSums = [];
    var claimedSums = [];
    for (var k = 0; k < count; k++) {
      var mask = new Uint8Array(n);
      var claimed = new Uint8Array(n);
      for (var p = 0; p < n; p++) {
        mask[p] = colourOf[p] === k ? 1 : 0;
        claimed[p] = claimedBy[p] === k ? 1 : 0;
      }
      var depth = distanceToPaper(mask, width, height, 3);
      ownSums.push(rowSums(mask, width, height));
      looseSums.push(rowSums(depth.map(function (v) { return v >= loose ? 1 : 0; }), width, height));
      strictSums.push(rowSums(depth.map(function (v) { return v >= strict ? 1 : 0; }), width, height));
      claimedSums.push(rowSums(claimed, width, height));
    }

    var best = null;
    var shapeScores = {};   // for each shape, its best score at each place: for the margin
    for (var t = 0; t < stamps.length; t++) {
      var stamp = stamps[t];
      if (!blob.allowed.some(function (allowed) { return allowed[stamp.shape]; })) continue;
      if (!shapeScores[stamp.shape]) shapeScores[stamp.shape] = new Float32Array(n).fill(-1e9);
      var scores = shapeScores[stamp.shape];
      var area = stamp.area;
      var places = middles[stamp.shape + stamp.size];

      for (var m = 0; m < places.length; m++) {
        var q = places[m];
        var x = q % width;
        var y = (q - x) / width;
        var runs = stamp.runs;
        // The colour this stamp would explain here: the one most under it
        var colour = 0;
        for (var j = 0; j < count; j++) {
          own[j] = underStamp(ownSums[j], runs, x, y, width, height);
          if (own[j] > own[colour]) colour = j;
        }
        if (!blob.allowed[colour][stamp.shape]) continue;   // a colour that this shape never has
        var paper = underStamp(paperSums, runs, x, y, width, height);
        var hiddenSum = underStamp(hiddenSums, runs, x, y, width, height);
        var all = underStamp(leftSums, runs, x, y, width, height);
        var gain = own[colour];
        var other = Math.max(all - gain, 0);
        var visible = Math.max(area - hiddenSum - other, 1);
        var score = gain - 2 * paper - 0.1 * hiddenSum;
        if (score > scores[q]) scores[q] = score;

        // Most of what shows must be its colour, at least a sixth of it must show, little paper
        // under it, not more than three quarters hidden, and a solid body
        var acceptable = gain >= 0.6 * visible && gain >= 0.15 * area && paper <= 0.25 * visible &&
                         hiddenSum <= 0.75 * area &&
                         underStamp(looseSums[colour], runs, x, y, width, height) >= 0.02 * area;
        if (acceptable && underStamp(claimedSums[colour], runs, x, y, width, height) > 0.25 * area) {
          acceptable = gain >= 0.8 * visible && underStamp(strictSums[colour], runs, x, y, width, height) >= 0.03 * area;
        }
        if (acceptable && (!best || score > best.score)) {
          best = { shape: stamp.shape, size: stamp.size, angle: stamp.angle, area: area, x: x, y: y,
                   gain: gain, hidden: hiddenSum, score: score, cluster: colour };
        }
      }
    }
    if (!best) break;   // nothing left that passes as a sticker

    // Its pixels are explained: of its own colour (and glare), not those of another colour
    // (that may be a sticker on top of it, still to be found)
    var placed = cv.Mat.zeros(height, width, cv.CV_8U);
    fillCorners(placed, shapeCorners(best.shape, best.size, best.angle, best.x, best.y));
    var square = cv.Mat.ones(3, 3, cv.CV_8U);
    cv.dilate(placed, placed, square);
    var inside = fromMat(placed);
    placed.delete();
    square.delete();
    for (var e = 0; e < n; e++) {
      var ownColour = blob.labels[e] === best.cluster || blob.labels[e] < 0;
      if (inside[e] && blob.union[e] && ownColour && !explained[e]) {
        explained[e] = 1;
        claimedBy[e] = best.cluster;
      }
    }

    // Its lead over the best other shape at (nearly) the same place
    var reach = Math.max(1, Math.round(0.2 * best.size));
    var rival = -Infinity;
    Object.keys(shapeScores).forEach(function (shape) {
      if (shape === best.shape) return;
      for (var ry = Math.max(0, best.y - reach); ry <= Math.min(height - 1, best.y + reach); ry++) {
        for (var rx = Math.max(0, best.x - reach); rx <= Math.min(width - 1, best.x + reach); rx++) {
          var value = shapeScores[shape][ry * width + rx];
          if (value > -1e8 && value > rival) rival = value;
        }
      }
    });
    if (rival === -Infinity) rival = 0;
    best.margin = (best.score - rival) / best.area;
    found.push(best);
  }
  return found;
}

// Sums along each row of a mask: sums[y * (width + 1) + x] is the sum of the first x pixels of
// row y. What is under a run of a stamp is then the difference of two sums.
function rowSums(mask, width, height) {
  var sums = new Int32Array((width + 1) * height);
  for (var y = 0; y < height; y++) {
    for (var x = 0; x < width; x++) sums[y * (width + 1) + x + 1] = sums[y * (width + 1) + x] + mask[y * width + x];
  }
  return sums;
}

// What is under a stamp (its runs, see makeStamps) laid with its middle at (x, y), from the row
// sums of a mask. What is off the picture counts 0.
function underStamp(sums, runs, x, y, width, height) {
  var total = 0;
  for (var i = 0; i < runs.length; i++) {
    var row = y + runs[i][0];
    if (row < 0 || row >= height) continue;
    var from = Math.max(0, x + runs[i][1]);
    var to = Math.min(width, x + runs[i][2]);
    if (to > from) total += sums[row * (width + 1) + to] - sums[row * (width + 1) + from];
  }
  return total;
}

// Another shape near a sticker found: the place and angle where it covers its colour best
// (the most of the colour, the least of anything else), its middle within a third of its size
// of (cx, cy). The middle may be far from the first one: a triangle whose top is hidden has its
// middle away from the wedge that shows. Returns { angle, x, y }.
function seedFit(shape, size, cx, cy, own, neutral, width, height) {
  var counts = new Float32Array(own.length);
  var total = 0;
  for (var i = 0; i < own.length; i++) {
    counts[i] = neutral[i] ? 0 : 1;
    total += own[i];
  }
  var ownMat = toMat(Float32Array.from(own), width, height);
  var counted = toMat(counts, width, height);
  var best = { overlap: -1, angle: 0, x: cx, y: cy };
  var reach = 0.36 * size;
  for (var angle = 0; angle < turns[shape]; angle += 10) {
    var stamp = shapeStamp(shape, size, angle);
    var stampMat = toMat(Float32Array.from(stamp.mask), stamp.side, stamp.side);
    var both = sumUnder(ownMat, stampMat);
    var under = sumUnder(counted, stampMat);
    stampMat.delete();
    for (var y = Math.max(0, Math.ceil(cy - reach)); y <= Math.min(height - 1, Math.floor(cy + reach)); y++) {
      for (var x = Math.max(0, Math.ceil(cx - reach)); x <= Math.min(width - 1, Math.floor(cx + reach)); x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > reach * reach) continue;
        var k = y * width + x;
        var overlap = both[k] / Math.max(under[k] + total - both[k], 1);
        if (overlap > best.overlap) {
          best = { overlap: overlap, angle: angle, x: x, y: y };
        }
      }
    }
    if (shape === 'circle') break;
  }
  ownMat.delete();
  counted.delete();
  return best;
}

// A sticker made exact: its size, angle and place changed a little at a time while it covers its
// colour better ('overlap': the pixels of its colour inside it, for all the pixels of its colour
// or inside it, not counting 'neutral' pixels). Returns { shape, size, angle, x, y, overlap }.
function bestFit(shape, size, angle, cx, cy, own, neutral, width, height) {
  // The pixels of its colour that count, in all
  var ownCounted = 0;
  for (var i = 0; i < own.length; i++) {
    if (own[i] && !neutral[i]) ownCounted++;
  }
  // The overlap of each size, angle and place tried: the second round tries some again
  var tried = {};
  function overlapOf(s, a, x, y) {
    var key = s + ' ' + a + ' ' + x + ' ' + y;
    if (!(key in tried)) tried[key] = measureOverlap(s, a, x, y);
    return tried[key];
  }
  function measureOverlap(s, a, x, y) {
    var part = paintShape(shape, s, a, x, y, width, height);
    var insideCounted = 0;
    var both = 0;
    var bothCounted = 0;
    for (var r = 0; r < part.height; r++) {
      for (var c = 0; c < part.width; c++) {
        if (!part.data[r * part.width + c]) continue;
        var k = (part.top + r) * width + part.left + c;
        if (own[k]) both++;
        if (!neutral[k]) {
          insideCounted++;
          if (own[k]) bothCounted++;
        }
      }
    }
    return both / Math.max(1, ownCounted + insideCounted - bothCounted);
  }
  var best = { overlap: overlapOf(size, angle, cx, cy), size: size, angle: angle, x: cx, y: cy };
  function tryIt(s, a, x, y) {
    var overlap = overlapOf(s, a, x, y);
    if (overlap > best.overlap) best = { overlap: overlap, size: s, angle: a, x: x, y: y };
  }
  for (var round = 0; round < 2; round++) {
    var start = best;
    [0.88, 0.92, 0.96, 1.04, 1.08, 1.12].forEach(function (factor) { tryIt(start.size * factor, start.angle, start.x, start.y); });
    if (shape !== 'circle') {
      start = best;
      [-6, -4, -2, 2, 4, 6].forEach(function (delta) { tryIt(start.size, start.angle + delta, start.x, start.y); });
    }
    start = best;
    [-3, -1.5, 0, 1.5, 3].forEach(function (dx) {
      [-3, -1.5, 0, 1.5, 3].forEach(function (dy) {
        if (dx !== 0 || dy !== 0) tryIt(start.size, start.angle, start.x + dx, start.y + dy);
      });
    });
  }
  best.shape = shape;
  return best;
}

// Takes away the stickers that show almost none of their colour (less than 12 hundredths): dark
// flecks inside a gold star were taken for a black circle under it. And of two stickers of the
// same colour that are almost at the same place (8 tenths of the smaller one), the weaker one.
function dropBuried(placed, union, labels) {
  function ownShare(entry) {
    var own = 0;
    var area = 0;
    for (var p = 0; p < entry.mask.length; p++) {
      if (!entry.mask[p]) continue;
      area++;
      if (!union[p] || labels[p] !== entry.item.cluster) continue;
      var otherSame = placed.some(function (other) {
        return other !== entry && other.item.cluster === entry.item.cluster && other.mask[p];
      });
      if (!otherSame) own++;
    }
    return own / Math.max(1, area);
  }
  var kept = placed.filter(function (entry) { return ownShare(entry) >= 0.12; });

  var changed = true;
  while (changed) {
    changed = false;
    for (var a = 0; a < kept.length && !changed; a++) {
      for (var b = 0; b < kept.length && !changed; b++) {
        if (a === b || kept[a].item.cluster !== kept[b].item.cluster) continue;
        var both = 0;
        var areaA = 0;
        var areaB = 0;
        for (var p = 0; p < kept[a].mask.length; p++) {
          areaA += kept[a].mask[p];
          areaB += kept[b].mask[p];
          if (kept[a].mask[p] && kept[b].mask[p]) both++;
        }
        if (both / Math.max(1, Math.min(areaA, areaB)) > 0.8) {
          kept.splice(kept[a].item.gain < kept[b].item.gain ? a : b, 1);
          changed = true;
        }
      }
    }
  }
  return kept;
}

// The colour of a sticker (Lab): the middle colour of its own pixels, without its edge (2 pixels),
// glare, nor pixels far from the others (pen marks on it)
function robustColour(lab, own, width, height) {
  var inner = morph(own, width, height, 'shrink', 'square', 5);
  var count = 0;
  for (var i = 0; i < inner.length; i++) count += inner[i];
  if (count < 30) inner = own;
  var pixels = [];
  for (var p = 0; p < inner.length; p++) {
    if (inner[p]) pixels.push([lab[3 * p], lab[3 * p + 1], lab[3 * p + 2]]);
  }
  if (pixels.length === 0) return [0, 128, 128];
  if (pixels.length > 60) {
    pixels = pixels.filter(function (c) { return !(c[0] > 232 && Math.hypot(c[1] - 128, c[2] - 128) < 12); });
  }
  var middle = medianColour(pixels);
  var distances = pixels.map(function (c) {
    return Math.hypot(0.5 * (c[0] - middle[0]), c[1] - middle[1], c[2] - middle[2]);
  });
  var cutoff = Math.max(6, 2.5 * median(distances));
  var core = pixels.filter(function (c, k) { return distances[k] <= cutoff; });
  return core.length ? medianColour(core) : middle;
}

// ---------------------------------------------------------------------------
// 5. Colours
// ---------------------------------------------------------------------------

// The distance between two colours (Lab). Lightness counts half: shade and light change it most.
function colourDistance(a, b) {
  return Math.hypot(0.5 * (a[0] - b[0]), a[1] - b[1], a[2] - b[2]);
}

// The distance from a colour to the nearest example of each colour of a list
function distancesTo(lab, colours) {
  return colours.map(function (colour) {
    var nearest = Infinity;
    colour.examples.forEach(function (example) { nearest = Math.min(nearest, colourDistance(lab, example)); });
    return nearest;
  });
}

// The colour (hex) of a name in a list of colours
function colourOfName(colours, name) {
  for (var i = 0; i < colours.length; i++) {
    if (colours[i].name === name) return colours[i].colour;
  }
  return unknownColour;
}

// The shapes a colour may be, judged on its a and b only (light changes lightness most, and the
// foil of a star even more): a star only where it could be gold (gold is near, and nearly as
// near as the nearest colour), a triangle only where it could be a colour of triangles. A colour
// far from all (25) could be anything.
function allowedShapes(lab) {
  var distances = {};
  var nearest = Infinity;
  stock.colours.forEach(function (colour) {
    var d = Infinity;
    colour.examples.forEach(function (example) {
      d = Math.min(d, Math.hypot(lab[1] - example[1], lab[2] - example[2]));
    });
    distances[colour.name] = d;
    nearest = Math.min(nearest, d);
  });
  var allowed = { circle: true, triangle: true, star: true };
  if (distances.Gold > 25 || distances.Gold - nearest > 5) allowed.star = false;
  if (nearest <= 25) {
    var couldBe = stock.triangleColours.some(function (name) { return distances[name] <= nearest + 5; });
    if (!couldBe) allowed.triangle = false;
  }
  return allowed;
}

// The stickers found that are no stickers:
//  - pen ink next to a sticker, found as a sticker mostly hidden or little filled, whose colour
//    is clearly a pen's (nearer a pen than any sticker colour, by 5);
//  - a star whose colour can't be gold;
//  - a second star on a star (two shades of its foil): the better one stays.
// Their pixels become free for the lines again.
function keepStickers(found, cover) {
  var notGold = stock.colours.filter(function (colour) { return colour.name !== 'Gold'; });
  var dropped = found.map(function (sticker) {
    var weak = sticker.hidden > 0.35 || sticker.fill < 0.5;
    var chroma = Math.hypot(sticker.lab[1] - 128, sticker.lab[2] - 128);
    if (weak && sticker.shape !== 'star' && chroma >= 12) {
      var toSticker = Math.min.apply(null, distancesTo(sticker.lab, notGold));
      var toPen = Math.min.apply(null, distancesTo(sticker.lab, stock.pens));
      return toPen + 5 < toSticker;
    }
    return sticker.shape === 'star' && !allowedShapes(sticker.lab).star;
  });
  var stars = found.filter(function (sticker, k) { return sticker.shape === 'star' && !dropped[k]; });
  stars.sort(function (a, b) { return b.score - a.score; });
  var keptStars = [];
  stars.forEach(function (star) {
    var second = keptStars.some(function (other) {
      return Math.hypot(star.x - other.x, star.y - other.y) < 0.4 * Math.max(star.size, other.size);
    });
    if (second) {
      dropped[found.indexOf(star)] = true;
    } else {
      keptStars.push(star);
    }
  });
  for (var i = 0; i < cover.length; i++) {
    if (cover[i] && dropped[cover[i] - 1]) cover[i] = 0;
  }
  return found.filter(function (sticker, k) { return !dropped[k]; });
}

// Names the colours of the stickers of a photo (a star is gold; the others are never gold), all
// at once:
//  1. each gets the nearest colour of the stock;
//  2. what the light of this photo changed in all colours (the 'shift') is measured on the
//     stickers that are sure (near one colour, far from the others), and taken away;
//  3. the stickers that are sure become examples too: the others are compared with this photo's
//     own pinks and reds (each sticker never with itself).
// A sticker far from all colours (38) gets no name.
function nameStickers(stickers) {
  var colours = stock.colours.filter(function (colour) { return colour.name !== 'Gold'; });
  var measured = stickers.filter(function (sticker) { return sticker.shape !== 'star'; });
  var labs = measured.map(function (sticker) { return sticker.lab.slice(); });
  var extra = colours.map(function () { return []; });   // this photo's examples: { lab, from }

  function table() {
    return labs.map(function (lab, i) {
      return colours.map(function (colour, j) {
        var nearest = Infinity;
        colour.examples.forEach(function (example) { nearest = Math.min(nearest, colourDistance(lab, example)); });
        extra[j].forEach(function (example) {
          if (example.from !== i) nearest = Math.min(nearest, colourDistance(lab, example.lab));
        });
        return nearest;
      });
    });
  }
  function sure(row, near, apart) {
    var sorted = row.slice().sort(function (a, b) { return a - b; });
    return sorted[0] < near && sorted[1] - sorted[0] > apart;
  }
  function nearestOf(row) {
    return row.indexOf(Math.min.apply(null, row));
  }

  var distances = table();
  if (labs.length >= 3) {
    var shifts = [];
    distances.forEach(function (row, i) {
      if (!sure(row, 22, 14)) return;
      var examples = colours[nearestOf(row)].examples;
      var nearest = examples[0];
      examples.forEach(function (example) {
        if (colourDistance(labs[i], example) < colourDistance(labs[i], nearest)) nearest = example;
      });
      shifts.push([labs[i][0] - nearest[0], labs[i][1] - nearest[1], labs[i][2] - nearest[2]]);
    });
    if (shifts.length >= 3) {
      var shift = medianColour(shifts).map(function (v) { return Math.min(15, Math.max(-15, v)); });
      labs = labs.map(function (lab) { return [lab[0] - shift[0], lab[1] - shift[1], lab[2] - shift[2]]; });
      distances = table();
    }
    var added = 0;
    distances.forEach(function (row, i) {
      if (!sure(row, 20, 16)) return;
      extra[nearestOf(row)].push({ lab: labs[i], from: i });
      added++;
    });
    if (added) distances = table();
  }

  measured.forEach(function (sticker, i) {
    var j = nearestOf(distances[i]);
    sticker.name = distances[i][j] > 38 ? null : colours[j].name;
  });
  stickers.forEach(function (sticker) {
    if (sticker.shape === 'star') sticker.name = 'Gold';
  });
}

// Which pen drew a line, from the colour of its core: the nearest pen, when it is near (20). A
// thin or lightly pressed line is mostly paper even at its core, so its colour is near no pen (a
// thin red line looks pale pink). But ink moves the colour of the paper under it towards the
// colour of the pen, so the direction of that move says the pen, even when the move is short.
// A pen with no colour (the navy pen looks grey) must darken the paper by half its strength at
// least: faint grey is also what a printed street a little off looks like.
// Returns { name, distance, faint }: distance to the nearest pen; faint when found by the move.
function whichPen(lab, background) {
  var distances = distancesTo(lab, stock.pens);
  var best = distances.indexOf(Math.min.apply(null, distances));
  var result = { name: distances[best] > 38 ? null : stock.pens[best].name, distance: distances[best], faint: false };
  if (result.name !== null && result.distance <= 20) return result;

  var weights = [0.5, 1, 1];
  var paper = [245, 128, 128];
  var move = [0, 1, 2].map(function (c) { return (lab[c] - background[c]) * weights[c]; });
  var moveLength = Math.hypot(move[0], move[1], move[2]);
  if (moveLength < 8) return result;
  var bestCosine = -Infinity;
  stock.pens.forEach(function (pen) {
    pen.examples.forEach(function (example) {
      var full = [0, 1, 2].map(function (c) { return (example[c] - paper[c]) * weights[c]; });
      var fullLength = Math.hypot(full[0], full[1], full[2]);
      if (fullLength < 1e-6) return;
      var dot = move[0] * full[0] + move[1] * full[1] + move[2] * full[2];
      var cosine = dot / (moveLength * fullLength);
      var strength = dot / (fullLength * fullLength);
      var chroma = Math.hypot(example[1] - 128, example[2] - 128);
      var minimum = chroma < 10 ? 0.5 : 0.2;
      if (cosine >= 0.93 && strength >= minimum && strength <= 1.4 && cosine > bestCosine) {
        bestCosine = cosine;
        result = { name: pen.name, distance: distances[best], faint: true };
      }
    });
  });
  return result;
}

// ---------------------------------------------------------------------------
// 6. Routes
// ---------------------------------------------------------------------------

// Finds the lines drawn with a pen. Returns the routes: { points, name, colour }.
// Lines shorter than 25 mm (ticks, crosses, arrows) are no routes, unless they start on a route
// of their pen (a branch of it).
function findRoutes(score, valid, cover, lab, cleanBytes, cleanLab, width, height, pixelsPerMm) {
  var ink = inkOfLines(score, valid, cover, width, height, pixelsPerMm);
  var thin = Uint8Array.from(ink);
  makeThin(thin, width, height);
  var chains = chainsOf(thin, width, height);
  var thickness = distanceToPaper(ink, width, height, 3);
  var printed = printedDetail(cleanBytes, width, height, pixelsPerMm);

  // For each piece: its width, its length, the colour of its core and of the paper under it,
  // and how much of it lies on printed detail
  chains.forEach(function (chain) {
    var widths = [];
    var papers = [];
    var onPrint = 0;
    chain.points.forEach(function (point) {
      var k = point[1] * width + point[0];
      widths.push(thickness[k]);
      papers.push([cleanLab[3 * k], cleanLab[3 * k + 1], cleanLab[3 * k + 2]]);
      onPrint += printed[k];
    });
    chain.width = Math.max(1, median(widths) * 2);
    chain.inked = lengthOf(chain.points);
    chain.lab = coreColour(chain.points, lab, score, Math.max(1, Math.round(chain.width / 2)), width, height);
    chain.paper = medianColour(papers);
    chain.onPrint = onPrint / chain.points.length;
    // Only a piece long enough (4 mm), and mostly on bare paper, says the pen: red ink crossing a
    // dark blue metro sign looks blue
    var trusted = chain.inked >= 4 * pixelsPerMm && chain.onPrint < 0.5;
    chain.pen = trusted ? whichPen(chain.lab, chain.paper).name : null;
    chain.trust = chain.inked * (trusted ? 1 : 0.02);
    chain.gaps = 0;
    chain.alive = true;
  });
  // Short pieces lying on printed detail are the edges of icons and names a little off
  chains = chains.filter(function (chain) { return !(chain.inked < 6 * pixelsPerMm && chain.onPrint >= 0.7); });

  // Dark print hides a line as a sticker does: a line crossing a metro sign vanishes on it
  var hiders = new Uint8Array(width * height);
  for (var i = 0; i < hiders.length; i++) hiders[i] = (cover[i] > 0 || printed[i]) ? 1 : 0;
  var graph = makeGraph(chains);
  joinPieces(graph, pixelsPerMm, hiders, width, stock.sizes.circle * pixelsPerMm);

  var lines = [];
  graph.chains.forEach(function (chain) {
    if (!chain.alive || chain.inked < 2 * pixelsPerMm) return;
    var pen = whichPen(chain.lab, chain.paper);
    var onPrint = 0;
    chain.points.forEach(function (point) { onPrint += printed[Math.trunc(point[1]) * width + Math.trunc(point[0])]; });
    onPrint = onPrint / chain.points.length;
    var line = {
      points: simplify(chain.points, 0.35 * pixelsPerMm),
      pen: pen,
      lab: chain.lab,
      route: chain.inked >= 25 * pixelsPerMm,
      onPrint: false
    };
    // A drawing crosses the print; a printed thing a little off lies on it
    if (onPrint > 0.6 && chain.inked < 75 * pixelsPerMm) {
      line.route = false;
      line.onPrint = true;
    }
    line.length = lengthOf(line.points);
    lines.push(line);
  });
  addBranches(lines, pixelsPerMm);

  // A pale grey line of no pen is the ghost of a printed street (L 170 to 190; the navy pen
  // measures about 97)
  var routes = lines.filter(function (line) {
    return line.route && !(line.pen.name === null && line.lab[0] > 165);
  });
  return routes.map(function (line) {
    return { points: line.points, name: line.pen.name, colour: colourOfName(stock.pens, line.pen.name) };
  });
}

// The pixels of the lines (a mask): clear ink (16) and faint ink (8) joined to it, and thin
// lines: a ballpoint line of 0.5 mm is barely darker than the paper pixel by pixel, but it is
// long and thin, and a 'ridge' filter sees exactly that. Not the stickers (with 0.3 mm around).
function inkOfLines(score, valid, cover, width, height, pixelsPerMm) {
  var weak = new Uint8Array(width * height);
  var strong = new Uint8Array(width * height);
  var scoreF = new Float32Array(width * height);
  for (var i = 0; i < weak.length; i++) {
    weak[i] = score[i] >= 8 ? 1 : 0;
    strong[i] = score[i] >= 16 ? 1 : 0;
    scoreF[i] = score[i];
  }
  var ink = joinedToStrong(weak, strong, width, height);

  // The ridges, at 3 widths (0.12, 0.2 and 0.32 mm), compared with the ridges of blank paper:
  // what only 5 in 1000 pixels of paper reach
  var ridge = ridgeStrength(scoreF, width, height, [0.12, 0.2, 0.32].map(function (s) { return s * pixelsPerMm; }));
  var paper = [];
  for (var p = 0; p < ridge.length; p++) {
    if (score[p] < 4 && valid[p]) paper.push(ridge[p]);
  }
  var noise = paper.length ? quantile(Float32Array.from(paper), 0.995) : 1;
  var ridgeWeak = new Uint8Array(width * height);
  var ridgeStrong = new Uint8Array(width * height);
  for (var r = 0; r < ridge.length; r++) {
    ridgeWeak[r] = ridge[r] >= 2 * noise ? 1 : 0;
    ridgeStrong[r] = ridge[r] >= 4 * noise ? 1 : 0;
  }
  var ridges = joinedToStrong(ridgeWeak, ridgeStrong, width, height);

  var grow = Math.max(1, Math.round(0.3 * pixelsPerMm));
  var covered = new Uint8Array(width * height);
  for (var c = 0; c < covered.length; c++) covered[c] = cover[c] > 0 ? 1 : 0;
  var stickers = morph(covered, width, height, 'grow', 'square', 2 * grow + 1);
  var mask = new Uint8Array(width * height);
  for (var m = 0; m < mask.length; m++) {
    mask[m] = ((ink[m] || (ridges[m] && score[m] >= 5)) && valid[m] && !stickers[m]) ? 1 : 0;
  }
  // Tiny holes along a line are closed, without joining lines side by side; tiny spots go
  mask = morph(mask, width, height, 'close', 'square', 3);
  var parts = partsOf(mask, width, height, 8, true);
  var smallest = Math.max(12, Math.trunc(1.2 * pixelsPerMm * pixelsPerMm));
  for (var k = 0; k < mask.length; k++) {
    if (mask[k] && parts.boxes[parts.labels[k]].area < smallest) mask[k] = 0;
  }
  return mask;
}

// How much each pixel is on a bright thin line (a 'ridge' of the score), at the widths 'sigmas':
// the score is blurred, and how it bends across the line is measured (the largest bend down,
// from the 'Hessian'). The strongest of the widths counts.
function ridgeStrength(scoreF, width, height, sigmas) {
  var best = new Float32Array(width * height);
  var picture = toMat(scoreF, width, height);
  sigmas.forEach(function (sigma) {
    var smooth = new cv.Mat();
    cv.GaussianBlur(picture, smooth, new cv.Size(0, 0), sigma);
    var dxx = new cv.Mat();
    var dyy = new cv.Mat();
    var dxy = new cv.Mat();
    cv.Sobel(smooth, dxx, cv.CV_32F, 2, 0, 3);
    cv.Sobel(smooth, dyy, cv.CV_32F, 0, 2, 3);
    cv.Sobel(smooth, dxy, cv.CV_32F, 1, 1, 3);
    var xx = dxx.data32F;
    var yy = dyy.data32F;
    var xy = dxy.data32F;
    for (var i = 0; i < best.length; i++) {
      var root = Math.sqrt((xx[i] - yy[i]) * (xx[i] - yy[i]) + 4 * xy[i] * xy[i]);
      var lowest = 0.5 * (xx[i] + yy[i] - root);
      best[i] = Math.max(best[i], sigma * sigma * Math.max(0, -lowest));
    }
    smooth.delete();
    dxx.delete();
    dyy.delete();
    dxy.delete();
  });
  picture.delete();
  return best;
}

// Where the printed map has dark detail (names, icons, outlines): 45 darker than most of the map,
// with 0.6 mm around
function printedDetail(cleanBytes, width, height, pixelsPerMm) {
  var rgb = toMat(cleanBytes, width, height, 3);
  var grey = greyOf(rgb);
  rgb.delete();
  var paper = quantile(grey, 0.6);
  var printed = new Uint8Array(width * height);
  for (var i = 0; i < printed.length; i++) printed[i] = grey[i] < paper - 45 ? 1 : 0;
  var grow = Math.max(1, Math.round(0.6 * pixelsPerMm));
  return morph(printed, width, height, 'grow', 'square', 2 * grow + 1);
}

// The colour (Lab) of the core of a piece of line: at points along it (60 at most), the colour of
// the pixel with the most ink near it; the middle of those. A thin line's edges are mostly paper.
function coreColour(points, lab, score, radius, width, height) {
  var samples = [];
  var every = Math.max(1, Math.floor(points.length / 60));
  for (var i = 0; i < points.length; i += every) {
    var x = Math.round(points[i][0]);
    var y = Math.round(points[i][1]);
    var bestK = -1;
    var most = -1;
    for (var yy = Math.max(0, y - radius); yy < Math.min(height, y + radius + 1); yy++) {
      for (var xx = Math.max(0, x - radius); xx < Math.min(width, x + radius + 1); xx++) {
        if (score[yy * width + xx] > most) {
          most = score[yy * width + xx];
          bestK = yy * width + xx;
        }
      }
    }
    if (bestK >= 0) samples.push([lab[3 * bestK], lab[3 * bestK + 1], lab[3 * bestK + 2]]);
  }
  return samples.length ? medianColour(samples) : [0, 128, 128];
}

// Makes the ink one pixel thin, keeping its shape: the pixels of its edges are taken away, a few
// at a time, as long as that does not cut a line in two nor make it shorter (the thinning of Guo
// and Hall, 1989, as OpenCV does it). The pixels at the edge of the picture stay.
function makeThin(thin, width, height) {
  var ink = [];
  for (var y = 1; y < height - 1; y++) {
    for (var x = 1; x < width - 1; x++) {
      if (thin[y * width + x]) ink.push(y * width + x);
    }
  }
  var changed = true;
  while (changed) {
    changed = false;
    for (var pass = 0; pass < 2; pass++) {
      var gone = [];
      for (var q = 0; q < ink.length; q++) {
        var i = ink[q];
        if (!thin[i]) continue;
        // The 8 neighbours: above (p2), then clockwise
        var p2 = thin[i - width];
        var p3 = thin[i - width + 1];
        var p4 = thin[i + 1];
        var p5 = thin[i + width + 1];
        var p6 = thin[i + width];
        var p7 = thin[i + width - 1];
        var p8 = thin[i - 1];
        var p9 = thin[i - width - 1];
        // How many times, going around, paper is followed by ink (1: this pixel joins nothing)
        var joins = ((1 - p2) & (p3 | p4)) + ((1 - p4) & (p5 | p6)) + ((1 - p6) & (p7 | p8)) + ((1 - p8) & (p9 | p2));
        var n1 = (p9 | p2) + (p3 | p4) + (p5 | p6) + (p7 | p8);
        var n2 = (p2 | p3) + (p4 | p5) + (p6 | p7) + (p8 | p9);
        var neighbours = Math.min(n1, n2);
        var side = (pass === 0) ? ((p6 | p7 | (1 - p9)) & p8) : ((p2 | p3 | (1 - p5)) & p4);
        if (joins === 1 && neighbours >= 2 && neighbours <= 3 && side === 0) gone.push(i);
      }
      for (var g = 0; g < gone.length; g++) thin[gone[g]] = 0;
      if (gone.length > 0) changed = true;
    }
  }
}

// The thin ink as pieces of line between 'nodes': the ends of lines, and the places where lines
// meet (a pixel with other than 2 neighbours; touching ones are one node). Each piece is
// { points, a, b }: its pixels [x, y] from node a to node b. A closed ring touching no node (a
// circle drawn around a place) is a piece from a new node to itself.
function chainsOf(thin, width, height) {
  var around = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];   // [dy, dx]
  function neighboursOf(y, x) {
    var list = [];
    for (var k = 0; k < 8; k++) {
      var yy = y + around[k][0];
      var xx = x + around[k][1];
      if (yy >= 0 && yy < height && xx >= 0 && xx < width && thin[yy * width + xx]) list.push([yy, xx]);
    }
    return list;
  }
  var isNode = new Uint8Array(width * height);
  for (var y = 0; y < height; y++) {
    for (var x = 0; x < width; x++) {
      if (thin[y * width + x] && neighboursOf(y, x).length !== 2) isNode[y * width + x] = 1;
    }
  }
  var nodes = partsOf(isNode, width, height, 8);
  var nextNode = 0;
  for (var l = 0; l < nodes.labels.length; l++) nextNode = Math.max(nextNode, nodes.labels[l]);
  nextNode = nextNode + 1;
  var visited = new Uint8Array(width * height);
  var chains = [];

  for (var p = 0; p < isNode.length; p++) {
    if (!isNode[p]) continue;
    var py = Math.floor(p / width);
    var px = p % width;
    var a = nodes.labels[p];
    neighboursOf(py, px).forEach(function (first) {
      var f = first[0] * width + first[1];
      if (isNode[f] || visited[f]) return;
      var path = [[px, py], [first[1], first[0]]];
      visited[f] = 1;
      var previous = [py, px];
      var current = first;
      var end = null;
      while (true) {
        var options = neighboursOf(current[0], current[1]).filter(function (q) {
          return q[0] !== previous[0] || q[1] !== previous[1];
        });
        var reached = options.filter(function (q) {
          var k = q[0] * width + q[1];
          return isNode[k] && (nodes.labels[k] !== a || path.length > 3);
        });
        if (reached.length) {
          path.push([reached[0][1], reached[0][0]]);
          end = nodes.labels[reached[0][0] * width + reached[0][1]];
          break;
        }
        var free = options.filter(function (q) {
          var k = q[0] * width + q[1];
          return !isNode[k] && !visited[k];
        });
        if (!free.length) break;
        visited[free[0][0] * width + free[0][1]] = 1;
        path.push([free[0][1], free[0][0]]);
        previous = current;
        current = free[0];
      }
      if (end === null) end = nextNode++;
      chains.push({ points: path, a: a, b: end });
    });
  }

  // Closed rings
  var rest = [];
  for (var r = 0; r < thin.length; r++) {
    if (thin[r] && !isNode[r] && !visited[r]) rest.push(r);
  }
  rest.forEach(function (start) {
    if (visited[start]) return;
    var path = [[start % width, Math.floor(start / width)]];
    visited[start] = 1;
    var current = [Math.floor(start / width), start % width];
    var previous = null;
    while (true) {
      var free = neighboursOf(current[0], current[1]).filter(function (q) {
        var notBack = !previous || q[0] !== previous[0] || q[1] !== previous[1];
        return notBack && !visited[q[0] * width + q[1]];
      });
      if (!free.length) break;
      previous = current;
      current = free[0];
      visited[current[0] * width + current[1]] = 1;
      path.push([current[1], current[0]]);
    }
    if (path.length > 3) {
      var node = nextNode++;
      path.push(path[0]);
      chains.push({ points: path, a: node, b: node });
    }
  });
  return chains;
}

// The pieces with, for each node, the ends of pieces there ([piece, 0] for its start, [piece, 1]
// for its end)
function makeGraph(chains) {
  var graph = { chains: chains, ends: new Map() };
  chains.forEach(function (chain, index) { attach(graph, index); });
  return graph;
}

function endsAt(graph, node) {
  if (!graph.ends.has(node)) graph.ends.set(node, []);
  return graph.ends.get(node);
}

function attach(graph, index) {
  endsAt(graph, graph.chains[index].a).push([index, 0]);
  endsAt(graph, graph.chains[index].b).push([index, 1]);
}

function detach(graph, index) {
  var chain = graph.chains[index];
  [[chain.a, 0], [chain.b, 1]].forEach(function (pair) {
    var list = endsAt(graph, pair[0]);
    graph.ends.set(pair[0], list.filter(function (end) { return end[0] !== index || end[1] !== pair[1]; }));
  });
}

function kill(graph, index) {
  detach(graph, index);
  graph.chains[index].alive = false;
}

// Two pens can be the same: a piece of no pen goes with any
function samePen(p, q) {
  return p === null || q === null || p === q;
}

// Joins piece i at its end 'endI' (0: start, 1: end) to piece j at its end 'endJ'. With 'gap', a
// gap is jumped between them. The new piece takes the colour of both, as much as each is trusted.
function join(graph, i, endI, j, endJ, gap) {
  var ci = graph.chains[i];
  var cj = graph.chains[j];
  var first = endI === 1 ? ci.points : ci.points.slice().reverse();    // goes into the joint
  var second = endJ === 0 ? cj.points : cj.points.slice().reverse();   // goes out of it
  var trust = Math.max(1e-6, ci.trust + cj.trust);
  function mix(p, q) {
    return [0, 1, 2].map(function (c) { return (p[c] * ci.trust + q[c] * cj.trust) / trust; });
  }
  var joined = {
    points: first.concat(gap ? second : second.slice(1)),
    a: endI === 1 ? ci.a : ci.b,
    b: endJ === 0 ? cj.b : cj.a,
    lab: mix(ci.lab, cj.lab),
    paper: mix(ci.paper, cj.paper),
    trust: ci.trust + cj.trust,
    width: (ci.width * ci.inked + cj.width * cj.inked) / Math.max(1e-6, ci.inked + cj.inked),
    pen: ci.pen !== null ? ci.pen : cj.pen,
    inked: ci.inked + cj.inked,
    gaps: ci.gaps + cj.gaps + (gap ? 1 : 0),
    alive: true
  };
  kill(graph, i);
  kill(graph, j);
  graph.chains.push(joined);
  attach(graph, graph.chains.length - 1);
}

// The direction (length 1) going out of a piece at one end: the straight line that fits its
// points from a fifth of 'reach' to 'reach' before the end (the last pixels of a line often hook
// sideways)
function outward(points, atStart, reach) {
  var sequence = atStart ? points : points.slice().reverse();
  var distances = [0];
  for (var i = 1; i < sequence.length; i++) {
    distances.push(distances[i - 1] + Math.hypot(sequence[i][0] - sequence[i - 1][0], sequence[i][1] - sequence[i - 1][1]));
  }
  var window = sequence.filter(function (point, k) { return distances[k] >= 0.2 * reach && distances[k] <= reach; });
  var vector;
  if (window.length < 3) {
    var index = 0;
    while (index < distances.length && distances[index] < reach) index++;
    index = Math.min(Math.max(index, 1), sequence.length - 1);
    vector = [sequence[0][0] - sequence[index][0], sequence[0][1] - sequence[index][1]];
  } else {
    // The direction in which the points spread most (from their 'covariance')
    var mx = 0;
    var my = 0;
    window.forEach(function (point) { mx += point[0]; my += point[1]; });
    mx /= window.length;
    my /= window.length;
    var sxx = 0;
    var syy = 0;
    var sxy = 0;
    window.forEach(function (point) {
      sxx += (point[0] - mx) * (point[0] - mx);
      syy += (point[1] - my) * (point[1] - my);
      sxy += (point[0] - mx) * (point[1] - my);
    });
    var largest = (sxx + syy) / 2 + Math.sqrt((sxx - syy) * (sxx - syy) / 4 + sxy * sxy);
    var axis;
    if (sxy === 0) {
      axis = sxx >= syy ? [1, 0] : [0, 1];
    } else {
      axis = [largest - syy, sxy];
    }
    var along = (window[0][0] - window[window.length - 1][0]) * axis[0] + (window[0][1] - window[window.length - 1][1]) * axis[1];
    vector = along >= 0 ? axis : [-axis[0], -axis[1]];
  }
  var length = Math.hypot(vector[0], vector[1]);
  return length > 0 ? [vector[0] / length, vector[1] / length] : [0, 0];
}

// Joins the pieces into lines:
//  1. whiskers are cut: short spurs that a thick felt pen grows at a corner;
//  2. where exactly two pieces meet, they are one line (at any angle: a corner);
//  3. where more meet, the pieces of the same pen that go on the straightest are joined;
//  4. gaps are jumped: under a sticker, over dark print, where the pen skipped.
function joinPieces(graph, pixelsPerMm, hiders, width, stickerSize) {
  var reach = 2.5 * pixelsPerMm;
  var changed = true;
  while (changed) {
    changed = false;
    graph.chains.forEach(function (chain, index) {
      if (!chain.alive || chain.a === chain.b) return;
      var da = endsAt(graph, chain.a).length;
      var db = endsAt(graph, chain.b).length;
      var spur = Math.max(2 * chain.width, 1.2 * pixelsPerMm);
      if (((da === 1 && db >= 3) || (db === 1 && da >= 3)) && chain.inked < spur) {
        kill(graph, index);
        changed = true;
      } else if (da === 1 && db === 1 && chain.inked < 1.5 * pixelsPerMm) {
        kill(graph, index);
        changed = true;
      }
    });
  }

  changed = true;
  while (changed) {
    changed = false;
    Array.from(graph.ends.keys()).forEach(function (node) {
      var attached = endsAt(graph, node);
      if (attached.length !== 2) return;
      var i = attached[0][0];
      var j = attached[1][0];
      if (i === j || !samePen(graph.chains[i].pen, graph.chains[j].pen)) return;
      join(graph, i, attached[0][1], j, attached[1][1], false);
      changed = true;
    });
  }

  // Going straight on: the directions out of the two pieces, at the node, are opposite
  Array.from(graph.ends.keys()).forEach(function (node) {
    while (endsAt(graph, node).length >= 3) {
      var attached = endsAt(graph, node);
      var best = null;
      for (var x = 0; x < attached.length; x++) {
        for (var y = x + 1; y < attached.length; y++) {
          var i = attached[x][0];
          var j = attached[y][0];
          if (i === j || !samePen(graph.chains[i].pen, graph.chains[j].pen)) continue;
          var di = outward(graph.chains[i].points, attached[x][1] === 0, reach);
          var dj = outward(graph.chains[j].points, attached[y][1] === 0, reach);
          var straight = -(di[0] * dj[0] + di[1] * dj[1]);
          if (straight > Math.cos(60 * Math.PI / 180) && (!best || straight > best.straight)) {
            best = { straight: straight, i: i, endI: attached[x][1], j: j, endJ: attached[y][1] };
          }
        }
      }
      if (!best) break;
      join(graph, best.i, best.endI, best.j, best.endJ, false);
    }
  });

  while (jumpGaps(graph, reach, pixelsPerMm, hiders, width, stickerSize)) {
    // again, until no gap is jumped
  }
}

// Jumps the best gaps between the free ends of long enough pieces (2.5 mm); returns true if a gap
// was jumped. An end is free when nothing long enough goes on from it: a line crossing a printed
// metro sign often ends in a tuft of the sign's ghost, which must not hold it.
function jumpGaps(graph, reach, pixelsPerMm, hiders, width, stickerSize) {
  var substantial = 2.5 * pixelsPerMm;
  function freeDegree(node) {
    return endsAt(graph, node).filter(function (end) { return graph.chains[end[0]].inked >= substantial; }).length;
  }
  var free = [];
  graph.chains.forEach(function (chain, index) {
    if (!chain.alive || chain.a === chain.b || chain.inked < substantial) return;
    if (freeDegree(chain.a) === 1) free.push([index, 0]);
    if (freeDegree(chain.b) === 1) free.push([index, 1]);
  });

  // The last mm of a line before a sticker often curl along its edge: where an end points is
  // judged over a longer stretch than at a node
  reach = 1.6 * reach;
  var candidates = [];
  for (var x = 0; x < free.length; x++) {
    var i = free[x][0];
    var endI = free[x][1];
    var ci = graph.chains[i];
    var pi = endI === 0 ? ci.points[0] : ci.points[ci.points.length - 1];
    var di = outward(ci.points, endI === 0, reach);
    for (var y = x + 1; y < free.length; y++) {
      var j = free[y][0];
      var endJ = free[y][1];
      if (i === j) continue;
      var cj = graph.chains[j];
      if (!samePen(ci.pen, cj.pen)) continue;
      var pj = endJ === 0 ? cj.points[0] : cj.points[cj.points.length - 1];
      var gap = [pj[0] - pi[0], pj[1] - pi[1]];
      var distance = Math.hypot(gap[0], gap[1]);
      // A line may vanish under a row of stickers, but not for ever
      if (distance < 1 || distance > 5 * stickerSize) continue;
      var dj = outward(cj.points, endJ === 0, reach);
      // Two ends side by side, pointing at each other along one line: the thin line wandered
      // where the line crossed something dark
      if (distance <= 4 * pixelsPerMm && -(di[0] * dj[0] + di[1] * dj[1]) > Math.cos(30 * Math.PI / 180)) {
        candidates.push([distance, i, endI, j, endJ]);
        continue;
      }
      // A long jump needs both sides to be ink of one pen, not a scrap of no colour
      if (distance > 3 * pixelsPerMm && (ci.pen === null || cj.pen === null)) continue;
      var direction = [gap[0] / distance, gap[1] / distance];
      var alignI = di[0] * direction[0] + di[1] * direction[1];
      var alignJ = -(dj[0] * direction[0] + dj[1] * direction[1]);
      // What counts is the part of the gap that nothing hides: under stickers a gap can be
      // long, on open paper only short (6 mm)
      var uncovered = uncoveredLength(pi, pj, hiders, width);
      if (uncovered > 6 * pixelsPerMm) continue;
      // The line may turn where a sticker hides it; on open paper the two ends must point at
      // each other
      var hidden = uncovered < 0.5 * distance;
      if (Math.min(alignI, alignJ) < Math.cos((hidden ? 65 : 38) * Math.PI / 180)) continue;
      candidates.push([distance * (2.2 - alignI - alignJ), i, endI, j, endJ]);
    }
  }
  candidates.sort(function (p, q) {
    for (var k = 0; k < 5; k++) {
      if (p[k] !== q[k]) return p[k] - q[k];
    }
    return 0;
  });
  var joined = false;
  candidates.forEach(function (candidate) {
    if (!graph.chains[candidate[1]].alive || !graph.chains[candidate[3]].alive) return;
    join(graph, candidate[1], candidate[2], candidate[3], candidate[4], true);
    joined = true;
  });
  return joined;
}

// The length (pixels) of the straight gap from a to b that nothing hides
function uncoveredLength(a, b, hiders, width) {
  var length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  var steps = Math.max(2, Math.trunc(length));
  var height = hiders.length / width;
  var open = 0;
  for (var s = 0; s < steps; s++) {
    var x = Math.min(width - 1, Math.max(0, Math.round(a[0] + (b[0] - a[0]) * s / (steps - 1))));
    var y = Math.min(height - 1, Math.max(0, Math.round(a[1] + (b[1] - a[1]) * s / (steps - 1))));
    if (!hiders[y * width + x]) open++;
  }
  return length * open / steps;
}

// A short line that starts on a route (2 mm from it), with its pen, is a branch of that route:
// it becomes a route too
function addBranches(lines, pixelsPerMm) {
  var changed = true;
  while (changed) {
    changed = false;
    var anchors = lines.filter(function (line) { return line.route; });
    lines.forEach(function (mark) {
      if (mark.route || mark.length < 5 * pixelsPerMm || mark.onPrint) return;
      // the shadow of a sticker's edge touches routes too: it is no ink
      if (!mark.pen.faint && mark.pen.distance > 20) return;
      var ends = [mark.points[0], mark.points[mark.points.length - 1]];
      for (var a = 0; a < anchors.length; a++) {
        if (!samePen(mark.pen.name, anchors[a].pen.name)) continue;
        var near = ends.some(function (end) { return distanceToPolyline(end, anchors[a].points) <= 2 * pixelsPerMm; });
        if (near) {
          mark.route = true;
          changed = true;
          break;
        }
      }
    });
  }
}

// The distance from a point to the nearest part of a line of points
function distanceToPolyline(point, line) {
  if (line.length === 1) return Math.hypot(point[0] - line[0][0], point[1] - line[0][1]);
  var nearest = Infinity;
  for (var i = 1; i < line.length; i++) {
    var a = line[i - 1];
    var b = line[i];
    var dx = b[0] - a[0];
    var dy = b[1] - a[1];
    var t = Math.min(1, Math.max(0, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / Math.max(dx * dx + dy * dy, 1e-9)));
    nearest = Math.min(nearest, Math.hypot(a[0] + dx * t - point[0], a[1] + dy * t - point[1]));
  }
  return nearest;
}

// The length of a line, in pixels
function lengthOf(points) {
  var length = 0;
  for (var i = 1; i < points.length; i++) {
    length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return length;
}

// Keeps only the points needed to draw a line within 'tolerance' pixels (the method of Douglas
// and Peucker): the point farthest from the straight line between the two ends is kept if it is
// too far, and the same is done on each side of it.
function simplify(points, tolerance) {
  if (points.length < 3) return points;

  var first = points[0];
  var last = points[points.length - 1];
  var farthest = 0;
  var index = 0;
  for (var i = 1; i < points.length - 1; i++) {
    var distance = distanceToLine(points[i], first, last);
    if (distance > farthest) {
      farthest = distance;
      index = i;
    }
  }
  if (farthest <= tolerance) return [first, last];

  var before = simplify(points.slice(0, index + 1), tolerance);
  var after = simplify(points.slice(index), tolerance);
  return before.slice(0, -1).concat(after);   // the point in the middle only once
}

// The distance from a point to the straight line through a and b
function distanceToLine(point, a, b) {
  var dx = b[0] - a[0];
  var dy = b[1] - a[1];
  var length = Math.hypot(dx, dy);
  if (length === 0) return Math.hypot(point[0] - a[0], point[1] - a[1]);
  return Math.abs(dx * (a[1] - point[1]) - dy * (a[0] - point[0])) / length;
}
