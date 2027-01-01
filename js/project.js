// project.js: the projects. A project is one map, with everything chosen for it: its text,
// its place, its layer, its POIs, its paper sheet and what was printed, and its drawings. The
// Project button of the bar has its text, which can be typed; its menu has all the projects in
// a row (a click opens one), and the + button, that adds one. The page starts at the end of
// this file.
//
// What is kept in this browser:
//  - the projects, as text (localStorage);
//  - in the database of the browser (IndexedDB, see storage.js): the picture of each printed
//    sheet (see generate.js), the photos of each printed sheet with their drawings (under
//    'photos-' and the name of the picture of the sheet, see digitize.js), and the sessions of
//    each project (under 'sessions-' and the key of the project, see workshop.js).
//  - how the results are drawn (localStorage, see results.js).

// All the projects, and the place in this list of the one that is open now. (Projects were
// called IDs before: a browser that has no 'projects' yet reads its list of 'ids'.)
var projects = JSON.parse(localStorage.getItem('projects') || localStorage.getItem('ids') || '[]');
var current = Number(localStorage.getItem('currentProject') || 0);
if (!projects[current]) current = 0;

// Each project has a key, made once, that names its sessions. A project made before keys
// were used takes the name of its printed sheet, as its sessions were named after it.
projects.forEach(function (project, i) {
  if (!project.key) project.key = project.printed ? project.printed.picture : 'project-' + Date.now() + '-' + i;
});

var projectDrawings = [];   // the drawings of the open project

// drawing.js calls this after each change of the drawings. They belong to the photo shown in
// Digitize (see digitize.js), else to the session being recorded (see workshop.js), else to
// the project.
function drawingsChanged() {
  if (digitizing) {
    photoChanged();
  } else if (recording) {
    sessionChanged();
  } else {
    projectDrawings = drawings;
  }
}

// Writes down everything that is chosen on the page into the open project,
// then keeps the whole list in the browser.
function saveProject() {
  var project = projects[current];
  var centre = map.getCenter();

  project.name = document.getElementById('project-name').value;
  project.layer = (layerName === 'image') ? 'streets' : layerName;   // an uploaded image is not kept
  project.centre = [centre.lng, centre.lat];
  project.zoom = map.getZoom();
  project.pois = {};                                                  // group name -> ticked or not
  for (var name in poiGroups) {
    project.pois[name] = document.getElementById('poi-' + name).checked;
  }
  project.amount = document.getElementById('poi-amount').value;
  project.paper = paper;
  project.preview = preview;
  project.frameHeight = frameHeight;
  project.blank = blank;
  project.blankWidth = blankWidth;
  project.printed = printed;
  project.drawings = projectDrawings;

  localStorage.setItem('projects', JSON.stringify(projects));
  localStorage.setItem('currentProject', current);
}

// Keeps at once what was changed: the project, the session being recorded, and the photos of
// Digitize. When the user leaves the page, and before Export and Import (see digitize.js).
function keepChanges() {
  saveProject();
  if (recording) saveSessions();
  if (digitizing) savePhotos();
}

// Opens one project of the list: puts back on the page everything that was saved for it,
// and gathers its results (see workshop.js).
function openProject(i) {
  stopRecording();   // a session belongs to the project it was recorded on
  closeSteps();      // and the steps of the panel to the project that was open
  current = i;
  var project = projects[i];

  document.getElementById('project-name').value = project.name;
  for (var name in poiGroups) {
    document.getElementById('poi-' + name).checked = project.pois[name];
  }
  document.getElementById('poi-amount').value = project.amount;

  projectDrawings = project.drawings || [];
  drawings = projectDrawings;   // they are shown when the layer below has loaded
  pathStart = null;

  paper = project.paper;
  preview = project.preview;
  frameHeight = project.frameHeight;
  blank = project.blank;
  blankWidth = project.blankWidth;
  printed = project.printed || null;
  showPaper();

  map.jumpTo({ center: project.centre, zoom: project.zoom });

  // A project saved with a layer that the page no longer has (Google) opens with Streets
  if (styles[project.layer]) {
    showLayer(project.layer);
  } else {
    showLayer('streets');
  }

  showProjects();
  loadResults();
}

// Fills the row of the menu. Each project gets two buttons: its trash can, and its text.
function showProjects() {
  var list = document.getElementById('project-list');
  list.innerHTML = '';   // empty the row, then fill it again

  for (var i = 0; i < projects.length; i++) {
    var box = document.createElement('div');
    box.className = 'entry';
    box.innerHTML =
      '<button class="trash" title="Delete this project" onclick="askDeleteProject(' + i + ')">' + trashIcon + '</button>' +
      '<button onclick="chooseProject(' + i + ')"></button>';

    // The text typed by the user is put in as plain text, never as HTML
    box.lastChild.textContent = projects[i].name || 'No text';
    if (i === current) box.lastChild.className = 'chosen';

    list.appendChild(box);
  }

  // The arrows of the menu only show when the row is longer than its room
  list.parentNode.classList.toggle('long', list.scrollWidth > list.clientWidth);
}

// A click on a project of the row: save the project we are leaving, then open the other one.
function chooseProject(i) {
  saveProject();
  openProject(i);
}

// The + button: a new project at the end of the list, with a new key. It starts as a copy of
// what is on the screen, with its number in the list as text, without drawings or results.
function addProject() {
  stopRecording();
  saveProject();                 // the project we are leaving
  current = projects.length;     // the place of the new one: just after the last
  projects.push({ key: 'project-' + Date.now() });
  document.getElementById('project-name').value = current + 1;
  cancelPath();
  projectDrawings = [];
  drawings = projectDrawings;    // the new one starts with nothing drawn, and not printed
  printed = null;
  showDrawings();
  saveProject();                 // the new one

  showProjects();
  var list = document.getElementById('project-list');
  list.scrollLeft = list.scrollWidth;   // move the row to its end, where the new project is
  loadResults();
}

// The user typed in the text of the project: its button in the row gets the new text.
function renameProject() {
  projects[current].name = document.getElementById('project-name').value;
  showProjects();
}

// The trash can of a project: the popup asks first
function askDeleteProject(i) {
  askDelete('Delete this project?',
            'Project ' + projects[i].name + ' and everything saved for it will be removed. This cannot be undone.',
            function () { deleteProject(i); });
}

// Takes the project out of the list.
function deleteProject(i) {
  stopRecording();   // its session is kept first, with the project it belongs to
  showMessage('Project ' + projects[i].name + ' was deleted.');
  projects.splice(i, 1);

  if (i < current) {
    current = current - 1;   // the open project has moved one place to the left
  } else if (i === current) {
    // The open project is gone: open the one that took its place, or the last one
    openProject(Math.min(current, projects.length - 1));
  }

  saveProject();    // keeps the shorter list in the browser
  showProjects();
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

// The layers on the map, from the bottom: the map itself with its POIs (see map.js), the
// results (see results.js), then the drawings on top (see drawing.js)
map.on('style.load', addResultLayers);
startDrawing();

// On the very first visit there is no project yet: the first one is made from the page as it is.
if (projects.length === 0) {
  projects.push({ key: 'project-' + Date.now() });
  saveProject();
}

// Open the project that was open last time. This shows the first layer of the map.
openProject(current);

// From now on, keep the changes each time the user leaves the page
window.onpagehide = keepChanges;
