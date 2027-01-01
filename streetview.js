// streetview.js: Street view, Google's pictures of the streets, in a small window on the map.
//
// Two things can show it, each on its own; the last one used wins:
//  - the mouse: with the Street view tool (in Tools), a click on the map shows the street there.
//    The view can be turned by dragging in it. Putting the tool away hides it.
//  - the street view pointer, a printed tag (see Marker setting), on the paper map while the
//    workshop runs: the street is shown where it stands, looking the way its top points. When
//    it has not been seen for 3 seconds, the view goes.
// As in the first version of this app (its streetViewInset.js), the pictures are always looked
// for outdoors, within 80 metres, so the view never lands inside a building; and they are looked
// for again only when the place has moved 15 metres. Turning the view costs nothing.
//
// Google needs a key (an "API key" of Google Maps, with the Maps JavaScript API on). It is typed
// in the bubble above Street view, or imported from a file of keys (Project, Import), and kept
// in this browser. Google's code runs in a frame of its own: a new key makes a new frame, so a
// wrong key can be corrected without reloading the page.

var googleKey = localStorage.getItem('google-key') || '';
var streetFrame = document.getElementById('street-view');
var googleTried = false;  // has Google's code been loaded with this key (or tried to)?
var google = null;        // Google's code, in the frame, once it has loaded with the key
var panorama = null;      // the view, in the frame
var finder = null;        // what looks for the pictures near a place
var waiting = null;       // what to show once Google's code has loaded
var streetBy = '';        // who shows the view now: 'mouse', 'tag', or '' (hidden)
var askedAt = null;       // the last place pictures were looked for
var asking = false;       // looking for pictures now?
var tagSeenAt = 0;        // when the street view pointer was last seen
var keyRefused = false;   // did Google say no to the key?

// The key, in its box, shown as dots: the menu may be on the projector
document.getElementById('google-key').value = googleKey;

// ---------------------------------------------------------------------------
// The key
// ---------------------------------------------------------------------------

// A key was typed, or imported: it is kept, and tried at once
function setGoogleKey(key) {
  googleKey = key.trim();
  localStorage.setItem('google-key', googleKey);
  document.getElementById('google-key').value = googleKey;
  hideStreetView();
  loadGoogle(true);
}

// Google's code is loaded in the frame, with the key. If the key is wrong, Google calls
// gm_authFailure in the frame; if its code cannot be loaded at all, the script has an error.
// tell: say whether the key works (when it was just typed).
function loadGoogle(tell) {
  googleTried = true;
  keyRefused = false;
  google = null;
  panorama = null;
  askedAt = null;
  asking = false;
  if (!googleKey) {
    streetFrame.srcdoc = '';
    return;
  }
  if (tell) showMessage('Trying the Google key…');
  streetFrame.srcdoc = '<!DOCTYPE html><style>html, body, #view { height: 100%; margin: 0; background: #1f2a44; }</style>' +
    '<div id="view"></div><script>function gm_authFailure() { parent.googleRefused(); } function loaded() { parent.googleLoaded(' + tell + '); }</script>' +
    '<script src="https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(googleKey) + '&callback=loaded"' +
    ' onerror="parent.googleUnreachable()"></script>';
}

// Google's code has loaded: the view is made, empty, and it shows what waited for it. Making
// the view tries the key: if Google has said nothing against it within 3 seconds, it works.
function googleLoaded(tell) {
  google = streetFrame.contentWindow.google;
  finder = new google.maps.StreetViewService();
  panorama = new google.maps.StreetViewPanorama(streetFrame.contentDocument.getElementById('view'), {
    pov: { heading: 0, pitch: 0 },
    visible: true,
    // No buttons, no address, no walking through the arrows: a street view can lead into the
    // building beside it
    addressControl: false,
    fullscreenControl: false,
    linksControl: false,
    panControl: false,
    enableCloseButton: false,
    motionTracking: false,
    motionTrackingControl: false,
    showRoadLabels: false,
    clickToGo: false
  });
  if (waiting) showStreetView(waiting.at, waiting.heading, waiting.by);
  waiting = null;
  if (tell) {
    setTimeout(function () {
      if (panorama) showMessage('The Google key works: Street view is ready.');
    }, 3000);
  }
}

// Google said no to the key
function googleRefused() {
  keyRefused = true;
  google = null;
  panorama = null;
  hideStreetView();
  showMessage(refusal());
}

function refusal() {
  return 'Google did not accept this key. Check it, that the Maps JavaScript API is on for it, and that it allows this address (' + location.host + ').';
}

function googleUnreachable() {
  showMessage('Google could not be reached: is this computer online?');
}

// ---------------------------------------------------------------------------
// The view
// ---------------------------------------------------------------------------

// Shows the street at a point of the page (in pixels), looking that way (in degrees, from the
// north). by: 'mouse' or 'tag'. Google's code is loaded the first time.
function showStreetView(at, heading, by) {
  if (!googleKey || keyRefused) {
    showMessage(keyRefused ? refusal() : 'Street view needs a Google Maps key: type it above Street view (in Tools), or import the file of keys (Project, Import).');
    return;
  }
  if (!panorama) {
    waiting = { at: at, heading: heading, by: by };
    if (!googleTried) loadGoogle(false);
    return;
  }
  streetBy = by;
  placeStreetView(at);

  // Pictures are looked for again when the place has moved 15 metres from the last place asked
  var place = map.unproject([at.x, at.y]);
  if (!asking && (!askedAt || askedAt.distanceTo(place) >= 15)) findPictures(place);

  if (Math.abs(panorama.getPov().heading - heading) > 0.5) panorama.setPov({ heading: heading, pitch: 0 });
}

// Looks for the outdoor pictures nearest to a place, within 80 metres. With none, the view
// hides (better nothing than the inside of a building).
function findPictures(place) {
  asking = true;
  askedAt = place;
  var ask = { location: { lat: place.lat, lng: place.lng }, radius: 80, source: google.maps.StreetViewSource.OUTDOOR };
  finder.getPanorama(ask).then(function (answer) {
    asking = false;
    if (!streetBy || !panorama) return;   // hidden meanwhile
    panorama.setPano(answer.data.location.pano);
    streetFrame.classList.add('shown');
    if (streetBy === 'mouse') showMessage('');
  }, function () {
    asking = false;
    if (!streetBy || !panorama) return;
    streetFrame.classList.remove('shown');
    if (streetBy === 'mouse') showMessage('No street view within 80 metres of there.');
  });
}

// The view stands above the point, inside the window: under it when there is no room above
function placeStreetView(at) {
  var width = streetFrame.offsetWidth;
  var height = streetFrame.offsetHeight;
  var top = at.y - height - 24;
  if (top < 0) top = at.y + 24;
  streetFrame.style.left = Math.min(Math.max(at.x - width / 2, 0), window.innerWidth - width) + 'px';
  streetFrame.style.top = top + 'px';
}

// The view hides. The next time it shows, its pictures are looked for again.
function hideStreetView() {
  streetBy = '';
  waiting = null;
  askedAt = null;
  streetFrame.classList.remove('shown');
}

// ---------------------------------------------------------------------------
// The mouse and the street view pointer
// ---------------------------------------------------------------------------

// The Street view tool was chosen (see chooseTool in drawing.js): Google's code loads now, so
// it is ready for the first click
function startStreetView() {
  if (!googleKey || keyRefused) showStreetView(null, 0, 'mouse');   // (it says what is wrong with the key)
  else if (!googleTried) loadGoogle(false);
}

// A click on the map with the Street view tool (see drawing.js). The view keeps the way it looks.
function clickStreetView(point) {
  showStreetView({ x: point[0], y: point[1] }, panorama ? panorama.getPov().heading : map.getBearing(), 'mouse');
}

// The street view pointer, seen on the page (its 4 corners, see pointers.js): it stands at the
// middle of its bottom edge, and looks the way its top points: the angle of its top edge (from
// its corner 1 to its corner 2) on the page, turned as the map is. Off the map, the view goes.
function streetViewAtTag(corners) {
  var at = anchor(corners);
  if (at.x < 0 || at.y < 0 || at.x > window.innerWidth || at.y > window.innerHeight) {
    if (streetBy === 'tag') hideStreetView();
    return;
  }
  tagSeenAt = Date.now();
  var angle = Math.atan2(corners[1].y - corners[0].y, corners[1].x - corners[0].x) * 180 / Math.PI;
  showStreetView(at, (angle + map.getBearing() + 360) % 360, 'tag');
}

// The street view pointer is not seen: after 3 seconds, the view it showed goes
function streetViewTagGone() {
  if (streetBy === 'tag' && Date.now() - tagSeenAt > 3000) hideStreetView();
}
