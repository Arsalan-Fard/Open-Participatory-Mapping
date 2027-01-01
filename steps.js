// steps.js: Workshop steps: a workshop goes through steps, and each step shows the map in its
// own way: its layer, its view (place and zoom), and texts over the map, that tell the
// participants what to do. The steps belong to the project (project.steps).
//
// This is the step editor of the first version of this app, made smaller: a panel on the
// left, with the steps of the project. The map stays free: while a step is open, it takes the
// layer and the view of the map as they change. A click on another step shows its own.
//
// While a session is recorded, the steps are buttons at the top of the page (see the end of
// this file): each shows its step, and what is drawn then belongs to that step.

// A step: { name, layer, view: { center, zoom, bearing }, texts: [{ text, x, y }] }. The place
// of a text is in parts (0 to 1) of the width and height of the page, as the page is the same
// size as the projected map.
var stepsOpen = false;   // is the panel open?
var openStep = -1;       // the step on the map now, or -1

function projectSteps() {
  var project = projects[current];
  if (!project.steps) project.steps = [];
  return project.steps;
}

// Workshop, then Steps: the panel opens. A project without steps gets a first one, made of
// the map as it is.
function openSteps() {
  openMenu(null);
  if (recording) {
    showMessage('Stop the run first: the steps can be changed after.');
    return;
  }
  stepsOpen = true;
  document.body.classList.add('editing-steps');
  if (projectSteps().length === 0) projectSteps().push(newStep());
  showSteps();
  chooseStep(0);
}

// The x of the panel: it closes, and the texts over the map hide
function closeSteps() {
  if (!stepsOpen) return;
  keepStep();
  stepsOpen = false;
  openStep = -1;
  document.body.classList.remove('editing-steps');
  showStepTexts();
}

// A new step: the map as it is now, without texts
function newStep() {
  return { name: '', layer: layerName, view: mapView(), texts: [] };
}

function mapView() {
  var centre = map.getCenter();
  return { center: [centre.lng, centre.lat], zoom: map.getZoom(), bearing: map.getBearing() };
}

// The list of steps in the panel. Each has its number, its name (typed in its box), and an x
// that deletes it (not on the last step left). The open step is green.
function showSteps() {
  var list = document.getElementById('step-list');
  list.innerHTML = '';
  projectSteps().forEach(function (step, i) {
    var row = document.createElement('div');
    row.className = (i === openStep) ? 'step chosen' : 'step';
    row.innerHTML = '<button class="step-number" onclick="chooseStep(' + i + ')">S' + (i + 1) + '</button>' +
      '<input placeholder="Step ' + (i + 1) + '" onfocus="chooseStep(' + i + ')" oninput="nameStep(' + i + ', this.value)">' +
      (projectSteps().length > 1 ? '<button class="step-delete" title="Delete this step" onclick="askDeleteStep(' + i + ')">×</button>' : '');
    row.querySelector('input').value = step.name;   // typed text: never HTML
    list.appendChild(row);
  });
}

// A click on a step: the map shows its layer and its view, and its texts. The step turns green
// (the list is not made again: the box of its name, if it was clicked, keeps the typing).
function chooseStep(i) {
  if (i === openStep) return;
  keepStep();
  openStep = -1;   // so that the map's moves below are not kept into the step left
  var step = projectSteps()[i];
  if (step.layer !== layerName && styles[step.layer]) showLayer(step.layer);
  map.jumpTo({ center: step.view.center, zoom: step.view.zoom, bearing: step.view.bearing });
  openStep = i;
  var rows = document.querySelectorAll('#step-list .step');
  for (var k = 0; k < rows.length; k++) rows[k].classList.toggle('chosen', k === i);
  showStepTexts();
}

// The open step takes the layer and the view of the map, and the project is kept. This
// happens after each move of the map, and when the layer changes (see the end of this file).
function keepStep() {
  if (!stepsOpen || openStep < 0) return;
  var step = projectSteps()[openStep];
  if (layerName !== 'image') step.layer = layerName;   // an uploaded image is not kept
  step.view = mapView();
  saveProject();
}

function nameStep(i, name) {
  projectSteps()[i].name = name;
  saveProject();
}

// + Add step: a new step at the end, made of the map as it is, and opened
function addStep() {
  keepStep();
  projectSteps().push(newStep());
  saveProject();
  showSteps();
  chooseStep(projectSteps().length - 1);
}

function askDeleteStep(i) {
  askDelete('Delete this step?', 'Step ' + (i + 1) + ' and its texts will be removed.', function () {
    projectSteps().splice(i, 1);
    saveProject();
    openStep = -1;
    showSteps();
    chooseStep(Math.max(0, i - 1));
  });
}

// ---------------------------------------------------------------------------
// The texts over the map
// ---------------------------------------------------------------------------

// + Add text: a text in the middle of the page, ready to be typed
function addStepText() {
  projectSteps()[openStep].texts.push({ text: 'Text', x: 0.5, y: 0.5 });
  saveProject();
  showStepTexts();
  var boxes = document.querySelectorAll('#step-texts .step-text span');
  boxes[boxes.length - 1].focus();
}

// The texts of the step on the map (the open one, or the one of the session being recorded),
// white on dark, each centred on its place. In the panel, each can be typed in, moved by its
// handle, and deleted by its x.
function showStepTexts() {
  var holder = document.getElementById('step-texts');
  holder.innerHTML = '';
  var shown = stepsOpen ? openStep : stepNow - 1;
  if (shown < 0) return;
  projectSteps()[shown].texts.forEach(function (text, i) {
    var box = document.createElement('div');
    box.className = 'step-text';
    box.style.left = text.x * 100 + '%';
    box.style.top = text.y * 100 + '%';
    if (!stepsOpen) {
      box.innerHTML = '<span></span>';
    } else {
      box.innerHTML = '<button class="move" title="Move this text" onpointerdown="dragStepText(event, ' + i + ')">✥</button>' +
        '<span contenteditable="true" oninput="typeStepText(' + i + ', this)"></span>' +
        '<button class="step-delete" title="Delete this text" onclick="deleteStepText(' + i + ')">×</button>';
    }
    box.querySelector('span').innerText = text.text;   // typed text: never HTML
    holder.appendChild(box);
  });
}

function typeStepText(i, span) {
  projectSteps()[openStep].texts[i].text = span.innerText;
  saveProject();
}

function deleteStepText(i) {
  projectSteps()[openStep].texts.splice(i, 1);
  saveProject();
  showStepTexts();
}

// Moving a text: it follows the pointer until the button is let go. It keeps the place where
// it was taken, from its middle (dx, dy), so that it does not jump.
function dragStepText(event, i) {
  event.preventDefault();
  var box = event.target.parentNode;
  var text = projectSteps()[openStep].texts[i];
  var dx = text.x * window.innerWidth - event.clientX;
  var dy = text.y * window.innerHeight - event.clientY;
  function follow(move) {
    text.x = Math.max(0, Math.min(1, (move.clientX + dx) / window.innerWidth));
    text.y = Math.max(0, Math.min(1, (move.clientY + dy) / window.innerHeight));
    box.style.left = text.x * 100 + '%';
    box.style.top = text.y * 100 + '%';
  }
  function stop() {
    window.removeEventListener('pointermove', follow);
    window.removeEventListener('pointerup', stop);
    saveProject();
  }
  window.addEventListener('pointermove', follow);
  window.addEventListener('pointerup', stop);
}

// The open step follows the map: after each move, and after the layer changed
map.on('moveend', keepStep);
map.on('style.load', keepStep);

// ---------------------------------------------------------------------------
// While a session is recorded
// ---------------------------------------------------------------------------

// Run started (see workshop.js): a project with steps gets a button for each at the top of
// the page, and its first step shows
function startSteps() {
  closeSteps();
  var bar = document.getElementById('step-bar');
  bar.innerHTML = '';
  projectSteps().forEach(function (step, i) {
    var button = document.createElement('button');
    button.textContent = 'S' + (i + 1) + (step.name ? ' · ' + step.name : '');
    button.onclick = function () { runStep(i); };
    bar.appendChild(button);
  });
  if (projectSteps().length === 0) return;
  bar.hidden = false;
  runStep(0);
}

// A step button: the map shows that step (its layer, its view, its texts), with only what was
// drawn in it. What is drawn now belongs to it.
function runStep(i) {
  var step = projectSteps()[i];
  stepNow = i + 1;
  if (step.layer !== layerName && styles[step.layer]) showLayer(step.layer);
  map.jumpTo({ center: step.view.center, zoom: step.view.zoom, bearing: step.view.bearing });
  var buttons = document.querySelectorAll('#step-bar button');
  for (var k = 0; k < buttons.length; k++) buttons[k].classList.toggle('chosen', k === i);
  showStepTexts();
  showDrawings();
}

// Run stopped: no step is on the map any more (workshop.js then shows all the drawings)
function stopSteps() {
  stepNow = 0;
  document.getElementById('step-bar').hidden = true;
  showStepTexts();
}
