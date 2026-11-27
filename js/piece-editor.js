/* ============================================================================
 * piece-editor.js — Editor de piezas por píxeles
 * ----------------------------------------------------------------------------
 * Herramientas: lápiz, borrador, relleno, selección (mover / Supr / Esc).
 * Zoom con botones y rueda. Fotogramas con duración y previsualización
 * en bucle. Deshacer/rehacer con Ctrl+Z / Ctrl+Y.
 * ========================================================================== */
(function (global) {
  'use strict';

  var U = global.OLEDUtils;
  var ZOOMS = [4, 6, 8, 10, 12, 16, 20, 24, 32];

  var PieceEditor = {
    _drawing: false,
    _strokeStarted: false,
    _lastCell: null,
    _sel: null,          // { x, y, w, h, rows, moved, origX, origY }
    _selDrag: null,      // { dx, dy } desplazamiento del ratón dentro de la selección
    _selRect: null,      // rectángulo en curso { x0, y0, x1, y1 }
    _playStart: 0,
    _raf: 0
  };

  /* ---- Utilidades de lienzo ---------------------------------------------- */

  PieceEditor._canvas = function () { return document.getElementById('piece-canvas'); };

  PieceEditor._ctx = function () {
    var c = PieceEditor._canvas();
    if (!c) return null;
    return c.getContext('2d');
  };

  /** Píxel (celda) bajo el evento del ratón. */
  PieceEditor._cellFromEvent = function (e) {
    var piece = Store.getCurrentPiece();
    if (!piece) return null;
    var rect = PieceEditor._canvas().getBoundingClientRect();
    var x = Math.floor((e.clientX - rect.left) / Store.ui.zoom);
    var y = Math.floor((e.clientY - rect.top) / Store.ui.zoom);
    if (x < 0 || y < 0 || x >= piece.w || y >= piece.h) return null;
    return { x: x, y: y };
  };

  /** Fotograma que se está mostrando (el seleccionado, o el de la
   *  previsualización en bucle si está sonando). */
  PieceEditor._visibleFrameIndex = function () {
    var piece = Store.getCurrentPiece();
    if (!piece) return -1;
    if (Store.ui.piecePlaying) {
      var total = U.pieceDuration(piece);
      if (total <= 0) return Store.ui.frameIndex;
      var t = (performance.now() - PieceEditor._playStart) % total;
      return U.frameIndexAt(piece, t);
    }
    return Store.ui.frameIndex;
  };

  /* ---- Dibujo ------------------------------------------------------------ */

  PieceEditor.renderCanvas = function () {
    var canvas = PieceEditor._canvas();
    var piece = Store.getCurrentPiece();
    if (!canvas) return;
    var ctx = PieceEditor._ctx();
    if (!ctx) return; // jsdom u otros entornos sin canvas 2D
    if (!piece) {
      canvas.width = 320; canvas.height = 200;
      ctx.fillStyle = '#111'; ctx.fillRect(0, 0, 320, 200);
      ctx.fillStyle = '#888'; ctx.font = '14px sans-serif';
      ctx.fillText('No hay piezas. Crea una en la biblioteca.', 20, 100);
      return;
    }
    var z = Store.ui.zoom;
    canvas.width = piece.w * z;
    canvas.height = piece.h * z;
    ctx.fillStyle = '#0b0b0b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    var fi = PieceEditor._visibleFrameIndex();
    var rows = (fi >= 0 && piece.frames[fi]) ? piece.frames[fi].rows : U.emptyRows(piece.w, piece.h);

    // Píxeles encendidos
    ctx.fillStyle = '#f2f7ff';
    for (var y = 0; y < piece.h; y++) {
      for (var x = 0; x < piece.w; x++) {
        if (rows[y][x] === '1') ctx.fillRect(x * z + 1, y * z + 1, z - 2, z - 2);
      }
    }

    // Rejilla
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var gx = 0; gx <= piece.w; gx++) { ctx.moveTo(gx * z + 0.5, 0); ctx.lineTo(gx * z + 0.5, canvas.height); }
    for (var gy = 0; gy <= piece.h; gy++) { ctx.moveTo(0, gy * z + 0.5); ctx.lineTo(canvas.width, gy * z + 0.5); }
    ctx.stroke();

    // Selección: fantasma + contorno
    var sel = PieceEditor._sel;
    if (sel) {
      if (sel.moved) {
        ctx.fillStyle = 'rgba(120,180,255,0.55)';
        for (var sy = 0; sy < sel.h; sy++) {
          for (var sx = 0; sx < sel.w; sx++) {
            if (sel.rows[sy] && sel.rows[sy][sx] === '1') {
              ctx.fillRect((sel.x + sx) * z + 1, (sel.y + sy) * z + 1, z - 2, z - 2);
            }
          }
        }
      }
      ctx.strokeStyle = '#4da3ff';
      ctx.setLineDash([5, 3]);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sel.x * z + 0.5, sel.y * z + 0.5, sel.w * z, sel.h * z);
      ctx.setLineDash([]);
    }
    // Rectángulo de selección en curso
    if (PieceEditor._selRect) {
      var r = PieceEditor._selRect;
      var x0 = Math.min(r.x0, r.x1), y0 = Math.min(r.y0, r.y1);
      var x1 = Math.max(r.x0, r.x1), y1 = Math.max(r.y0, r.y1);
      ctx.strokeStyle = '#4da3ff';
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(x0 * z + 0.5, y0 * z + 0.5, (x1 - x0 + 1) * z, (y1 - y0 + 1) * z);
      ctx.setLineDash([]);
    }
  };

  /* ---- Tira de fotogramas ------------------------------------------------- */

  PieceEditor.renderFrames = function () {
    var strip = document.getElementById('frame-strip');
    if (!strip) return;
    var piece = Store.getCurrentPiece();
    strip.innerHTML = '';
    if (!piece) {
      strip.innerHTML = '<div class="frame-empty">Sin pieza seleccionada</div>';
      return;
    }
    piece.frames.forEach(function (frame, i) {
      var card = document.createElement('div');
      card.className = 'frame-card' + (i === Store.ui.frameIndex ? ' active' : '');
      var thumb = document.createElement('canvas');
      thumb.width = piece.w; thumb.height = piece.h;
      thumb.className = 'frame-thumb';
      var tctx = thumb.getContext('2d');
      if (tctx) {
        tctx.fillStyle = '#000'; tctx.fillRect(0, 0, piece.w, piece.h);
        tctx.fillStyle = '#fff';
        for (var y = 0; y < piece.h; y++)
          for (var x = 0; x < piece.w; x++)
            if (frame.rows[y][x] === '1') tctx.fillRect(x, y, 1, 1);
      }
      thumb.title = 'Fotograma ' + (i + 1);
      thumb.addEventListener('click', function () {
        Store.ui.frameIndex = i;
        PieceEditor.renderCanvas();
        PieceEditor.renderFrames();
      });
      var dur = document.createElement('input');
      dur.type = 'number';
      dur.min = 10; dur.step = 10;
      dur.value = frame.duration;
      dur.title = 'Duración del fotograma (ms)';
      dur.className = 'frame-duration';
      dur.addEventListener('change', function () {
        Store.setFrameDuration(piece.id, i, parseInt(dur.value, 10));
        PieceEditor.renderFrames();
      });
      var lbl = document.createElement('span');
      lbl.className = 'frame-label';
      lbl.textContent = 'ms';
      card.appendChild(thumb);
      card.appendChild(dur);
      card.appendChild(lbl);
      strip.appendChild(card);
    });
    var playBtn = document.getElementById('btn-piece-play');
    if (playBtn) playBtn.textContent = Store.ui.piecePlaying ? '⏸ Pausa' : '▶ Reproducir pieza';
  };

  /* ---- Propiedades de la pieza ------------------------------------------- */

  PieceEditor.renderProps = function () {
    var piece = Store.getCurrentPiece();
    var nameEl = document.getElementById('piece-name');
    var wEl = document.getElementById('piece-w');
    var hEl = document.getElementById('piece-h');
    var zoomEl = document.getElementById('zoom-label');
    if (zoomEl) zoomEl.textContent = Store.ui.zoom + '×';
    if (!piece) {
      if (nameEl) nameEl.value = '';
      if (wEl) wEl.value = '';
      if (hEl) hEl.value = '';
      return;
    }
    if (nameEl && document.activeElement !== nameEl) nameEl.value = piece.name;
    if (wEl && document.activeElement !== wEl) wEl.value = piece.w;
    if (hEl && document.activeElement !== hEl) hEl.value = piece.h;
    var loopEl = document.getElementById('piece-loop');
    if (loopEl) loopEl.checked = !!piece.loop;
  };

  PieceEditor.render = function () {
    PieceEditor.renderCanvas();
    PieceEditor.renderFrames();
    PieceEditor.renderProps();
  };

  /* ---- Pintado ------------------------------------------------------------ */

  PieceEditor._paintCell = function (cell, value) {
    var piece = Store.getCurrentPiece();
    if (!piece || !cell) return;
    var frame = piece.frames[Store.ui.frameIndex];
    if (!frame) return;
    frame.rows = U.setPixel(frame.rows, cell.x, cell.y, value);
  };

  /** Pinta una línea de celdas (para no dejar huecos al arrastrar rápido). */
  PieceEditor._paintLine = function (a, b, value) {
    if (!a || !b) return;
    var dx = b.x - a.x, dy = b.y - a.y;
    var steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
    for (var i = 0; i <= steps; i++) {
      PieceEditor._paintCell({
        x: Math.round(a.x + dx * i / steps),
        y: Math.round(a.y + dy * i / steps)
      }, value);
    }
  };

  PieceEditor._cutSelection = function () {
    // Borra el área de la selección del fotograma (al empezar a moverla).
    var piece = Store.getCurrentPiece();
    var sel = PieceEditor._sel;
    if (!piece || !sel || sel.moved) return;
    var frame = piece.frames[Store.ui.frameIndex];
    for (var y = 0; y < sel.h; y++)
      for (var x = 0; x < sel.w; x++)
        frame.rows = U.setPixel(frame.rows, sel.x + x, sel.y + y, false);
    sel.moved = true;
    sel.origX = sel.x;
    sel.origY = sel.y;
  };

  PieceEditor._pasteSelection = function () {
    var piece = Store.getCurrentPiece();
    var sel = PieceEditor._sel;
    if (!piece || !sel) return;
    var frame = piece.frames[Store.ui.frameIndex];
    for (var y = 0; y < sel.h; y++) {
      for (var x = 0; x < sel.w; x++) {
        if (sel.rows[y] && sel.rows[y][x] === '1') {
          frame.rows = U.setPixel(frame.rows, sel.x + x, sel.y + y, true);
        }
      }
    }
    PieceEditor._sel = null;
  };

  PieceEditor._clearSelectionArea = function () {
    var piece = Store.getCurrentPiece();
    var sel = PieceEditor._sel;
    if (!piece || !sel) return;
    Store.pushHistory(piece);
    var frame = piece.frames[Store.ui.frameIndex];
    for (var y = 0; y < sel.h; y++)
      for (var x = 0; x < sel.w; x++)
        frame.rows = U.setPixel(frame.rows, sel.x + x, sel.y + y, false);
    PieceEditor._sel = null;
    Store.scheduleSave();
    PieceEditor.renderCanvas();
  };

  PieceEditor.cancelSelection = function () {
    if (!PieceEditor._sel) return;
    if (PieceEditor._sel.moved) {
      // Vuelve a pegar en su sitio original.
      PieceEditor._sel.x = PieceEditor._sel.origX;
      PieceEditor._sel.y = PieceEditor._sel.origY;
    }
    PieceEditor._pasteSelection();
    PieceEditor.renderCanvas();
  };

  /* ---- Eventos del ratón --------------------------------------------------- */

  PieceEditor._onPointerDown = function (e) {
    var piece = Store.getCurrentPiece();
    if (!piece) return;
    var cell = PieceEditor._cellFromEvent(e);
    if (!cell) return;
    e.preventDefault();
    var _cv = PieceEditor._canvas();
    if (_cv && _cv.setPointerCapture) {
      try { _cv.setPointerCapture(e.pointerId); } catch (err) { /* jsdom */ }
    }
    PieceEditor._drawing = true;
    PieceEditor._strokeStarted = false;
    PieceEditor._lastCell = cell;

    if (Store.ui.tool === 'pencil' || Store.ui.tool === 'eraser') {
      Store.pushHistory(piece);
      PieceEditor._strokeStarted = true;
      PieceEditor._paintCell(cell, Store.ui.tool === 'pencil');
      PieceEditor.renderCanvas();
    } else if (Store.ui.tool === 'fill') {
      Store.pushHistory(piece);
      var frame = piece.frames[Store.ui.frameIndex];
      frame.rows = U.floodFill(frame.rows, cell.x, cell.y, piece.w, piece.h);
      Store.scheduleSave();
      PieceEditor.renderCanvas();
      PieceEditor._drawing = false;
    } else if (Store.ui.tool === 'select') {
      var sel = PieceEditor._sel;
      if (sel && cell.x >= sel.x && cell.x < sel.x + sel.w &&
          cell.y >= sel.y && cell.y < sel.y + sel.h) {
        // Arrastrar la selección existente.
        PieceEditor._selDrag = { dx: cell.x - sel.x, dy: cell.y - sel.y };
        if (!sel.moved) {
          Store.pushHistory(piece);
          PieceEditor._cutSelection();
        }
      } else {
        // Empezar un rectángulo nuevo. Si había una selección movida,
        // se fija primero en su posición actual para no perder píxeles.
        if (sel && sel.moved) PieceEditor._pasteSelection();
        PieceEditor._sel = null;
        PieceEditor._selRect = { x0: cell.x, y0: cell.y, x1: cell.x, y1: cell.y };
      }
      PieceEditor.renderCanvas();
    }
  };

  PieceEditor._onPointerMove = function (e) {
    if (!PieceEditor._drawing) return;
    var piece = Store.getCurrentPiece();
    if (!piece) return;
    var cell = PieceEditor._cellFromEvent(e);

    if (Store.ui.tool === 'pencil' || Store.ui.tool === 'eraser') {
      if (!cell) return;
      if (!PieceEditor._strokeStarted) { Store.pushHistory(piece); PieceEditor._strokeStarted = true; }
      PieceEditor._paintLine(PieceEditor._lastCell, cell, Store.ui.tool === 'pencil');
      PieceEditor._lastCell = cell;
      PieceEditor.renderCanvas();
    } else if (Store.ui.tool === 'select') {
      if (PieceEditor._selDrag && PieceEditor._sel) {
        if (!cell) return;
        var sel = PieceEditor._sel;
        sel.x = Math.max(0, Math.min(piece.w - sel.w, cell.x - PieceEditor._selDrag.dx));
        sel.y = Math.max(0, Math.min(piece.h - sel.h, cell.y - PieceEditor._selDrag.dy));
        PieceEditor.renderCanvas();
      } else if (PieceEditor._selRect && cell) {
        PieceEditor._selRect.x1 = cell.x;
        PieceEditor._selRect.y1 = cell.y;
        PieceEditor.renderCanvas();
      }
    }
  };

  PieceEditor._onPointerUp = function () {
    if (!PieceEditor._drawing) return;
    PieceEditor._drawing = false;
    var piece = Store.getCurrentPiece();
    if (Store.ui.tool === 'pencil' || Store.ui.tool === 'eraser') {
      Store.scheduleSave();
      PieceEditor.renderFrames();
    } else if (Store.ui.tool === 'select') {
      if (PieceEditor._selDrag && PieceEditor._sel) {
        PieceEditor._selDrag = null;
        PieceEditor._pasteSelection();
        Store.scheduleSave();
        PieceEditor.renderCanvas();
        PieceEditor.renderFrames();
      } else if (PieceEditor._selRect) {
        var r = PieceEditor._selRect;
        PieceEditor._selRect = null;
        var x0 = Math.min(r.x0, r.x1), y0 = Math.min(r.y0, r.y1);
        var x1 = Math.max(r.x0, r.x1), y1 = Math.max(r.y0, r.y1);
        if (x1 - x0 >= 0 && y1 - y0 >= 0 && piece) {
          var frame = piece.frames[Store.ui.frameIndex];
          var rows = [];
          for (var y = y0; y <= y1; y++) rows.push(frame.rows[y].substring(x0, x1 + 1));
          PieceEditor._sel = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, rows: rows, moved: false, origX: x0, origY: y0 };
        }
        PieceEditor.renderCanvas();
      }
    }
    PieceEditor._lastCell = null;
  };

  /* ---- Zoom ---------------------------------------------------------------- */

  PieceEditor.setZoom = function (z) {
    Store.ui.zoom = Math.max(ZOOMS[0], Math.min(ZOOMS[ZOOMS.length - 1], z));
    PieceEditor.renderCanvas();
    PieceEditor.renderProps();
  };

  PieceEditor.zoomStep = function (dir) {
    var i = ZOOMS.indexOf(Store.ui.zoom);
    if (i < 0) i = ZOOMS.indexOf(16);
    PieceEditor.setZoom(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i + dir))]);
  };

  /* ---- Reproducción de la pieza ------------------------------------------- */

  PieceEditor._tick = function () {
    if (!Store.ui.piecePlaying) return;
    PieceEditor.renderCanvas();
    PieceEditor._raf = requestAnimationFrame(PieceEditor._tick);
  };

  PieceEditor.togglePlay = function () {
    Store.ui.piecePlaying = !Store.ui.piecePlaying;
    if (Store.ui.piecePlaying) {
      PieceEditor._playStart = performance.now();
      PieceEditor._raf = requestAnimationFrame(PieceEditor._tick);
    } else {
      cancelAnimationFrame(PieceEditor._raf);
      PieceEditor.renderCanvas();
    }
    PieceEditor.renderFrames();
  };

  /* ---- Acciones de pieza ---------------------------------------------------- */

  /** Reflejar: crea una instancia vinculada reflejada en la animación actual
   *  (la pieza NO se duplica: la pista usa la misma pieza con flipH/flipV). */
  PieceEditor.mirrorToAnimation = function (dir) {
    var piece = Store.getCurrentPiece();
    if (!piece) return;
    var anim = Store.getCurrentAnimation();
    if (!anim) anim = Store.addAnimation('Nueva animación');
    var opts = {};
    if (dir === 'h') opts.flipH = true;
    if (dir === 'v') opts.flipV = true;
    // Coloca la copia reflejada a la derecha (H) o abajo (V) de la original.
    var orig = anim.tracks.find(function (t) { return t.pieceId === piece.id && !t.flipH && !t.flipV; });
    if (orig) {
      if (dir === 'h') { opts.x = orig.x + piece.w + 8; opts.y = orig.y; }
      if (dir === 'v') { opts.x = orig.x; opts.y = orig.y + piece.h + 8; }
    }
    Store.addTrack(anim.id, piece.id, opts);
    if (typeof Timeline !== 'undefined') Timeline.render();
    if (typeof Preview !== 'undefined') Preview.render(Store.play.time);
  };

  PieceEditor.addToAnimation = function () {
    var piece = Store.getCurrentPiece();
    if (!piece) return;
    var anim = Store.getCurrentAnimation();
    if (!anim) anim = Store.addAnimation('Nueva animación');
    Store.addTrack(anim.id, piece.id, {});
    if (typeof Timeline !== 'undefined') Timeline.render();
    if (typeof Preview !== 'undefined') Preview.render(Store.play.time);
  };

  /* ---- Inicialización ------------------------------------------------------- */

  PieceEditor.init = function () {
    var canvas = PieceEditor._canvas();
    if (canvas) {
      canvas.addEventListener('pointerdown', PieceEditor._onPointerDown);
      canvas.addEventListener('pointermove', PieceEditor._onPointerMove);
      canvas.addEventListener('pointerup', PieceEditor._onPointerUp);
      canvas.addEventListener('pointercancel', PieceEditor._onPointerUp);
      canvas.addEventListener('wheel', function (e) {
        e.preventDefault();
        PieceEditor.zoomStep(e.deltaY > 0 ? -1 : 1);
      }, { passive: false });
      canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }
    document.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault(); Store.undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault(); Store.redo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (PieceEditor._sel) { e.preventDefault(); PieceEditor._clearSelectionArea(); }
      } else if (e.key === 'Escape') {
        if (PieceEditor._sel || PieceEditor._selRect) { PieceEditor._selRect = null; PieceEditor.cancelSelection(); }
      }
    });
  };

  global.PieceEditor = PieceEditor;
})(typeof window !== 'undefined' ? window : globalThis);
