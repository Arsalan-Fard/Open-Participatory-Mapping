// markers.js: Marker setting: which printed tag does what in the workshop.
//
// Each tool of the workshop is a tag (an AprilTag) printed on cardboard, that the camera finds
// on the table (see camera.js). This is the Marker setting page of the first version of this
// app, made smaller, in a square window:
//  - the pointers: folded cardboard with a tag on each wing. Closed, a pointer points; pinched
//    open, it acts (it draws, in its colour). Its back has two more tags, that choose its tool.
//    Its point is 'offsetCm' beyond the bottom edge of its tags.
//  - the pages: A3 sheets with a border of 7 tags (the corners, then the middles of the right,
//    bottom and left edges), that the camera finds wherever they lie: the street view page
//    (with its pointer), and the map view pages that are added.
//  - the other tools, one tag each.
// A tag is never used by two tools, nor twice on one pointer or one page. Two pages may share
// a tag of their border.
//
// The tags are AprilTags of the family 16h5, as on the printed map sheets: 30 tags (0 to 29),
// each 6 cells wide with its black edge. Their cells are large, so the camera reads them from far.
var tagCount = 30;

// The tags of each pointer are: left and right wing (the front, 'Draw'), then left and right
// wing of the back ('Tools'). A page is the street view page (number 0) or a map view page.
var markers = JSON.parse(localStorage.getItem('markers') || 'null') || {
  sizeCm: 3,                // the side of a printed tag
  pointers: [
    { ids: [11, null, 20, 19], colour: '#ff5b5b', offsetCm: 3 },
    { ids: [12, null, null, null], colour: '#3b82f6', offsetCm: 3 },
    { ids: [13, null, null, null], colour: '#22cc66', offsetCm: 3 },
    { ids: [14, null, null, null], colour: '#111111', offsetCm: 3 }
  ],
  pages: [{ number: 0, ids: [2, 3, 4, 5, 6, 7, 8] }],
  tools: [
    { name: 'Street view pointer', ids: [23] },
    { name: 'Route start', ids: [9] },
    { name: 'Route end', ids: [10] },
    { name: 'Walking reach 5 min', ids: [24] },
    { name: 'Walking reach 15 min', ids: [25] }
  ]
};

// Tags past 29, kept from when other families of tags could be chosen, are left empty
tagHolders().forEach(function (holder) {
  holder.ids = holder.ids.map(function (id) { return id !== null && id < tagCount ? id : null; });
});

function keepMarkers() {
  localStorage.setItem('markers', JSON.stringify(markers));
}

var flipped = [];   // the pointers that show their back

// Workshop, then Markers: the window opens. The pictures of the tags are made by OpenCV, so
// they show once it has loaded.
function openMarkers() {
  openMenu(null);
  document.getElementById('markers-popup').showModal();
  document.getElementById('tag-size').value = markers.sizeCm;
  showMarkers();
  loadOpenCv();
  whenOpenCvReady(showMarkers);
}

// ---------------------------------------------------------------------------
// The pictures of the tags
// ---------------------------------------------------------------------------

var tagPictures = {};   // the pictures made already, by number and size

// The picture of a tag, with a white edge of one cell around it, as an
// address for an <img>. 'cell' is the side of a cell in pixels (1: the browser makes it larger,
// see markers.css). Before OpenCV has loaded, there is no picture: ''.
function tagPicture(id, cell) {
  cell = cell || 1;
  var name = id + ' ' + cell;
  if (tagPictures[name]) return tagPictures[name];
  if (!(window.cv && cv.Mat)) return '';

  var cells = 6;
  var dictionary = cv.getPredefinedDictionary(cv.DICT_APRILTAG_16h5);
  var tag = new cv.Mat();
  cv.generateImageMarker(dictionary, id, cells * cell, tag, 1);
  var small = document.createElement('canvas');
  cv.imshow(small, tag);
  tag.delete();
  dictionary.delete();

  var canvas = document.createElement('canvas');
  canvas.width = canvas.height = (cells + 2) * cell;
  var pen = canvas.getContext('2d');
  pen.fillStyle = '#ffffff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(small, cell, cell);
  tagPictures[name] = canvas.toDataURL();
  return tagPictures[name];
}

// ---------------------------------------------------------------------------
// The window
// ---------------------------------------------------------------------------

// Everything that holds tags: the pointers, the pages, the tools
function tagHolders() {
  return markers.pointers.concat(markers.pages, markers.tools);
}

// The name of a page: Street view, or Map view (with its number when there are several)
function pageName(page) {
  if (page.number === 0) return 'Street view';
  var mapPages = markers.pages.filter(function (p) { return p.number > 0; });
  return mapPages.length === 1 ? 'Map view' : 'Map view ' + page.number;
}

// Fills the window: the pointers, the pages and the tools
function showMarkers() {
  var body = document.getElementById('markers-body');
  var scroll = body.scrollTop;

  // The tags used somewhere are red in the lists
  var used = [];
  tagHolders().forEach(function (holder) { used = used.concat(holder.ids); });

  var html = '<h3>Pointers</h3><div class="marker-row">';
  markers.pointers.forEach(function (pointer, i) {
    var back = flipped[i] === true;
    html += '<div class="pointer-card' + (back ? ' back' : '') + '">' +
      '<button class="trash" title="Delete this pointer" onclick="deletePointer(' + i + ')">' + trashIcon + '</button>' +
      '<label class="pointer-colour" title="Its colour" style="background:' + pointer.colour + '">' +
        '<input type="color" value="' + pointer.colour + '" onchange="setPointer(' + i + ', \'colour\', this.value)"></label>' +
      '<div class="pointer-shape">' +
        '<svg viewBox="4 8 92 82"><path d="M80.5,84.4 V54.4 H90.5 V14.4 H10.5 V54.4 H20.5 V84.4 H45.5 L50.5,50.6 L55.5,84.4 Z"/>' +
        '<path class="hinge" d="M50.5 14.4V50.6"/></svg>' +
        tagPicker('pointers', i, back ? 2 : 0, used, 'wing left', '') +
        tagPicker('pointers', i, back ? 3 : 1, used, 'wing right', '') +
      '</div>' +
      '<button class="flip" onclick="flipPointer(' + i + ')">' + (back ? 'Tools' : 'Draw') + ' ⇄</button>' +
      '<label class="slider" title="How far its point is beyond its tags">' +
        '<input type="range" min="0" max="20" step="0.5" value="' + pointer.offsetCm + '" oninput="setOffset(' + i + ', this)">' +
        '<output>' + pointer.offsetCm + ' cm</output></label>' +
      '<b>Pointer ' + (i + 1) + '</b></div>';
  });
  html += '<button class="add-card" title="Add a pointer" onclick="addPointer()">+</button></div>';

  // The pages, drawn as A3 sheets with their 7 tags on the edge
  var edge = [[0, 0], [100, 0], [100, 100], [0, 100], [100, 50], [50, 100], [0, 50]];
  html += '<h3>Pages</h3><div class="marker-row">';
  markers.pages.forEach(function (page, i) {
    var count = page.ids.filter(function (id) { return id !== null; }).length;
    html += '<div class="page-card"><div class="page-sheet"><span>' + pageName(page) + '</span>';
    edge.forEach(function (place, k) {
      html += tagPicker('pages', i, k, used, 'edge', 'left:' + place[0] + '%; top:' + place[1] + '%');
    });
    if (page.number === 0) html += tagPicker('tools', 0, 0, used, 'inside', '');
    html += '</div><p' + (count < 2 ? ' class="few"' : '') + '>' + count + ' of 7 tags' +
      (count < 2 ? ': it needs at least 2' : '') + '</p>' +
      '<div class="page-buttons"><button onclick="assignBorder(' + i + ')">Assign</button>' +
      '<button onclick="clearBorder(' + i + ')">Clear</button>' +
      (page.number > 0 ? '<button onclick="removePage(' + i + ')">Remove</button>' : '') + '</div></div>';
  });
  if (markers.pages.length < 21) {
    html += '<button class="add-card page-add" title="Add a map view page" onclick="addPage()">+</button>';
  }
  html += '</div>';

  // The other tools (the street view pointer is on its page, above)
  html += '<h3>Tools</h3><div class="marker-row">';
  markers.tools.forEach(function (tool, i) {
    if (i === 0) return;
    html += '<div class="tool-card">' + tagPicker('tools', i, 0, used, '', '') + '<b>' + tool.name + '</b></div>';
  });
  html += '</div>';

  body.innerHTML = html;
  body.scrollTop = scroll;
}

// A tag of a pointer, page or tool: its picture (or Empty), its number, and an invisible list
// over it, to choose another tag. The tags used elsewhere are red in the list. 'kind' is the
// class that places it (on a wing, on the edge of a page…), 'place' its own place, if it has one.
function tagPicker(list, i, k, used, kind, place) {
  var holder = markers[list][i];
  var id = holder.ids[k];
  var options = '<option value="">Empty</option>';
  for (var n = 0; n < tagCount; n++) {
    options += '<option value="' + n + '"' + (used.indexOf(n) >= 0 ? ' class="taken"' : '') +
               (n === id ? ' selected' : '') + '>' + n + '</option>';
  }
  var picture = (id === null) ? '<span class="empty">Empty</span>' : '<img src="' + tagPicture(id) + '" alt="">';
  return '<label class="tag-pick ' + kind + '" style="' + place + '" title="' + (holder.name || '') + '">' + picture +
         (id === null ? '' : '<b>' + id + '</b>') +
         '<select onchange="pickTag(\'' + list + '\', ' + i + ', ' + k + ', this.value)">' + options + '</select></label>';
}

// ---------------------------------------------------------------------------
// The changes
// ---------------------------------------------------------------------------

// A tag was chosen in a list. It is taken away from where else it was used, but other pages
// keep it on their border.
function pickTag(list, i, k, value) {
  var holder = markers[list][i];
  var id = (value === '') ? null : Number(value);
  if (id !== null) {
    tagHolders().forEach(function (other) {
      if (other !== holder && list === 'pages' && markers.pages.indexOf(other) >= 0) return;
      other.ids = other.ids.map(function (held) { return held === id ? null : held; });
    });
  }
  holder.ids[k] = id;
  changedMarkers();
}

// Something changed: it is kept, and the window shows it
function changedMarkers() {
  keepMarkers();
  showMarkers();
  showMarkersText('');
}

// A line at the top of the window (the messages of the page are hidden behind it)
function showMarkersText(text) {
  document.getElementById('markers-text').textContent = text;
}

function setTagSize(value) {
  markers.sizeCm = Math.max(1, Math.min(20, Number(value) || 3));
  keepMarkers();
}

// The colour of a pointer
function setPointer(i, key, value) {
  markers.pointers[i][key] = value;
  keepMarkers();
  showMarkers();
}

// How far the point of a pointer is beyond its tags: the slider shows it beside it
function setOffset(i, slider) {
  markers.pointers[i].offsetCm = Number(slider.value);
  slider.nextSibling.textContent = slider.value + ' cm';
  keepMarkers();
}

function flipPointer(i) {
  flipped[i] = !flipped[i];
  showMarkers();
}

function addPointer() {
  markers.pointers.push({ ids: [null, null, null, null], colour: '#ff5b5b', offsetCm: 3 });
  changedMarkers();
}

function deletePointer(i) {
  markers.pointers.splice(i, 1);
  flipped.splice(i, 1);
  changedMarkers();
}

// A map view page, with the lowest number free. The pages stay in the order of their numbers.
function addPage() {
  var number = 1;
  while (markers.pages.some(function (p) { return p.number === number; })) number++;
  markers.pages.push({ number: number, ids: [null, null, null, null, null, null, null] });
  markers.pages.sort(function (a, b) { return a.number - b.number; });
  assignBorder(markers.pages.findIndex(function (p) { return p.number === number; }));
}

function removePage(i) {
  markers.pages.splice(i, 1);
  changedMarkers();
}

// Assign: the border takes the lowest tags that no tool uses, first those of no other page
function assignBorder(i) {
  var page = markers.pages[i];
  var tools = [];
  var otherPages = [];
  markers.pointers.concat(markers.tools).forEach(function (h) { tools = tools.concat(h.ids); });
  markers.pages.forEach(function (p) { if (p !== page) otherPages = otherPages.concat(p.ids); });
  var free = [];
  var shared = [];
  for (var id = 0; id < tagCount; id++) {
    if (tools.indexOf(id) >= 0) continue;
    if (otherPages.indexOf(id) >= 0) shared.push(id);
    else free.push(id);
  }
  var chosen = free.concat(shared).slice(0, 7);
  page.ids = [0, 1, 2, 3, 4, 5, 6].map(function (k) { return k < chosen.length ? chosen[k] : null; });
  changedMarkers();
  if (chosen.length < 7) {
    showMarkersText('Only ' + chosen.length + ' tags are free of the pointers and tools: empty some of theirs for a full border.');
  }
}

function clearBorder(i) {
  markers.pages[i].ids = [null, null, null, null, null, null, null];
  changedMarkers();
}

// ---------------------------------------------------------------------------
// Print
// ---------------------------------------------------------------------------

// Print: a PDF of the tags of the pointers and of the tools, to cut out. Each is in a card,
// with its number and what it is for below it. (The borders of the pages are printed with the
// pages.) A4, or A3 for tags of more than 17 cm.
function printMarkers() {
  var list = [];
  function add(id, name) {
    if (id !== null && !list.some(function (entry) { return entry.id === id; })) list.push({ id: id, name: name });
  }
  markers.pointers.forEach(function (pointer, i) {
    var n = i + 1;
    ['Pointer ' + n + ' (left)', 'Pointer ' + n + ' (right)', 'Selector ' + n + ' (left)', 'Selector ' + n + ' (right)']
      .forEach(function (name, k) { add(pointer.ids[k], name); });
  });
  markers.tools.forEach(function (tool) { add(tool.ids[0], tool.name); });
  if (list.length === 0) {
    showMarkersText('No pointer or tool has a tag yet.');
    return;
  }

  whenOpenCvReady(function () {
    var tag = markers.sizeCm * 10;                       // in millimetres
    var a3 = tag > 172;
    var pageWidth = a3 ? 297 : 210;
    var pageHeight = a3 ? 420 : 297;
    var margin = 12;
    var cardWidth = Math.max(36, tag + 6);
    var cardHeight = tag + 14;
    var across = Math.max(1, Math.floor((pageWidth - 2 * margin) / cardWidth));
    var down = Math.max(1, Math.floor((pageHeight - 2 * margin) / cardHeight));
    var pdf = new jspdf.jsPDF({ unit: 'mm', format: a3 ? 'a3' : 'a4' });

    list.forEach(function (entry, n) {
      var place = n % (across * down);
      if (n > 0 && place === 0) pdf.addPage();
      var column = place % across;
      var inRow = Math.min(across, list.length - (n - column));   // the cards of this row are centred
      var left = (pageWidth - inRow * cardWidth) / 2 + column * cardWidth;
      var top = margin + Math.floor(place / across) * cardHeight;
      // (FAST: the picture is kept compressed, so the file stays small)
      pdf.addImage(tagPicture(entry.id, 20), 'PNG', left + (cardWidth - tag) / 2, top, tag, tag, undefined, 'FAST');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.text('ID ' + entry.id, left + cardWidth / 2, top + tag + 4.2, { align: 'center' });
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.text(entry.name, left + cardWidth / 2, top + tag + 8, { align: 'center' });
    });
    download(pdf.output('blob'), 'markers_16h5_' + markers.sizeCm + 'cm_' + (a3 ? 'A3' : 'A4') + '.pdf');
  });
}
