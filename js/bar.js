// bar.js: what the parts of the page share: the menus of the bars, the line of messages, the
// popup that asks before deleting, and the credit line of the map. It is loaded before the
// other scripts of the page.

// ---------------------------------------------------------------------------
// The menus of the bars
// ---------------------------------------------------------------------------

// Opens the menu of one tool and closes all the others. The open tool has the class
// 'open', and this function is the only place that gives it: so two menus can never
// be open together. openMenu(null) closes every menu.
function openMenu(tool) {
  var tools = document.querySelectorAll('.tool');
  for (var i = 0; i < tools.length; i++) {
    tools[i].classList.toggle('open', tools[i] === tool);
  }

  // The Project and Data menus have a row: its arrows only show when the row is longer than
  // its room. It is measured when the menu opens, as the window may have changed size.
  var row = tool ? tool.querySelector('#project-list, #input-list') : null;
  if (row) row.parentNode.classList.toggle('long', row.scrollWidth > row.clientWidth);

  // The Search menu: put the cursor in its box, so the user can type at once, without a
  // click. What was typed last time is selected: new typing replaces it.
  var box = document.getElementById('search-input');
  if (tool && tool.contains(box)) {
    box.focus();
    box.select();
  }
}

var menuTimer;   // the wait that is running now

// Asks for the menu of a tool to open (or, with null, for all menus to close)
// after a short wait, in milliseconds. A new ask replaces the one before it,
// so passing quickly over a button changes nothing.
function wantMenu(tool, wait) {
  clearTimeout(menuTimer);
  menuTimer = setTimeout(function () { openMenu(tool); }, wait);
}

// The arrows of a row (the projects, the photos): move it sideways, by this many pixels
// The row of projects moves sideways, and the column of photos of Digitize up and down:
// each list only moves the way it can.
function moveRow(name, pixels) {
  document.getElementById(name).scrollBy({ left: pixels, top: pixels, behavior: 'smooth' });
}

// ---------------------------------------------------------------------------
// Messages, and deleting
// ---------------------------------------------------------------------------

// Writes a message above the map, or takes it away (with '')
function showMessage(text) {
  document.getElementById('message').textContent = text;
}

// The drawing of the trash can, beside what can be deleted
var trashIcon = '<svg viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/></svg>';

var deleteAction;   // what the Delete button of the popup does

// A trash can: nothing is deleted yet, the popup asks first. If the user clicks Delete, the
// popup sends its form, and the function 'action' does the deleting.
function askDelete(title, text, action) {
  document.getElementById('delete-title').textContent = title;
  document.getElementById('delete-text').textContent = text;
  deleteAction = action;
  document.getElementById('delete-popup').showModal();
}

// ---------------------------------------------------------------------------
// The credit line of the map
// ---------------------------------------------------------------------------

// Adds the credit line to a map, top right, away from the bar. It names where the map comes
// from: OpenStreetMap and OpenMapTiles must be credited, and OpenFreeMap asks for it.
// It shows when the map has loaded, then folds into its (i) button after five seconds (moving
// the map folds it at once: MapLibre does that). A click on (i) opens it again.
// 'compact: true' gives the (i) button; without the default options, there is no MapLibre link.
function addCredit(map) {
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-right');
  map.once('load', function () {
    setTimeout(function () {
      map.getContainer().querySelector('.maplibregl-ctrl-attrib').classList.remove('maplibregl-compact-show');
    }, 5000);
  });
}
