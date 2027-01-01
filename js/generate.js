// generate.js: the Generate menu of the bar. It shows the paper sheet over the map (Preview),
// in A4 or A3, and makes it into a PDF or a Word file to print. What it printed is kept with
// the project: Digitize lays the photos of the printed sheet on it.

// ---------------------------------------------------------------------------
// The paper sheet
// ---------------------------------------------------------------------------

var paper = 'A4';       // the size of the paper sheet: 'A4' or 'A3'
var preview = false;    // is the frame of the paper sheet shown on the map?
var frameHeight = '';   // the height of the frame, like '50vh' (50% of the window's height).
                        // Empty means: the height that generate.css gives it.
var blank = false;      // is there a white space at the left of the sheet?
var blankWidth = 25;    // the width of the white space, in percent of the sheet
var printed = null;     // what was printed last for the open project, for Digitize (see rememberSheet)

// Writes on the page what the variables above say.
function showPaper() {
  var frame = document.getElementById('paper');

  document.getElementById('paper-name').textContent = paper;   // on its button in the menu
  document.getElementById('paper-tag').textContent = paper;    // above the sheet
  document.getElementById('preview-button').classList.toggle('chosen', preview);

  frame.classList.toggle('shown', preview);
  frame.style.height = frameHeight;     // the width follows by itself: see aspect-ratio in generate.css
  frame.classList.toggle('with-blank', blank);

  // Where the map is on the sheet. All the numbers are millimetres of paper.
  var sheet = sheetSize();
  var edge = 4.2;                            // the white edge all around: printers can't print there
  var patch = (paper === 'A4') ? 9.2 : 12;   // the side of the white square that holds one tag
  var left = blank ? sheet.width * blankWidth / 100 : edge;   // where the map starts

  // The page is told in percent of the sheet, so it stays right when the sheet is resized
  var area = document.getElementById('map-area');
  area.style.left = (left / sheet.width * 100) + '%';
  area.style.right = (edge / sheet.width * 100) + '%';
  area.style.top = (edge / sheet.height * 100) + '%';
  area.style.bottom = (edge / sheet.height * 100) + '%';

  // The width of a tag, in percent of the width of the map
  var tags = document.querySelectorAll('.tag');
  for (var i = 0; i < tags.length; i++) {
    tags[i].style.width = (patch / (sheet.width - left - edge) * 100) + '%';
  }
}

// The size of the sheet in millimetres, lying on its long side.
function sheetSize() {
  if (paper === 'A4') {
    return { width: 297, height: 210 };
  } else {
    return { width: 420, height: 297 };
  }
}

// An edge of the frame is dragged. direction says which way that edge moves.
// The frame grows or shrinks around its middle, and keeps the shape of the sheet.
function resizePaper(event, direction) {
  if (event.buttons !== 1) return;   // only while the mouse button is held down

  // The middle of the frame stays where it is,
  // so the distance from the middle to the pointer is half of the new size
  var box = document.getElementById('paper').getBoundingClientRect();
  var height;
  if (direction === 'up-down') {
    height = 2 * Math.abs(event.clientY - (box.top + box.height / 2));
  } else {
    var width = 2 * Math.abs(event.clientX - (box.left + box.width / 2));
    height = width * 210 / 297;      // the short and long sides of the sheet, in millimetres
  }

  // Not smaller than 80 pixels, and not larger than what fits in the window,
  // with 52 pixels kept free on each side for the round button
  var most = Math.min(window.innerHeight * 0.86, (window.innerWidth - 104) * 210 / 297);
  height = Math.max(80, Math.min(height, most));

  frameHeight = (height / window.innerHeight * 100).toFixed(1) + 'vh';   // one digit after the point is enough
  showPaper();
}

// The round button of the frame: adds the white space, or takes it away.
function toggleBlank() {
  blank = !blank;
  showPaper();
}

// The dashed line at the right of the white space is dragged: it follows the pointer.
function resizeBlank(event) {
  if (event.buttons !== 1) return;   // only while the mouse button is held down

  var box = document.getElementById('paper').getBoundingClientRect();
  var width = (event.clientX - box.left) / box.width * 100;   // in percent of the sheet

  blankWidth = Math.max(5, Math.min(width, 70));              // between 5% and 70%
  showPaper();
}

// The paper size button of the menu: each click changes between A4 and A3.
function changePaper() {
  paper = (paper === 'A4') ? 'A3' : 'A4';
  showPaper();
}

// The Preview button of the menu: shows or hides the frame of the paper sheet on the map.
function togglePreview() {
  preview = !preview;
  showPaper();
}

// ---------------------------------------------------------------------------
// PDF and Word: the sheet of the preview as a file to print
// ---------------------------------------------------------------------------

// The credit that a printed map must carry, for each layer
var credits = {
  osm: '© OpenStreetMap contributors',
  satellite: 'Imagery © Esri, Maxar, Earthstar Geographics',
  streets: '© OpenMapTiles © OpenStreetMap contributors',
  light: '© OpenMapTiles © OpenStreetMap contributors'
};

// Draws the sheet, as the preview shows it, on a canvas: a picture made of pixels,
// with enough of them for printing. When it is ready it is given to the function 'done',
// with what Digitize needs to know about it (see rememberSheet).
function drawSheet(done) {
  if (!preview) togglePreview();   // the preview says what is on the sheet, so it must be shown

  // Where the sheet and its map are on the screen
  var frame = document.getElementById('paper').getBoundingClientRect();
  var area = document.getElementById('map-area').getBoundingClientRect();

  // 200 pixels for each inch of paper
  var canvas = document.createElement('canvas');
  canvas.width = (paper === 'A4') ? 2339 : 3307;
  canvas.height = Math.round(canvas.width * 210 / 297);

  // One pixel of the screen is this many pixels of the canvas
  var times = canvas.width / frame.width;

  // The paper: all white.
  // willReadFrequently: the browser keeps this picture in normal memory and not on the
  // graphics card. Firefox sometimes lost the map while copying it to the graphics card.
  var pen = canvas.getContext('2d', { willReadFrequently: true });
  pen.fillStyle = '#ffffff';
  pen.fillRect(0, 0, canvas.width, canvas.height);

  // Where the map goes on the canvas
  var x = (area.left - frame.left) * times;
  var y = (area.top - frame.top) * times;
  var width = area.width * times;
  var height = area.height * times;

  // What Digitize needs to know about the sheet: its paper, where its map is
  // (in pixels of the canvas), where each tag is, and the places on the earth of the four
  // corners of the map (top left, top right, bottom right, bottom left), as [longitude, latitude].
  var about = {
    paper: paper,
    pixelsPerMm: canvas.width / sheetSize().width,
    area: [x, y, width, height],
    tags: [],
    corners: null       // an uploaded image is not a place on the earth
  };
  if (layerName !== 'image') {
    about.corners = [
      map.unproject([area.left, area.top]).toArray(),
      map.unproject([area.right, area.top]).toArray(),
      map.unproject([area.right, area.bottom]).toArray(),
      map.unproject([area.left, area.bottom]).toArray()
    ];
  }

  // What is drawn on top of the map, at the end: the tags and the credit
  function finish() {
    var tags = document.querySelectorAll('.tag');
    for (var i = 0; i < tags.length; i++) {
      var box = tags[i].getBoundingClientRect();
      var left = (box.left - frame.left) * times;
      var top = (box.top - frame.top) * times;
      pen.drawImage(tags[i], left, top, box.width * times, box.height * times);

      // The number of the tag, and the left, top and side of its picture
      about.tags.push([Number(tags[i].dataset.number), left, top, box.width * times]);
    }

    // The credit: small letters on a white strip, at the bottom, just right of the first tag
    if (credits[layerName]) {
      var start = x + tags[0].getBoundingClientRect().width * times + 8;
      pen.font = '15px sans-serif';
      pen.fillRect(start, y + height - 22, pen.measureText(credits[layerName]).width + 12, 22);
      pen.fillStyle = '#1f2a44';
      pen.fillText(credits[layerName], start + 6, y + height - 6);
    }

    done(canvas, about);
  }

  // An uploaded image: draw the part of it that is behind the map of the sheet.
  // On the screen the image is as large as fits in the window, in the middle of it.
  if (layerName === 'image') {
    var picture = document.getElementById('picture');
    var fit = Math.min(window.innerWidth / picture.naturalWidth, window.innerHeight / picture.naturalHeight);
    var pictureLeft = (window.innerWidth - picture.naturalWidth * fit) / 2;
    var pictureTop = (window.innerHeight - picture.naturalHeight * fit) / 2;

    pen.save();
    pen.beginPath();
    pen.rect(x, y, width, height);
    pen.clip();              // nothing is drawn outside the map of the sheet
    pen.drawImage(picture, x + (pictureLeft - area.left) * times, y + (pictureTop - area.top) * times,
                  picture.naturalWidth * fit * times, picture.naturalHeight * fit * times);
    pen.restore();

    finish();
    return;
  }

  // A map layer: a second map, never seen, shows the same place as the map of the sheet.
  // It has the same size on the screen, but 'times' as many pixels (pixelRatio).
  var box = document.getElementById('print-map');
  box.style.width = area.width + 'px';
  box.style.height = area.height + 'px';

  // The layer as it is now, with the chosen POIs and the drawings, but without the results
  // (see results.js): they are not printed
  var style = map.getStyle();
  style.layers = style.layers.filter(function (layer) { return resultLayers.indexOf(layer.id) < 0; });

  // OSM default and Satellite are made of small square pictures, called tiles (see
  // pictureStyle at the top), and more pixels do not make a picture sharper. So the
  // second map is told that a tile is half as large as it is (128 and not 256). It then
  // fetches the tiles of one zoom step closer: four times as many, with more detail.
  // The names painted in the tiles of OSM default come out half as large as on the screen.
  if (style.sources.tiles) {
    style.sources.tiles.tileSize = 128;
  }

  // Makes the second map and copies its picture onto the canvas.
  // ratio: how many pixels the second map has for each pixel of the screen.
  function copyMap(ratio) {
    var copy = new maplibregl.Map({
      container: box,
      style: style,
      center: map.unproject([area.left + area.width / 2, area.top + area.height / 2]),
      zoom: map.getZoom(),
      bearing: map.getBearing(),
      pitch: map.getPitch(),
      pixelRatio: ratio,
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,            // names show at once, they do not fade in
      canvasContextAttributes: { preserveDrawingBuffer: true }   // lets us copy what the map has drawn
    });

    // First 'style.load': the second map knows what to draw. Then 'idle': it has
    // loaded and drawn everything. (The same order as in our first map generator.)
    copy.on('styleimagemissing', makeStickerImage);   // the pictures of the stickers, as on the map

    copy.once('style.load', function () {
      addBusIcon(copy);   // our bus-stop icon is not part of the style: it is given again

      copy.once('idle', function () {

        // Copy what the second map has drawn into a picture of the same size, kept in
        // normal memory. (As in our first map generator.)
        var picture = document.createElement('canvas');
        picture.width = copy.getCanvas().width;
        picture.height = copy.getCanvas().height;
        var picturePen = picture.getContext('2d', { willReadFrequently: true });
        picturePen.drawImage(copy.getCanvas(), 0, 0);
        copy.remove();

        // Did the copy work? Look at the pixel in the middle. A pixel is 4 numbers: red,
        // green, blue, and how solid it is. If the last one is 0 the pixel is see-through:
        // nothing was copied. This happens when the graphics card has too much work.
        var middle = picturePen.getImageData(picture.width / 2, picture.height / 2, 1, 1).data;
        var empty = (middle[3] === 0);

        if (!empty) {
          pen.drawImage(picture, x, y, width, height);
        }

        if (!empty) {
          finish();
        } else if (ratio > times / 4) {
          copyMap(ratio / 2);   // try again with half as many pixels: less work, a bit less sharp
        } else {
          alert('The map could not be drawn. Please try again, or use another browser.');
          document.getElementById('generate-word').textContent = 'Generate';
        }
      });
    });
  }

  copyMap(times);
}

// The PDF and Word buttons: makes the file and downloads it. kind is 'pdf' or 'word'.
function exportSheet(kind) {
  document.getElementById('generate-word').textContent = 'Wait...';

  drawSheet(function (canvas, about) {
    rememberSheet(canvas, about);
    var name = 'Project ' + document.getElementById('project-name').value;
    var sheet = sheetSize();

    if (kind === 'pdf') {
      // One page of the size of the sheet, filled by the picture
      var pdf = new jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: [sheet.width, sheet.height] });
      pdf.addImage(canvas, 'JPEG', 0, 0, sheet.width, sheet.height);
      download(pdf.output('blob'), name + '.pdf');
      return;
    }

    // Word: the picture is first turned into the bytes of a JPEG file
    canvas.toBlob(function (jpeg) {
      jpeg.arrayBuffer().then(function (bytes) {
        var mm = docx.convertMillimetersToTwip;   // Word counts paper in 'twips'
        var pixel = 96 / 25.4;                    // and pictures in pixels: 96 for each inch (25.4 mm)

        // One page of the size of the sheet, without margins. The docx library wants the
        // page standing up (short side first) and lays it down itself (LANDSCAPE).
        // The picture is fixed to the top left corner of the page, behind the text,
        // so it fills the page.
        var file = new docx.Document({
          sections: [{
            properties: {
              page: {
                size: { width: mm(sheet.height), height: mm(sheet.width), orientation: docx.PageOrientation.LANDSCAPE },
                margin: { top: 0, right: 0, bottom: 0, left: 0 }
              }
            },
            children: [
              new docx.Paragraph({
                children: [
                  new docx.ImageRun({
                    type: 'jpg',
                    data: bytes,
                    transformation: { width: sheet.width * pixel, height: sheet.height * pixel },
                    floating: {
                      horizontalPosition: { relative: docx.HorizontalPositionRelativeFrom.PAGE, offset: 0 },
                      verticalPosition: { relative: docx.VerticalPositionRelativeFrom.PAGE, offset: 0 },
                      behindDocument: true
                    }
                  })
                ]
              })
            ]
          }]
        });

        docx.Packer.toBlob(file).then(function (word) {
          download(word, name + '.docx');
        });
      });
    }, 'image/jpeg', 0.92);
  });
}

// Keeps what was printed, for Digitize: the project keeps the numbers ('printed'), and the
// picture of the sheet goes in the database of the browser (see storage.js).
// Digitize lays the photos of the sheet on this picture to find what was added.
function rememberSheet(canvas, about) {
  // The same map as the last time (same paper, same place): it stays the same sheet, so
  // the photos of it that Digitize has still belong to it. Else it is a new sheet, without
  // photos yet: they leave the results.
  var same = printed && printed.paper === about.paper &&
             JSON.stringify(printed.area) === JSON.stringify(about.area) &&
             JSON.stringify(printed.corners) === JSON.stringify(about.corners);
  about.picture = same ? printed.picture : 'sheet-' + Date.now();
  printed = about;
  if (!same) {
    photos = [];
    gatherInputs();
  }

  canvas.toBlob(function (jpeg) {
    keepInBrowser(printed.picture, jpeg);
  }, 'image/jpeg', 0.92);

  saveProject();
}

// Gives a file to the user: the browser saves it in the Downloads folder.
function download(file, name) {
  var link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();

  document.getElementById('generate-word').textContent = 'Generate';
}
