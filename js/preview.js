/* ============================================================================
 * preview.js — Vista previa OLED 128 × 64
 * ----------------------------------------------------------------------------
 * Representación exacta de la pantalla SSD1306: 128 × 64 píxeles,
 * fondo negro, píxeles encendidos en blanco. Muestra la animación
 * seleccionada en tiempo real, permite arrastrar piezas para moverlas
 * y marca en rojo las que salen del área visible.
 * ========================================================================== */
(function (global) {
  'use strict';

  var U = global.OLEDUtils;

  var Preview = {
    showGrid: false,
    _drag: null // { trackIndex, offX, offY }
  };

  Preview._canvas = function () { return document.getElementById('oled-canvas'); };

  /** Píxel OLED bajo el evento del ratón (0..127, 0..63). */
  Preview._pointFromEvent = function (e) {
    var canvas = Preview._canvas();
    if (!canvas) return null;
    var rect = canvas.getBoundingClientRect();
    var x = Math.floor((e.clientX - rect.left) * 128 / rect.width);
    var y = Math.floor((e.clientY - rect.top) * 64 / rect.height);
    return { x: x, y: y };
  };

  /** Fotograma visible de una pista en el tiempo t (ms) o null si no está activa. */
  Preview._frameForTrack = function (track, t) {
    if (t < track.start || t >= track.end) return null;
    var piece = Store.getPiece(track.pieceId);
    if (!piece) return null;
    var total = U.pieceDuration(piece);
    if (total <= 0) return null;
    var lt = t - track.start;
    if (track.loop) lt = lt % total;
    else if (lt >= total) lt = total - 1;
    var idx = U.frameIndexAt(piece, lt);
    if (idx < 0) return null;
    return { piece: piece, rows: piece.frames[idx].rows };
  };

  Preview.render = function (timeMs) {
    var canvas = Preview._canvas();
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var anim = Store.getCurrentAnimation();
    var t = (typeof timeMs === 'number') ? timeMs : Store.play.time;

    var nameEl = document.getElementById('oled-anim-name');
    if (nameEl) nameEl.textContent = anim ? anim.name : '—';
    var timeEl = document.getElementById('oled-time');
    if (timeEl) timeEl.textContent = anim ? Math.round(t) + ' ms' : '';

    if (!ctx) return; // jsdom u otros entornos sin canvas 2D
    canvas.width = 128;
    canvas.height = 64;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 128, 64);

    if (!anim) { Preview._renderWarnings([]); return; }

    var warnings = [];
    var tracks = anim.tracks.slice().sort(function (a, b) { return a.z - b.z; });

    tracks.forEach(function (track) {
      var fr = Preview._frameForTrack(track, t);
      if (!fr) return;
      var piece = fr.piece;
      var scale = Math.max(1, Math.min(4, parseInt(track.scale, 10) || 1));
      var displayW = piece.w * scale;
      var displayH = piece.h * scale;
      var rows = fr.rows;
      if (track.flipH) rows = U.flipH(rows);
      if (track.flipV) rows = U.flipV(rows);

      ctx.fillStyle = '#ffffff';
      for (var y = 0; y < piece.h; y++) {
        for (var x = 0; x < piece.w; x++) {
          if (rows[y][x] === '1') {
            var px = track.x + x * scale, py = track.y + y * scale;
            ctx.fillRect(px, py, scale, scale);
          }
        }
      }

      // Detección de fuera de pantalla.
      var out = [];
      if (track.x < 0) out.push('izquierda ' + (-track.x) + ' px');
      if (track.y < 0) out.push('arriba ' + (-track.y) + ' px');
      if (track.x + displayW > 128) out.push('derecha ' + (track.x + displayW - 128) + ' px');
      if (track.y + displayH > 64) out.push('abajo ' + (track.y + displayH - 64) + ' px');
      if (out.length) {
        warnings.push({ name: piece.name, out: out });
        // Contorno rojo discontinuo alrededor de la pieza.
        ctx.strokeStyle = '#ff4444';
        ctx.setLineDash([3, 2]);
        ctx.lineWidth = 1;
        ctx.strokeRect(track.x + 0.5, track.y + 0.5, displayW - 1, displayH - 1);
        ctx.setLineDash([]);
      }
    });

    // Rejilla de píxeles (opcional).
    if (Preview.showGrid) {
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var gx = 0; gx <= 128; gx += 8) { ctx.moveTo(gx + 0.5, 0); ctx.lineTo(gx + 0.5, 64); }
      for (var gy = 0; gy <= 64; gy += 8) { ctx.moveTo(0, gy + 0.5); ctx.lineTo(128, gy + 0.5); }
      ctx.stroke();
    }

    // Contorno de la pista seleccionada (para ver cuál se está moviendo).
    var sel = anim.tracks[Store.ui.trackIndex];
    if (sel) {
      var sp = Store.getPiece(sel.pieceId);
      if (sp) {
        ctx.strokeStyle = '#4da3ff';
        ctx.setLineDash([4, 2]);
        ctx.lineWidth = 1;
        var selectedScale = Math.max(1, Math.min(4, parseInt(sel.scale, 10) || 1));
        ctx.strokeRect(sel.x + 0.5, sel.y + 0.5, sp.w * selectedScale - 1, sp.h * selectedScale - 1);
        ctx.setLineDash([]);
      }
    }

    Preview._renderWarnings(warnings);
  };

  Preview._renderWarnings = function (warnings) {
    var el = document.getElementById('oled-warnings');
    if (!el) return;
    if (!warnings.length) {
      el.innerHTML = '<span class="ok">✓ Todo dentro de la pantalla</span>';
      return;
    }
    var html = '<span class="warn">⚠ ' + warnings.length + ' pieza(s) fuera de la pantalla:</span><ul>';
    warnings.forEach(function (w) {
      html += '<li><strong>' + escapeHtml(w.name) + '</strong> sale por ' + escapeHtml(w.out.join(', ')) + '</li>';
    });
    html += '</ul>';
    el.innerHTML = html;
  };

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---- Arrastrar piezas dentro de la vista previa ------------------------ */

  Preview._onPointerDown = function (e) {
    var anim = Store.getCurrentAnimation();
    if (!anim) return;
    var pt = Preview._pointFromEvent(e);
    if (!pt) return;
    // La pista de mayor z que contenga el punto.
    var order = anim.tracks.map(function (t, i) { return { t: t, i: i }; })
      .sort(function (a, b) { return b.t.z - a.t.z; });
    for (var k = 0; k < order.length; k++) {
      var track = order[k].t;
      var piece = Store.getPiece(track.pieceId);
      if (!piece) continue;
      var scale = Math.max(1, Math.min(4, parseInt(track.scale, 10) || 1));
      if (pt.x >= track.x && pt.x < track.x + piece.w * scale &&
          pt.y >= track.y && pt.y < track.y + piece.h * scale) {
        Store.ui.trackIndex = order[k].i;
        Preview._drag = { trackIndex: order[k].i, offX: pt.x - track.x, offY: pt.y - track.y };
        var _cv = Preview._canvas();
        if (_cv && _cv.setPointerCapture) {
          try { _cv.setPointerCapture(e.pointerId); } catch (err) { /* jsdom */ }
        }
        Timeline.render();
        e.preventDefault();
        return;
      }
    }
    // Clic en vacío: deselecciona la pista.
    Store.ui.trackIndex = -1;
    Timeline.render();
  };

  Preview._onPointerMove = function (e) {
    if (!Preview._drag) return;
    var anim = Store.getCurrentAnimation();
    if (!anim) return;
    var track = anim.tracks[Preview._drag.trackIndex];
    if (!track) return;
    var pt = Preview._pointFromEvent(e);
    if (!pt) return;
    var piece = Store.getPiece(track.pieceId);
    var scale = Math.max(1, Math.min(4, parseInt(track.scale, 10) || 1));
    track.x = Math.round(pt.x - Preview._drag.offX);
    track.y = Math.round(pt.y - Preview._drag.offY);
    // Se permite salir de la pantalla (para que el aviso funcione),
    // pero se limita a un margen razonable.
    track.x = Math.max(-(piece ? piece.w * scale : 0), Math.min(127, track.x));
    track.y = Math.max(-(piece ? piece.h * scale : 0), Math.min(63, track.y));
    Preview.render(Store.play.time);
    Timeline.renderTrackProps();
  };

  Preview._onPointerUp = function () {
    if (!Preview._drag) return;
    Preview._drag = null;
    Store.scheduleSave();
    Timeline.render();
  };

  Preview.init = function () {
    var canvas = Preview._canvas();
    if (!canvas) return;
    canvas.addEventListener('pointerdown', Preview._onPointerDown);
    canvas.addEventListener('pointermove', Preview._onPointerMove);
    canvas.addEventListener('pointerup', Preview._onPointerUp);
    canvas.addEventListener('pointercancel', Preview._onPointerUp);
  };

  global.Preview = Preview;
})(typeof window !== 'undefined' ? window : globalThis);
