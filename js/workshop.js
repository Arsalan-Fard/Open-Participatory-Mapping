// workshop.js: the results of the open project, and Run. The results (see results.js) are
// what was drawn on the photos of its printed sheet (see digitize.js) and in its workshop
// sessions. Run starts a session, which is recorded: what the tools draw then is kept in it as
// it is drawn, and the project's own drawings stay on the map, locked. Meanwhile the bar hides,
// and shows when the mouse is over it. Stop ends the session, and its drawings join the
// results.
//
// The sessions of a project are kept in the database of the browser, under 'sessions-' and the
// key of the project. Each session is { name, start, end, drawings }: start and end are times,
// as text ('2026-12-20T14:05:00.000Z'). Each drawing has the time it was made: its 'item'.

var sessions = [];   // the sessions of the open project

// ---------------------------------------------------------------------------
// The results of the project
// ---------------------------------------------------------------------------

// Reads the sessions and the data of the open project (see data.js), and the photos of its
// printed sheet, then shows them as results
function loadResults() {
  var key = projects[current].key;
  var sheetName = printed ? printed.picture : null;
  findInBrowser('sessions-' + key, function (sessionList) {
    sessions = sessionList || [];
    findInBrowser('data-' + key, function (dataList) {
      dataSets = dataList || [];
      if (!sheetName) {
        photos = [];   // not printed yet: no photos
        gatherInputs();
        return;
      }
      findInBrowser('photos-' + sheetName, function (photoList) {
        photos = photoList || [];
        gatherInputs();
      });
    });
  });
}

// The results gather the photos first, then the sessions, but not the one being recorded (it
// is on the map already, as drawings), then the data
function gatherInputs() {
  inputs = [];
  for (var p = 0; p < photos.length; p++) {
    inputs.push({ name: photos[p].name, drawings: photos[p].drawings, shown: true, picture: photos[p].picture });
  }
  for (var s = 0; s < sessions.length; s++) {
    if (sessions[s] === recording) continue;
    inputs.push({ name: sessions[s].name, drawings: sessions[s].drawings, shown: true, session: sessions[s] });
  }
  for (var d = 0; d < dataSets.length; d++) {
    inputs.push({ name: dataSets[d].name, drawings: dataSets[d].drawings, shown: true, data: dataSets[d] });
  }
  showResults();
}

// ---------------------------------------------------------------------------
// Recording a session
// ---------------------------------------------------------------------------

var recording = null;   // the session being recorded, or null
var sessionTimer;

// The Run button: starts a session, or stops the one running
function switchRun() {
  if (recording) {
    stopRecording();
  } else {
    startRecording();
  }
}

// A new session, named with a number that no session of this project has yet. The tools draw
// into it, and the project's drawings are locked. It joins the list of sessions with its
// first drawing.
function startRecording() {
  var n = 1;
  while (sessions.some(function (session) { return session.name === 'Session ' + n; })) n++;

  recording = { name: 'Session ' + n, start: new Date().toISOString(), end: null, drawings: [] };
  lockedDrawings = projectDrawings;
  drawings = recording.drawings;
  pathStart = null;
  showDrawings();

  document.body.classList.add('running');   // the button shows Stop, the bar hides (see workshop.css)
  document.getElementById('run-word').textContent = 'Stop';
  showMessage('');   // no text covers the map while it runs

  // The steps of the project, as buttons at the top (see steps.js), and the tags on the table
  // (see pointers.js), if a camera is chosen and the display is defined (else Workshop pulses)
  startSteps();
  startTags();
}

// A change of the drawings while recording (see drawingsChanged in project.js). The session
// is kept half a second later: a pen line changes at each move of the mouse, it is kept once,
// at the end.
function sessionChanged() {
  recording.drawings = drawings;
  if (sessions.indexOf(recording) < 0) sessions.push(recording);
  clearTimeout(sessionTimer);
  sessionTimer = setTimeout(saveSessions, 500);
}

// Keeps the list of sessions of the open project. The session being recorded ends now, for now.
function saveSessions() {
  clearTimeout(sessionTimer);
  if (recording) recording.end = new Date().toISOString();
  keepInBrowser('sessions-' + projects[current].key, sessions);
}

// Ends the session being recorded: it is kept, and its drawings join the results. The tools
// draw on the project again. A session where nothing was drawn is forgotten.
function stopRecording() {
  if (!recording) return;
  stopTags();         // the pointers let go first: what they moved is asked again in the session
  var session = recording;
  saveSessions();
  recording = null;

  chooseTool(null);   // the tool is put away, so the next drawing is not added to the project by mistake
  lockedDrawings = [];
  drawings = projectDrawings;
  stopSteps();
  showDrawings();
  document.body.classList.remove('running');
  document.getElementById('run-word').textContent = 'Run';

  if (session.drawings.length === 0) {
    var at = sessions.indexOf(session);
    if (at >= 0) {
      sessions.splice(at, 1);   // all its drawings were erased
      saveSessions();
    }
    showMessage(session.name + ': nothing was drawn, so it was not kept.');
    return;
  }
  inputs.push({ name: session.name, drawings: session.drawings, shown: true, session: session });
  showResults();
  showMessage(session.name + ' was kept: it is now in Data.');
}

// The trash can of a session, in the Data menu: the popup asks first
function askDeleteSession(i) {
  askDelete('Delete this session?',
            inputs[i].name + ' and its drawings will be removed. This cannot be undone.',
            function () { deleteSession(i); });
}

// The session is forgotten
function deleteSession(i) {
  showMessage(inputs[i].name + ' was deleted.');
  sessions.splice(sessions.indexOf(inputs[i].session), 1);
  inputs.splice(i, 1);
  saveSessions();
  showResults();
}
