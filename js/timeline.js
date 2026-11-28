/* ============================================================================
 * timeline.js — Editor de animaciones y línea de tiempo
 * ----------------------------------------------------------------------------
 * Lista de animaciones, línea de tiempo visual común (escala en ms),
 * pistas con posición / z / reflejos / inicio-fin / bucle / vinculado,
 * y reproducción con requestAnimationFrame.
 * ========================================================================== */
(function (global) {
  'use strict';

  var Timeline = {
    _raf: 0,
    _drag: null // { trackIndex, mode: 'move'|'resize-l'|'resize-r', startX, origStart, origEnd, grabMs }
  };

  /* Ancho fijo de la columna de etiquetas (debe coincidir con el CSS). */
  var LABEL_W = 110;

  /* ---- Geometría ---------------------------------------------------------- */

  /** Pista de la regla (misma anchura que los carriles de las pistas). */
  Timeline._rulerTrack = function () {
    return document.getElementById('ruler-track');
  };

  /** Área de barras (sin la columna de etiquetas). */
  Timeline._barsArea = function () {
    return document.getElementById('timeline-bars');
  };

  Timeline.pxPerMs = function () {
    var anim = Store.getCurrentAnimation();
    var area = Timeline._rulerTrack();
    if (!anim || !area || !area.clientWidth) return 0.1;
    return area.clientWidth / anim.duration;
  };

  Timeline.msFromEvent = function (e) {
    var rect = Timeline._rulerTrack().getBoundingClientRect();
    var px = e.clientX - rect.left;
    var anim = Store.getCurrentAnimation();
    if (!anim) return 0;
    return Math.max(0, Math.min(anim.duration, px / Timeline.pxPerMs()));
  };

  /* ---- Render: lista de animaciones --------------------------------------- */

  Timeline.renderAnimList = function () {
    var list = document.getElementById('anim-list');
    if (!list) return;
    list.innerHTML = '';
    Store.project.animations.forEach(function (anim) {
      var item = document.createElement('div');
      item.className = 'anim-item' + (anim.id === Store.ui.animId ? ' active' : '');
      item.textContent = anim.name + '  ·  ' + anim.duration + ' ms' + (anim.loop ? '  ·  ↻' : '');
      item.title = anim.name;
      item.addEventListener('click', function () {
        Store.ui.animId = anim.id;
        Store.ui.trackIndex = -1;
        Store.play.time = 0;
        Store.play.playing = false;
        Timeline.render();
        Preview.render(0);
      });
      list.appendChild(item);
    });
    if (!Store.project.animations.length) {
      list.innerHTML = '<div class="list-empty">No hay animaciones todavía.</div>';
    }
    var nameEl = document.getElementById('anim-name');
    var durEl = document.getElementById('anim-duration');
    var loopEl = document.getElementById('anim-loop');
    var anim = Store.getCurrentAnimation();
    if (nameEl) nameEl.value = anim ? anim.name : '';
    if (durEl) durEl.value = anim ? anim.duration : '';
    if (loopEl) loopEl.checked = anim ? !!anim.loop : false;
  };

  /* ---- Render: línea de tiempo -------------------------------------------- */

  Timeline.renderRuler = function () {
    var ruler = document.getElementById('ruler-track');
    var anim = Store.getCurrentAnimation();
    if (!ruler) return;
    ruler.innerHTML = '';
    if (!anim) return;
    var pxPerMs = Timeline.pxPerMs();
    // Paso de rejilla: elige un paso legible según el zoom.
    var steps = [50, 100, 200, 250, 500, 1000];
    var step = steps[steps.length - 1];
    for (var i = 0; i < steps.length; i++) {
      if (steps[i] * pxPerMs >= 45) { step = steps[i]; break; }
    }
    for (var ms = 0; ms <= anim.duration; ms += step) {
      var tick = document.createElement('div');
      tick.className = 'ruler-tick';
      tick.style.left = (ms * pxPerMs) + 'px';
      tick.textContent = (ms >= 1000 ? (ms / 1000) + 's' : ms + 'ms');
      ruler.appendChild(tick);
    }
    var end = document.createElement('div');
    end.className = 'ruler-tick ruler-end';
    end.style.left = (anim.duration * pxPerMs) + 'px';
    end.textContent = anim.duration + ' ms';
    ruler.appendChild(end);
  };

  Timeline.renderTracks = function () {
    var wrap = document.getElementById('timeline-tracks');
    if (!wrap) return;
    wrap.innerHTML = '';
    var anim = Store.getCurrentAnimation();
    if (!anim) {
      wrap.innerHTML = '<div class="list-empty">Crea una animación para empezar.</div>';
      return;
    }
    if (!anim.tracks.length) {
      wrap.innerHTML = '<div class="list-empty">Sin pistas. Agrega una pieza con el botón de abajo o arrástrala desde la biblioteca.</div>';
    }
    var pxPerMs = Timeline.pxPerMs();
    // Filas ordenadas por z descendente (la de arriba se ve primero).
    var order = anim.tracks.map(function (t, i) { return { t: t, i: i }; })
      .sort(function (a, b) { return b.t.z - a.t.z; });
    order.forEach(function (entry) {
      var t = entry.t, idx = entry.i;
      var piece = Store.getPiece(t.pieceId);
      var row = document.createElement('div');
      row.className = 'track-row' + (idx === Store.ui.trackIndex ? ' selected' : '');
      var label = document.createElement('div');
      label.className = 'track-label';
      label.textContent = (piece ? piece.name : '¿pieza?') +
        (t.flipH ? ' ⇄' : '') + (t.flipV ? ' ⇅' : '') +
        (t.linked ? '' : ' · desvinculada');
      label.title = piece ? piece.name : t.pieceId;
      label.addEventListener('click', function () {
        Store.ui.trackIndex = idx;
        Timeline.render();
      });
      var lane = document.createElement('div');
      lane.className = 'track-lane';
      var bar = document.createElement('div');
      bar.className = 'track-bar' + (idx === Store.ui.trackIndex ? ' selected' : '');
      bar.style.left = (t.start * pxPerMs) + 'px';
      bar.style.width = Math.max(4, (t.end - t.start) * pxPerMs) + 'px';
      bar.title = (piece ? piece.name : '?') + ' · ' + t.start + '–' + t.end + ' ms';
      bar.dataset.trackIndex = idx;
      bar.addEventListener('pointerdown', function (e) { Timeline._barPointerDown(e, idx); });
      lane.appendChild(bar);
      row.appendChild(label);
      row.appendChild(lane);
      wrap.appendChild(row);
    });
    Timeline._positionPlayhead();
  };

  Timeline._positionPlayhead = function () {
    var head = document.getElementById('playhead');
    var anim = Store.getCurrentAnimation();
    if (!head || !anim) return;
    head.style.left = (LABEL_W + Store.play.time * Timeline.pxPerMs()) + 'px';
    var lbl = document.getElementById('time-label');
    if (lbl) lbl.textContent = Math.round(Store.play.time) + ' / ' + anim.duration + ' ms';
  };

  /* ---- Render: propiedades de la pista ------------------------------------- */

  Timeline.renderTrackProps = function () {
    var panel = document.getElementById('track-props');
    if (!panel) return;
    var anim = Store.getCurrentAnimation();
    var t = anim && anim.tracks[Store.ui.trackIndex];
    var empty = document.getElementById('track-props-empty');
    var form = document.getElementById('track-props-form');
    if (!t) {
      if (empty) empty.style.display = 'block';
      if (form) form.style.display = 'none';
      return;
    }
    if (empty) empty.style.display = 'none';
    if (form) form.style.display = 'block';
    var piece = Store.getPiece(t.pieceId);
    var setVal = function (id, v) { var el = document.getElementById(id); if (el) el.value = v; };
    var setChk = function (id, v) { var el = document.getElementById(id); if (el) el.checked = !!v; };
    setVal('track-piece-name', piece ? piece.name : t.pieceId);
    setVal('track-x', t.x);
    setVal('track-y', t.y);
    var scale = Math.max(1, Math.min(4, parseInt(t.scale, 10) || 1));
    setVal('track-scale', scale);
    var sizeReadout = document.getElementById('track-size-readout');
    if (sizeReadout) sizeReadout.textContent = piece
      ? 'Tamaño en OLED: ' + (piece.w * scale) + ' × ' + (piece.h * scale) + ' px'
      : 'Tamaño en OLED: —';
    setVal('track-z', t.z);
    setChk('track-flip-h', t.flipH);
    setChk('track-flip-v', t.flipV);
    setVal('track-start', t.start);
    setVal('track-end', t.end);
    setChk('track-loop', t.loop);
    var linkedEl = document.getElementById('track-linked');
    if (linkedEl) linkedEl.textContent = t.linked ? 'Vinculada a la pieza original' : 'Desvinculada (copia propia)';
    var unlinkBtn = document.getElementById('btn-track-unlink');
    if (unlinkBtn) unlinkBtn.disabled = !t.linked;
  };

  Timeline.render = function () {
    Timeline.renderAnimList();
    Timeline.renderRuler();
    Timeline.renderTracks();
    Timeline.renderTrackProps();
    var playBtn = document.getElementById('btn-play');
    if (playBtn) playBtn.textContent = Store.play.playing ? '⏸ Pausa' : '▶ Reproducir';
  };

  /* ---- Arrastrar barras y regla -------------------------------------------- */

  Timeline._barPointerDown = function (e, idx) {
    var anim = Store.getCurrentAnimation();
    if (!anim || !anim.tracks[idx]) return;
    e.preventDefault();
    e.stopPropagation();
    var bar = e.currentTarget;
    if (bar.setPointerCapture) {
      try { bar.setPointerCapture(e.pointerId); } catch (err) { /* jsdom */ }
    }
    var rect = bar.getBoundingClientRect();
    var edge = 7;
    var mode = 'move';
    if (e.clientX - rect.left <= edge) mode = 'resize-l';
    else if (rect.right - e.clientX <= edge) mode = 'resize-r';
    Store.ui.trackIndex = idx;
    Timeline._drag = {
      trackIndex: idx,
      mode: mode,
      startX: e.clientX,
      origStart: anim.tracks[idx].start,
      origEnd: anim.tracks[idx].end
    };
    Timeline.renderTracks();
    Timeline.renderTrackProps();
  };

  Timeline._barPointerMove = function (e) {
    var drag = Timeline._drag;
    if (!drag) return;
    var anim = Store.getCurrentAnimation();
    if (!anim) return;
    var t = anim.tracks[drag.trackIndex];
    if (!t) return;
    var dMs = (e.clientX - drag.startX) / Timeline.pxPerMs();
    if (drag.mode === 'move') {
      var len = drag.origEnd - drag.origStart;
      var ns = Math.max(0, Math.min(anim.duration - len, Math.round(drag.origStart + dMs)));
      t.start = ns;
      t.end = ns + len;
    } else if (drag.mode === 'resize-l') {
      t.start = Math.max(0, Math.min(t.end - 10, Math.round(drag.origStart + dMs)));
    } else if (drag.mode === 'resize-r') {
      t.end = Math.min(anim.duration, Math.max(t.start + 10, Math.round(drag.origEnd + dMs)));
    }
    // Actualiza la barra en vivo sin re-render completo.
    var bar = document.querySelector('.track-bar[data-track-index="' + drag.trackIndex + '"]');
    if (bar) {
      var px = Timeline.pxPerMs();
      bar.style.left = (t.start * px) + 'px';
      bar.style.width = Math.max(4, (t.end - t.start) * px) + 'px';
    }
  };

  Timeline._barPointerUp = function () {
    if (!Timeline._drag) return;
    Timeline._drag = null;
    Store.scheduleSave();
    Timeline.render();
    Preview.render(Store.play.time);
  };

  /* ---- Reproducción --------------------------------------------------------- */

  Timeline._tick = function (ts) {
    if (!Store.play.playing) return;
    var anim = Store.getCurrentAnimation();
    if (!anim) { Store.play.playing = false; Timeline.render(); return; }
    if (!Store.play.lastTs) Store.play.lastTs = ts;
    var dt = ts - Store.play.lastTs;
    Store.play.lastTs = ts;
    Store.play.time += dt;
    if (Store.play.time >= anim.duration) {
      if (anim.loop) {
        Store.play.time = Store.play.time % anim.duration;
      } else {
        Store.play.time = anim.duration;
        Store.play.playing = false;
        Timeline.render();
        Preview.render(Store.play.time);
        return;
      }
    }
    Timeline._positionPlayhead();
    Preview.render(Store.play.time);
    Timeline._raf = requestAnimationFrame(Timeline._tick);
  };

  Timeline.play = function () {
    var anim = Store.getCurrentAnimation();
    if (!anim) return;
    if (Store.play.time >= anim.duration) Store.play.time = 0;
    Store.play.playing = true;
    Store.play.lastTs = 0;
    Timeline._raf = requestAnimationFrame(Timeline._tick);
    Timeline.render();
  };

  Timeline.pause = function () {
    Store.play.playing = false;
    cancelAnimationFrame(Timeline._raf);
    Timeline.render();
  };

  Timeline.restart = function () {
    Store.play.time = 0;
    Timeline._positionPlayhead();
    Preview.render(0);
    if (Store.play.playing) { Store.play.lastTs = 0; }
    Timeline.render();
  };

  Timeline.toggle = function () {
    if (Store.play.playing) Timeline.pause(); else Timeline.play();
  };

  /* ---- Inicialización ------------------------------------------------------- */

  Timeline.init = function () {
    var ruler = document.getElementById('ruler-track');
    if (ruler) {
      ruler.addEventListener('pointerdown', function (e) {
        var anim = Store.getCurrentAnimation();
        if (!anim) return;
        Store.play.time = Timeline.msFromEvent(e);
        Timeline._positionPlayhead();
        Preview.render(Store.play.time);
      });
    }
    var bars = document.getElementById('timeline-bars');
    if (bars) {
      bars.addEventListener('pointermove', Timeline._barPointerMove);
      bars.addEventListener('pointerup', Timeline._barPointerUp);
      bars.addEventListener('pointercancel', Timeline._barPointerUp);
      // Arrastrar una pieza desde la biblioteca hasta la línea de tiempo.
      bars.addEventListener('dragover', function (e) { e.preventDefault(); });
      bars.addEventListener('drop', function (e) {
        e.preventDefault();
        var pieceId = e.dataTransfer.getData('text/plain');
        var anim = Store.getCurrentAnimation();
        if (!pieceId || !anim) return;
        var ms = Timeline.msFromEvent(e);
        Store.addTrack(anim.id, pieceId, { start: Math.round(ms), end: anim.duration });
        Timeline.render();
        Preview.render(Store.play.time);
      });
    }
    window.addEventListener('resize', function () {
      Timeline.renderRuler();
      Timeline.renderTracks();
    });
  };

  global.Timeline = Timeline;
})(typeof window !== 'undefined' ? window : globalThis);
