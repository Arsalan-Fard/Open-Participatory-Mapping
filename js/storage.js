// storage.js: what the page keeps in this browser, besides the projects.
//
// The projects are small texts, kept in localStorage. Pictures are too large for it, so they
// are kept in IndexedDB, the database of the browser, with the lists of photos of Digitize and
// the lists of sessions of Run (see project.js). Each thing kept has a name, its 'key', like
// 'sheet-1797767397626'. A picture is kept as a Blob (the bytes of a JPEG file); a list is kept
// as it is.
// The database answers later, not at once: so the functions take a function to call
// with the answer.

var database = null;   // the database, once it is open

// Opens the database (the very first time, it is made), then calls 'next' with it
function openDatabase(next) {
  if (database) {
    next(database);
    return;
  }

  var asking = indexedDB.open('open-participatory-mapping', 1);
  asking.onupgradeneeded = function () {
    asking.result.createObjectStore('kept');   // the first time: the place for everything
  };
  asking.onsuccess = function () {
    database = asking.result;
    next(database);
  };
}

// Keeps a thing under its key (a thing already kept under that key is replaced)
function keepInBrowser(key, thing) {
  openDatabase(function (db) {
    db.transaction('kept', 'readwrite').objectStore('kept').put(thing, key);
  });
}

// Finds the thing kept under a key, and gives it to 'done' (null if there is none)
function findInBrowser(key, done) {
  openDatabase(function (db) {
    var asking = db.transaction('kept').objectStore('kept').get(key);
    asking.onsuccess = function () {
      done(asking.result || null);
    };
  });
}

// Forgets the thing kept under a key
function forgetInBrowser(key) {
  openDatabase(function (db) {
    db.transaction('kept', 'readwrite').objectStore('kept').delete(key);
  });
}

