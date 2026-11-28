/* ============================================================================
 * app.js — Arranque y cableado de la interfaz
 * ----------------------------------------------------------------------------
 * Conecta los paneles (barra superior, biblioteca, editor, línea de tiempo
 * y vista previa) con Store, PieceEditor, Timeline, Preview e IO.
 * ========================================================================== */
(function (global) {
  'use strict';

  var App = {
    _saveTimer: null
  };

  /* ---- Indicador de guardado ---------------------------------------------- */

  App.setSaveIndicator = function (status) {
    var el = document.getElementById('save-indicator');
    if (!el) return;
    if (status === 'saving') {
      el.textContent = 'Guardando…';
      el.className = 'save-indicator saving';
    } else if (status === 'saved') {
      var now = new Date();
      var hh = String(now.getHours()).padStart(2, '0');
      var mm = String(now.getMinutes()).padStart(2, '0');
      var ss = String(now.getSeconds()).padStart(2, '0');
      el.textContent = 'Guardado ✓ ' + hh + ':' + mm + ':' + ss;
      el.className = 'save-indicator saved';
    } else {
      el.textContent = 'No se pudo guardar';
      el.className = 'save-indicator error';
    }
  };

  App.updateUndoButtons = function () {
    var u = document.getElementById('btn-undo');
    var r = document.getElementById('btn-redo');
    if (u) u.disabled = !Store.canUndo();
    if (r) r.disabled = !Store.canRedo();
  };

  /* ---- Barra superior: proyectos ------------------------------------------- */

  App.renderProjectBar = function () {
    var sel = document.getElementById('project-select');
    var nameEl = document.getElementById('project-name');
    if (sel) {
      sel.innerHTML = '';
      Store.projects.forEach(function (p) {
        var opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        if (p.id === Store.projectId) opt.selected = true;
        sel.appendChild(opt);
      });
    }
    if (nameEl && document.activeElement !== nameEl) {
      var entry = Store.currentEntry();
      nameEl.value = entry ? entry.name : '';
    }
    var delBtn = document.getElementById('btn-delete-project');
    if (delBtn) delBtn.disabled = Store.projects.length <= 1;
  };

  /* ---- Biblioteca ---------------------------------------------------------- */

  App.renderLibrary = function () {
    var list = document.getElementById('library-list');
    if (!list) return;
    list.innerHTML = '';
    if (!Store.project.pieces.length) {
      list.innerHTML = '<div class="list-empty">No hay piezas. Crea la primera con el botón de abajo.</div>';
      return;
    }
    Store.project.pieces.forEach(function (piece) {
      var item = document.createElement('div');
      item.className = 'lib-item' + (piece.id === Store.ui.pieceId ? ' active' : '');
      item.draggable = true;
      item.title = piece.name + ' (' + piece.w + '×' + piece.h + ', ' + piece.frames.length + ' fot.) — arrastra a la línea de tiempo';
      item.addEventListener('dragstart', function (e) {
        e.dataTransfer.setData('text/plain', piece.id);
        e.dataTransfer.effectAllowed = 'copy';
      });
      var thumb = document.createElement('canvas');
      thumb.width = piece.w; thumb.height = piece.h;
      thumb.className = 'lib-thumb';
      var tctx = thumb.getContext('2d');
      if (tctx) {
        tctx.fillStyle = '#000'; tctx.fillRect(0, 0, piece.w, piece.h);
        tctx.fillStyle = '#fff';
        var rows = piece.frames[0] ? piece.frames[0].rows : [];
        for (var y = 0; y < piece.h; y++)
          for (var x = 0; x < piece.w; x++)
            if (rows[y] && rows[y][x] === '1') tctx.fillRect(x, y, 1, 1);
      }
      var name = document.createElement('span');
      name.className = 'lib-name';
      name.textContent = piece.name;
      var meta = document.createElement('span');
      meta.className = 'lib-meta';
      meta.textContent = piece.w + '×' + piece.h + ' · ' + piece.frames.length + ' fot.';
      var addBtn = document.createElement('button');
      addBtn.className = 'lib-add';
      addBtn.textContent = '+ Animación';
      addBtn.title = 'Agregar esta pieza a la animación actual';
      addBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var anim = Store.getCurrentAnimation();
        if (!anim) anim = Store.addAnimation('Nueva animación');
        Store.addTrack(anim.id, piece.id, {});
        Timeline.render();
        Preview.render(Store.play.time);
      });
      item.appendChild(thumb);
      item.appendChild(name);
      item.appendChild(meta);
      item.appendChild(addBtn);
      item.addEventListener('click', function () {
        Store.ui.pieceId = piece.id;
        Store.ui.frameIndex = 0;
        App.refreshAll();
      });
      list.appendChild(item);
    });

    // Selector de pieza para "Agregar pista".
    var addSel = document.getElementById('track-add-select');
    if (addSel) {
      addSel.innerHTML = '';
      Store.project.pieces.forEach(function (piece) {
        var opt = document.createElement('option');
        opt.value = piece.id;
        opt.textContent = piece.name + ' (' + piece.w + '×' + piece.h + ')';
        addSel.appendChild(opt);
      });
    }
  };

  /* ---- Refresco general ----------------------------------------------------- */

  App.refreshAll = function () {
    App.renderProjectBar();
    App.renderLibrary();
    PieceEditor.render();
    Timeline.render();
    Preview.render(Store.play.time);
    App.updateUndoButtons();
  };

  /* ---- Cableado -------------------------------------------------------------- */

  App.init = function () {
    Store.load();
    PieceEditor.init();
    Timeline.init();
    Preview.init();

    var on = function (id, evt, fn) {
      var el = document.getElementById(id);
      if (el) el.addEventListener(evt, fn);
    };

    /* Barra superior */
    on('project-select', 'change', function (e) { Store.switchProject(e.target.value); App.refreshAll(); });
    on('project-name', 'change', function (e) {
      Store.renameProject(Store.projectId, e.target.value);
      App.renderProjectBar();
    });
    on('btn-new-project', 'click', function () {
      var name = prompt('Nombre del proyecto nuevo:', 'Mi proyecto');
      if (name) { Store.newProject(name); App.refreshAll(); }
    });
    on('btn-rename-project', 'click', function () {
      var entry = Store.currentEntry();
      var name = prompt('Nuevo nombre del proyecto:', entry ? entry.name : '');
      if (name) Store.renameProject(Store.projectId, name);
    });
    on('btn-duplicate-project', 'click', function () { Store.duplicateProject(Store.projectId); App.refreshAll(); });
    on('btn-delete-project', 'click', function () {
      var entry = Store.currentEntry();
      if (!entry) return;
      if (confirm('¿Eliminar el proyecto "' + entry.name + '"? Esta acción no se puede deshacer.')) {
        Store.deleteProject(entry.id);
        App.refreshAll();
      }
    });
    on('btn-export', 'click', function () { IO.exportJSON(); });
    on('btn-example', 'click', function () {
      var r = IO.loadExample();
      if (r.ok) App.refreshAll();
      else alert(r.errors.join('\n'));
    });

    /* Importar */
    var modal = document.getElementById('import-modal');
    var openModal = function () { if (modal) modal.style.display = 'flex'; };
    var closeModal = function () {
      if (modal) modal.style.display = 'none';
      var err = document.getElementById('import-errors');
      if (err) err.innerHTML = '';
    };
    on('btn-import', 'click', openModal);
    on('import-modal-close', 'click', closeModal);
    on('btn-import-cancel', 'click', closeModal);
    if (modal) modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
    on('btn-import-file', 'click', function () {
      var fi = document.getElementById('file-input');
      if (fi) fi.click();
    });
    on('file-input', 'change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      IO.importFromFile(file, function (result) {
        var err = document.getElementById('import-errors');
        if (result.ok) { closeModal(); App.refreshAll(); alert('Proyecto importado correctamente.'); }
        else if (err) err.innerHTML = '<strong>No se pudo importar:</strong><ul><li>' + result.errors.join('</li><li>') + '</li></ul>';
      });
      e.target.value = '';
    });
    on('btn-import-confirm', 'click', function () {
      var text = document.getElementById('import-text').value;
      if (!text.trim()) return;
      var result = IO.importFromText(text);
      var err = document.getElementById('import-errors');
      if (result.ok) { closeModal(); App.refreshAll(); alert('Proyecto importado correctamente.'); }
      else if (err) err.innerHTML = '<strong>No se pudo importar:</strong><ul><li>' + result.errors.join('</li><li>') + '</li></ul>';
    });

    /* Herramientas */
    document.querySelectorAll('.tool-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Store.ui.tool = btn.dataset.tool;
        document.querySelectorAll('.tool-btn').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        PieceEditor.cancelSelection();
      });
    });
    on('btn-undo', 'click', function () { Store.undo(); });
    on('btn-redo', 'click', function () { Store.redo(); });
    on('zoom-in', 'click', function () { PieceEditor.zoomStep(1); });
    on('zoom-out', 'click', function () { PieceEditor.zoomStep(-1); });
    on('zoom-reset', 'click', function () { PieceEditor.setZoom(16); });

    /* Biblioteca: acciones de pieza */
    on('btn-piece-new', 'click', function () {
      var w = parseInt(document.getElementById('new-piece-w').value, 10) || 16;
      var h = parseInt(document.getElementById('new-piece-h').value, 10) || 16;
      w = Math.max(1, Math.min(128, w));
      h = Math.max(1, Math.min(64, h));
      var name = prompt('Nombre de la pieza nueva:', 'Pieza ' + (Store.project.pieces.length + 1));
      if (name) Store.addPiece(name, w, h);
    });
    on('btn-piece-duplicate', 'click', function () {
      var piece = Store.getCurrentPiece();
      if (piece) Store.duplicatePiece(piece.id);
    });
    on('btn-piece-delete', 'click', function () {
      var piece = Store.getCurrentPiece();
      if (!piece) return;
      var usage = Store.pieceUsage(piece.id);
      var extra = usage.count
        ? '\nEstá usada en ' + usage.count + ' pista(s): ' + usage.animations.join(', ') + '.\nEsas pistas también se eliminarán.'
        : '';
      if (confirm('¿Eliminar la pieza "' + piece.name + '"?' + extra)) Store.deletePiece(piece.id);
    });
    on('btn-piece-mirror-h', 'click', function () { PieceEditor.mirrorToAnimation('h'); });
    on('btn-piece-mirror-v', 'click', function () { PieceEditor.mirrorToAnimation('v'); });
    on('btn-add-to-anim', 'click', function () { PieceEditor.addToAnimation(); });

    /* Editor de pieza: propiedades */
    on('piece-name', 'change', function (e) {
      var piece = Store.getCurrentPiece();
      if (piece && e.target.value.trim()) {
        piece.name = e.target.value.trim();
        Store.scheduleSave();
        App.renderLibrary();
        Timeline.render();
      }
    });
    on('piece-loop', 'change', function (e) {
      var piece = Store.getCurrentPiece();
      if (piece) { piece.loop = e.target.checked; Store.scheduleSave(); }
    });
    on('btn-resize-piece', 'click', function () {
      var piece = Store.getCurrentPiece();
      if (!piece) return;
      var w = parseInt(document.getElementById('piece-w').value, 10);
      var h = parseInt(document.getElementById('piece-h').value, 10);
      if (!w || !h || w < 1 || h < 1 || w > 128 || h > 64) {
        alert('Dimensiones no válidas. Ancho 1–128, alto 1–64.');
        return;
      }
      if (w === piece.w && h === piece.h) return;
      if (confirm('Redimensionar "' + piece.name + '" de ' + piece.w + '×' + piece.h + ' a ' + w + '×' + h + '?\nLo que se salga del nuevo tamaño se recortará y lo nuevo quedará vacío.')) {
        Store.resizePiece(piece.id, w, h);
      } else {
        PieceEditor.renderProps();
      }
    });
    on('btn-trim', 'click', function () {
      var piece = Store.getCurrentPiece();
      if (!piece) return;
      var r = Store.trimPiece(piece.id);
      if (!r) alert('La pieza está vacía: no hay contenido que recortar.');
    });

    /* Fotogramas */
    on('btn-frame-add', 'click', function () {
      var piece = Store.getCurrentPiece();
      if (piece) Store.addFrame(piece.id);
    });
    on('btn-frame-duplicate', 'click', function () {
      var piece = Store.getCurrentPiece();
      if (piece) Store.duplicateFrame(piece.id, Store.ui.frameIndex);
    });
    on('btn-frame-delete', 'click', function () {
      var piece = Store.getCurrentPiece();
      if (!piece) return;
      if (piece.frames.length <= 1) { alert('Una pieza necesita al menos un fotograma.'); return; }
      if (confirm('¿Eliminar el fotograma ' + (Store.ui.frameIndex + 1) + ' de "' + piece.name + '"?')) {
        Store.deleteFrame(piece.id, Store.ui.frameIndex);
      }
    });
    on('btn-piece-play', 'click', function () { PieceEditor.togglePlay(); });

    /* Vista previa OLED */
    on('oled-grid', 'change', function (e) {
      Preview.showGrid = e.target.checked;
      Preview.render(Store.play.time);
    });

    /* Animaciones */
    on('btn-anim-add', 'click', function () {
      var name = prompt('Nombre de la animación nueva:', 'Animación ' + (Store.project.animations.length + 1));
      if (name) Store.addAnimation(name);
    });
    on('btn-anim-duplicate', 'click', function () {
      var anim = Store.getCurrentAnimation();
      if (anim) Store.duplicateAnimation(anim.id);
    });
    on('btn-anim-delete', 'click', function () {
      var anim = Store.getCurrentAnimation();
      if (!anim) return;
      if (confirm('¿Eliminar la animación "' + anim.name + '"?')) Store.deleteAnimation(anim.id);
    });
    on('anim-name', 'change', function (e) {
      var anim = Store.getCurrentAnimation();
      if (anim) Store.renameAnimation(anim.id, e.target.value);
    });
    on('anim-duration', 'change', function (e) {
      var anim = Store.getCurrentAnimation();
      if (!anim) return;
      var d = Math.max(100, parseInt(e.target.value, 10) || anim.duration);
      anim.duration = d;
      anim.tracks.forEach(function (t) {
        if (t.end > d) t.end = d;
        if (t.start >= t.end) t.start = Math.max(0, t.end - 10);
      });
      if (Store.play.time > d) Store.play.time = d;
      Store.scheduleSave();
      Timeline.render();
      Preview.render(Store.play.time);
    });
    on('anim-loop', 'change', function (e) {
      var anim = Store.getCurrentAnimation();
      if (anim) { anim.loop = e.target.checked; Store.scheduleSave(); }
    });

    /* Reproducción */
    on('btn-play', 'click', function () { Timeline.toggle(); });
    on('btn-pause', 'click', function () { Timeline.pause(); });
    on('btn-restart', 'click', function () { Timeline.restart(); });

    /* Pistas: agregar */
    on('btn-track-add', 'click', function () {
      var anim = Store.getCurrentAnimation();
      var sel = document.getElementById('track-add-select');
      if (!anim || !sel || !sel.value) return;
      Store.addTrack(anim.id, sel.value, {});
      Timeline.render();
      Preview.render(Store.play.time);
    });

    /* Pistas: propiedades */
    var trackChanged = function () {
      var anim = Store.getCurrentAnimation();
      var t = anim && anim.tracks[Store.ui.trackIndex];
      if (!t) return;
      var num = function (id) { var el = document.getElementById(id); return el ? parseInt(el.value, 10) : NaN; };
      var v;
      v = num('track-x'); if (!isNaN(v)) t.x = v;
      v = num('track-y'); if (!isNaN(v)) t.y = v;
      var scaleEl = document.getElementById('track-scale');
      if (scaleEl) t.scale = Math.max(1, Math.min(4, parseInt(scaleEl.value, 10) || 1));
      v = num('track-start'); if (!isNaN(v)) t.start = Math.max(0, v);
      v = num('track-end'); if (!isNaN(v)) t.end = Math.min(anim.duration, v);
      if (t.end <= t.start) t.end = t.start + 10;
      var fh = document.getElementById('track-flip-h');
      var fv = document.getElementById('track-flip-v');
      var lp = document.getElementById('track-loop');
      if (fh) t.flipH = fh.checked;
      if (fv) t.flipV = fv.checked;
      if (lp) t.loop = lp.checked;
      Store.scheduleSave();
      Timeline.renderTracks();
      Timeline.renderTrackProps();
      Preview.render(Store.play.time);
    };
    ['track-x', 'track-y', 'track-start', 'track-end', 'track-scale'].forEach(function (id) { on(id, 'change', trackChanged); });
    ['track-flip-h', 'track-flip-v', 'track-loop'].forEach(function (id) { on(id, 'change', trackChanged); });
    on('track-z-up', 'click', function () {
      var anim = Store.getCurrentAnimation();
      if (anim) Store.moveTrackZ(anim.id, Store.ui.trackIndex, 1);
    });
    on('track-z-down', 'click', function () {
      var anim = Store.getCurrentAnimation();
      if (anim) Store.moveTrackZ(anim.id, Store.ui.trackIndex, -1);
    });
    on('btn-track-unlink', 'click', function () {
      var anim = Store.getCurrentAnimation();
      if (!anim) return;
      var t = anim.tracks[Store.ui.trackIndex];
      if (!t || !t.linked) return;
      if (confirm('Desvincular esta pista creará una copia independiente de la pieza.\nLos cambios futuros a la pieza original ya no afectarán a esta pista.')) {
        Store.unlinkTrack(anim.id, Store.ui.trackIndex);
      }
    });
    on('btn-track-delete', 'click', function () {
      var anim = Store.getCurrentAnimation();
      if (!anim) return;
      if (confirm('¿Eliminar esta pista de la animación?')) Store.removeTrack(anim.id, Store.ui.trackIndex);
    });

    /* Atajos globales */
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        Store.saveNow();
      }
    });

    Store.subscribe(function () { App.refreshAll(); });
    App.refreshAll();
    App.setSaveIndicator('saved');
  };

  global.App = App;
  document.addEventListener('DOMContentLoaded', function () { App.init(); });
})(typeof window !== 'undefined' ? window : globalThis);
