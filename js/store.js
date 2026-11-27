/* ============================================================================
 * store.js — Estado global del proyecto, persistencia y deshacer/rehacer
 * ----------------------------------------------------------------------------
 * - Guarda los proyectos en localStorage (autoguardado con indicador).
 * - Gestiona proyectos (crear / renombrar / duplicar / eliminar / cambiar).
 * - Historial de deshacer/rehacer para la edición de piezas.
 * - No toca el DOM salvo el indicador de guardado (lo actualiza App).
 * ========================================================================== */
(function (global) {
  'use strict';

  var U = global.OLEDUtils;
  var LS_PROJECTS = 'oled-animaciones.proyectos.v1';
  var LS_CURRENT = 'oled-animaciones.actual.v1';
  var HISTORY_MAX = 60;

  var Store = {
    /* Proyectos guardados: [{ id, name, data }] */
    projects: [],
    /* Proyecto activo (objeto del modelo de datos) */
    project: null,
    projectId: null,

    /* Estado de la interfaz */
    ui: {
      pieceId: null,      // pieza seleccionada en el editor
      frameIndex: 0,      // fotograma seleccionado
      animId: null,       // animación seleccionada
      trackIndex: -1,     // pista seleccionada (-1 = ninguna)
      tool: 'pencil',     // pencil | eraser | fill | select
      zoom: 16,           // píxeles por celda en el editor
      piecePlaying: false // previsualización en bucle de la pieza
    },

    /* Reproducción de la composición */
    play: {
      playing: false,
      time: 0,            // ms dentro de la animación actual
      lastTs: 0
    },

    _saveTimer: null,
    _listeners: [],
    _undo: [],
    _redo: []
  };

  /* ---- Pub/sub --------------------------------------------------------- */

  Store.subscribe = function (fn) { Store._listeners.push(fn); };
  Store.emit = function () {
    Store._listeners.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
  };

  /* ---- Persistencia ---------------------------------------------------- */

  function lsGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function lsSet(key, value) {
    try { window.localStorage.setItem(key, value); return true; } catch (e) { return false; }
  }

  /** Guarda todos los proyectos en localStorage ahora mismo. */
  Store.saveNow = function () {
    var ok = lsSet(LS_PROJECTS, JSON.stringify(Store.projects));
    if (Store.projectId) lsSet(LS_CURRENT, Store.projectId);
    if (typeof App !== 'undefined' && App.setSaveIndicator) {
      App.setSaveIndicator(ok ? 'saved' : 'error');
    }
    return ok;
  };

  /** Autoguardado con debounce (400 ms). */
  Store.scheduleSave = function () {
    if (typeof App !== 'undefined' && App.setSaveIndicator) App.setSaveIndicator('saving');
    clearTimeout(Store._saveTimer);
    Store._saveTimer = setTimeout(function () { Store.saveNow(); }, 400);
  };

  /** Carga los proyectos guardados. Si no hay ninguno, crea el de ejemplo. */
  Store.load = function () {
    Store.projects = [];
    try {
      var raw = lsGet(LS_PROJECTS);
      if (raw) {
        var list = JSON.parse(raw);
        if (Array.isArray(list)) Store.projects = list;
      }
    } catch (e) { console.warn('No se pudieron leer los proyectos guardados:', e); }

    if (!Store.projects.length) {
      var ejemplo = (typeof window !== 'undefined' && window.EJEMPLO_PROYECTO)
        ? JSON.parse(JSON.stringify(window.EJEMPLO_PROYECTO))
        : { version: 1, name: 'Mi proyecto', pieces: [], animations: [] };
      Store.projects.push({ id: U.uid('proyecto'), name: ejemplo.name, data: ejemplo });
    }
    var currentId = lsGet(LS_CURRENT);
    var found = Store.projects.find(function (p) { return p.id === currentId; });
    Store.switchProject(found ? found.id : Store.projects[0].id, true);
  };

  /* ---- Proyectos -------------------------------------------------------- */

  Store.currentEntry = function () {
    return Store.projects.find(function (p) { return p.id === Store.projectId; }) || null;
  };

  Store.switchProject = function (id, silent) {
    var entry = Store.projects.find(function (p) { return p.id === id; });
    if (!entry) return false;
    Store.projectId = entry.id;
    Store.project = entry.data;
    Store.ui.pieceId = entry.data.pieces.length ? entry.data.pieces[0].id : null;
    Store.ui.frameIndex = 0;
    Store.ui.animId = entry.data.animations.length ? entry.data.animations[0].id : null;
    Store.ui.trackIndex = -1;
    Store.play.playing = false;
    Store.play.time = 0;
    Store._undo = [];
    Store._redo = [];
    Store.saveNow();
    if (!silent) Store.emit();
    return true;
  };

  Store.newProject = function (name, data) {
    var entry = {
      id: U.uid('proyecto'),
      name: name || 'Proyecto sin nombre',
      data: data || { version: 1, name: name || 'Proyecto sin nombre', pieces: [], animations: [] }
    };
    entry.data.name = entry.name;
    Store.projects.push(entry);
    Store.switchProject(entry.id);
    Store.scheduleSave();
    return entry;
  };

  Store.renameProject = function (id, name) {
    var entry = Store.projects.find(function (p) { return p.id === id; });
    if (!entry || !name || !name.trim()) return false;
    entry.name = name.trim();
    entry.data.name = entry.name;
    Store.scheduleSave();
    Store.emit();
    return true;
  };

  Store.duplicateProject = function (id) {
    var entry = Store.projects.find(function (p) { return p.id === id; });
    if (!entry) return null;
    var copy = JSON.parse(JSON.stringify(entry.data));
    var dup = { id: U.uid('proyecto'), name: entry.name + ' (copia)', data: copy };
    dup.data.name = dup.name;
    Store.projects.push(dup);
    Store.switchProject(dup.id);
    Store.scheduleSave();
    return dup;
  };

  Store.deleteProject = function (id) {
    if (Store.projects.length <= 1) return false; // siempre queda al menos uno
    var idx = Store.projects.findIndex(function (p) { return p.id === id; });
    if (idx < 0) return false;
    Store.projects.splice(idx, 1);
    if (Store.projectId === id) Store.switchProject(Store.projects[0].id);
    else { Store.scheduleSave(); Store.emit(); }
    return true;
  };

  /* ---- Acceso al proyecto ---------------------------------------------- */

  Store.getPiece = function (id) {
    if (!Store.project) return null;
    return Store.project.pieces.find(function (p) { return p.id === id; }) || null;
  };
  Store.getCurrentPiece = function () { return Store.getPiece(Store.ui.pieceId); };
  Store.getAnimation = function (id) {
    if (!Store.project) return null;
    return Store.project.animations.find(function (a) { return a.id === id; }) || null;
  };
  Store.getCurrentAnimation = function () { return Store.getAnimation(Store.ui.animId); };

  /** ¿Cuántas pistas usan la pieza id? Devuelve { count, animations: [nombres] }. */
  Store.pieceUsage = function (pieceId) {
    var count = 0, names = [];
    Store.project.animations.forEach(function (a) {
      var n = a.tracks.filter(function (t) { return t.pieceId === pieceId; }).length;
      if (n > 0) { count += n; names.push(a.name + ' (' + n + ')'); }
    });
    return { count: count, animations: names };
  };

  /* ---- Piezas ----------------------------------------------------------- */

  Store.addPiece = function (name, w, h) {
    var piece = {
      id: U.uid('pieza'),
      name: name || 'Pieza nueva',
      w: w || 16, h: h || 16, loop: true,
      frames: [{ duration: 120, rows: U.emptyRows(w || 16, h || 16) }]
    };
    Store.project.pieces.push(piece);
    Store.ui.pieceId = piece.id;
    Store.ui.frameIndex = 0;
    Store.scheduleSave();
    Store.emit();
    return piece;
  };

  /** Duplica una pieza: copia independiente con nuevo id. */
  Store.duplicatePiece = function (id) {
    var src = Store.getPiece(id);
    if (!src) return null;
    var copy = JSON.parse(JSON.stringify(src));
    copy.id = U.uid('pieza');
    copy.name = src.name + ' (copia)';
    Store.project.pieces.push(copy);
    Store.ui.pieceId = copy.id;
    Store.ui.frameIndex = 0;
    Store.scheduleSave();
    Store.emit();
    return copy;
  };

  /** Elimina una pieza y las pistas que la usaban. Devuelve nº de pistas borradas. */
  Store.deletePiece = function (id) {
    var usage = Store.pieceUsage(id);
    Store.project.animations.forEach(function (a) {
      a.tracks = a.tracks.filter(function (t) { return t.pieceId !== id; });
    });
    Store.project.pieces = Store.project.pieces.filter(function (p) { return p.id !== id; });
    if (Store.ui.pieceId === id) {
      Store.ui.pieceId = Store.project.pieces.length ? Store.project.pieces[0].id : null;
      Store.ui.frameIndex = 0;
    }
    if (Store.ui.trackIndex >= 0) Store.ui.trackIndex = -1;
    Store.scheduleSave();
    Store.emit();
    return usage.count;
  };

  /** Cambia el tamaño de una pieza (recorta o expande con '0'). */
  Store.resizePiece = function (id, w, h) {
    var piece = Store.getPiece(id);
    if (!piece) return false;
    Store.pushHistory(piece);
    piece.frames.forEach(function (f) { f.rows = U.resizeRows(f.rows, w, h); });
    piece.w = w;
    piece.h = h;
    Store.scheduleSave();
    Store.emit();
    return true;
  };

  /** Recorta la pieza al contenido de todos sus fotogramas.
   *  Corrige x/y de las pistas para que la pieza no se mueva en pantalla. */
  Store.trimPiece = function (id) {
    var piece = Store.getPiece(id);
    if (!piece) return null;
    var result = U.trimFrames(piece.frames);
    if (!result.w || !result.h) return null; // pieza vacía: nada que recortar
    Store.pushHistory(piece);
    piece.frames = result.frames;
    piece.w = result.w;
    piece.h = result.h;
    Store.project.animations.forEach(function (a) {
      a.tracks.forEach(function (t) {
        if (t.pieceId === id) { t.x += result.dx; t.y += result.dy; }
      });
    });
    Store.scheduleSave();
    Store.emit();
    return result;
  };

  /* ---- Fotogramas -------------------------------------------------------- */

  Store.addFrame = function (pieceId) {
    var piece = Store.getPiece(pieceId);
    if (!piece) return null;
    Store.pushHistory(piece);
    var frame = { duration: 120, rows: U.emptyRows(piece.w, piece.h) };
    piece.frames.push(frame);
    Store.ui.frameIndex = piece.frames.length - 1;
    Store.scheduleSave();
    Store.emit();
    return frame;
  };

  Store.duplicateFrame = function (pieceId, index) {
    var piece = Store.getPiece(pieceId);
    if (!piece || !piece.frames[index]) return null;
    Store.pushHistory(piece);
    var copy = JSON.parse(JSON.stringify(piece.frames[index]));
    piece.frames.splice(index + 1, 0, copy);
    Store.ui.frameIndex = index + 1;
    Store.scheduleSave();
    Store.emit();
    return copy;
  };

  Store.deleteFrame = function (pieceId, index) {
    var piece = Store.getPiece(pieceId);
    if (!piece || piece.frames.length <= 1) return false;
    Store.pushHistory(piece);
    piece.frames.splice(index, 1);
    if (Store.ui.frameIndex >= piece.frames.length) Store.ui.frameIndex = piece.frames.length - 1;
    Store.scheduleSave();
    Store.emit();
    return true;
  };

  Store.setFrameDuration = function (pieceId, index, ms) {
    var piece = Store.getPiece(pieceId);
    if (!piece || !piece.frames[index]) return false;
    piece.frames[index].duration = Math.max(10, Math.round(ms) || 120);
    Store.scheduleSave();
    return true;
  };

  /* ---- Animaciones ------------------------------------------------------- */

  Store.addAnimation = function (name) {
    var anim = {
      id: U.uid('anim'),
      name: name || 'Animación nueva',
      duration: 2000, loop: true,
      tracks: []
    };
    Store.project.animations.push(anim);
    Store.ui.animId = anim.id;
    Store.ui.trackIndex = -1;
    Store.play.time = 0;
    Store.scheduleSave();
    Store.emit();
    return anim;
  };

  Store.duplicateAnimation = function (id) {
    var src = Store.getAnimation(id);
    if (!src) return null;
    var copy = JSON.parse(JSON.stringify(src));
    copy.id = U.uid('anim');
    copy.name = src.name + ' (copia)';
    Store.project.animations.push(copy);
    Store.ui.animId = copy.id;
    Store.ui.trackIndex = -1;
    Store.scheduleSave();
    Store.emit();
    return copy;
  };

  Store.deleteAnimation = function (id) {
    Store.project.animations = Store.project.animations.filter(function (a) { return a.id !== id; });
    if (Store.ui.animId === id) {
      Store.ui.animId = Store.project.animations.length ? Store.project.animations[0].id : null;
      Store.ui.trackIndex = -1;
      Store.play.time = 0;
      Store.play.playing = false;
    }
    Store.scheduleSave();
    Store.emit();
  };

  Store.renameAnimation = function (id, name) {
    var anim = Store.getAnimation(id);
    if (!anim || !name || !name.trim()) return false;
    anim.name = name.trim();
    Store.scheduleSave();
    Store.emit();
    return true;
  };

  /* ---- Pistas ------------------------------------------------------------ */

  /** Añade una pista con la pieza indicada a la animación. */
  Store.addTrack = function (animId, pieceId, opts) {
    var anim = Store.getAnimation(animId);
    var piece = Store.getPiece(pieceId);
    if (!anim || !piece) return null;
    opts = opts || {};
    var maxZ = anim.tracks.reduce(function (m, t) { return Math.max(m, t.z); }, -1);
    var track = {
      pieceId: pieceId,
      x: (opts.x !== undefined) ? opts.x : Math.max(0, Math.round((128 - piece.w) / 2)),
      y: (opts.y !== undefined) ? opts.y : Math.max(0, Math.round((64 - piece.h) / 2)),
      z: maxZ + 1,
      flipH: !!opts.flipH,
      flipV: !!opts.flipV,
      linked: true,
      start: (opts.start !== undefined) ? opts.start : 0,
      end: (opts.end !== undefined) ? opts.end : anim.duration,
      loop: true
    };
    anim.tracks.push(track);
    Store.ui.trackIndex = anim.tracks.length - 1;
    Store.scheduleSave();
    Store.emit();
    return track;
  };

  Store.removeTrack = function (animId, index) {
    var anim = Store.getAnimation(animId);
    if (!anim || !anim.tracks[index]) return false;
    anim.tracks.splice(index, 1);
    if (Store.ui.trackIndex >= anim.tracks.length) Store.ui.trackIndex = anim.tracks.length - 1;
    Store.scheduleSave();
    Store.emit();
    return true;
  };

  /** Desvincula una pista: crea una copia independiente de la pieza con
   *  los píxeles actuales y la pista pasa a usar esa copia (linked=false). */
  Store.unlinkTrack = function (animId, index) {
    var anim = Store.getAnimation(animId);
    if (!anim || !anim.tracks[index]) return null;
    var track = anim.tracks[index];
    if (!track.linked) return null;
    var src = Store.getPiece(track.pieceId);
    if (!src) return null;
    var copy = JSON.parse(JSON.stringify(src));
    copy.id = U.uid('pieza');
    copy.name = src.name + ' (desvinculada)';
    Store.project.pieces.push(copy);
    track.pieceId = copy.id;
    track.linked = false;
    Store.scheduleSave();
    Store.emit();
    return copy;
  };

  Store.moveTrackZ = function (animId, index, dir) {
    var anim = Store.getAnimation(animId);
    if (!anim) return false;
    var sorted = anim.tracks.slice().sort(function (a, b) { return a.z - b.z; });
    var track = anim.tracks[index];
    var pos = sorted.indexOf(track);
    var other = sorted[pos + dir];
    if (!other) return false;
    var tmp = track.z;
    track.z = other.z;
    other.z = tmp;
    Store.scheduleSave();
    Store.emit();
    return true;
  };

  /* ---- Deshacer / rehacer (editor de piezas) ---------------------------- */

  Store.pushHistory = function (piece) {
    if (!piece) return;
    Store._undo.push({
      pieceId: piece.id,
      frames: U.cloneFrames(piece.frames),
      w: piece.w, h: piece.h
    });
    if (Store._undo.length > HISTORY_MAX) Store._undo.shift();
    Store._redo = [];
    if (typeof App !== 'undefined' && App.updateUndoButtons) App.updateUndoButtons();
  };

  Store.canUndo = function () { return Store._undo.length > 0; };
  Store.canRedo = function () { return Store._redo.length > 0; };

  Store._snapshot = function (piece) {
    return { pieceId: piece.id, frames: U.cloneFrames(piece.frames), w: piece.w, h: piece.h };
  };

  Store._applySnapshot = function (snap) {
    var piece = Store.getPiece(snap.pieceId);
    if (!piece) return false;
    piece.frames = U.cloneFrames(snap.frames);
    piece.w = snap.w;
    piece.h = snap.h;
    Store.ui.pieceId = piece.id;
    if (Store.ui.frameIndex >= piece.frames.length) Store.ui.frameIndex = piece.frames.length - 1;
    return true;
  };

  Store.undo = function () {
    var snap = Store._undo.pop();
    if (!snap) return false;
    var piece = Store.getPiece(snap.pieceId);
    if (!piece) return false;
    Store._redo.push(Store._snapshot(piece));
    Store._applySnapshot(snap);
    Store.scheduleSave();
    Store.emit();
    if (typeof App !== 'undefined' && App.updateUndoButtons) App.updateUndoButtons();
    return true;
  };

  Store.redo = function () {
    var snap = Store._redo.pop();
    if (!snap) return false;
    var piece = Store.getPiece(snap.pieceId);
    if (!piece) return false;
    Store._undo.push(Store._snapshot(piece));
    Store._applySnapshot(snap);
    Store.scheduleSave();
    Store.emit();
    if (typeof App !== 'undefined' && App.updateUndoButtons) App.updateUndoButtons();
    return true;
  };

  global.Store = Store;
})(typeof window !== 'undefined' ? window : globalThis);
