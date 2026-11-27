/* ============================================================================
 * utils.js — Funciones puras para el editor OLED
 * ----------------------------------------------------------------------------
 * No depende del DOM: se puede cargar en el navegador (window.OLEDUtils)
 * y en Node (module.exports) para probar las funciones.
 *
 * Formato de píxeles: "rows" es un array de strings de '0'/'1'.
 * Cada string mide exactamente `w` y hay exactamente `h` filas.
 * '1' = píxel encendido, '0' = píxel apagado.
 * ========================================================================== */
(function (global) {
  'use strict';

  /* ---- Creación y acceso ----------------------------------------------- */

  /** Crea una matriz vacía de w × h (todo '0'). */
  function emptyRows(w, h) {
    var rows = [];
    for (var y = 0; y < h; y++) rows.push('0'.repeat(w));
    return rows;
  }

  /** Copia profunda de unas rows (los strings son inmutables, basta copiar el array). */
  function cloneRows(rows) {
    return rows.slice();
  }

  /** Copia profunda de los fotogramas de una pieza. */
  function cloneFrames(frames) {
    return frames.map(function (f) {
      return { duration: f.duration, rows: cloneRows(f.rows) };
    });
  }

  /** Lee un píxel ('0' fuera de los límites). */
  function getPixel(rows, x, y) {
    if (y < 0 || y >= rows.length) return '0';
    if (x < 0 || x >= rows[y].length) return '0';
    return rows[y][x];
  }

  /** Devuelve unas rows nuevas con el píxel (x, y) puesto a v ('1' o '0').
   *  No modifica las rows originales. Fuera de límites no hace nada. */
  function setPixel(rows, x, y, v) {
    var out = rows.slice();
    if (y < 0 || y >= out.length) return out;
    if (x < 0 || x >= out[y].length) return out;
    var ch = v ? '1' : '0';
    out[y] = out[y].substring(0, x) + ch + out[y].substring(x + 1);
    return out;
  }

  /** Cuenta los píxeles encendidos. */
  function countOn(rows) {
    var n = 0;
    for (var y = 0; y < rows.length; y++) {
      for (var x = 0; x < rows[y].length; x++) if (rows[y][x] === '1') n++;
    }
    return n;
  }

  /* ---- Reflejos ---------------------------------------------------------- */

  /** Reflejo horizontal: cada fila se invierte (izquierda <-> derecha). */
  function flipH(rows) {
    return rows.map(function (r) { return r.split('').reverse().join(''); });
  }

  /** Reflejo vertical: el orden de las filas se invierte (arriba <-> abajo). */
  function flipV(rows) {
    return rows.slice().reverse();
  }

  /* ---- Relleno ----------------------------------------------------------- */

  /** Relleno por inundación (flood fill) desde (x, y).
   *  Rellena toda la región conexa que tiene el mismo valor que el píxel
   *  de partida, con el valor opuesto. Devuelve unas rows nuevas. */
  function floodFill(rows, x, y, w, h) {
    var target = getPixel(rows, x, y);
    var fill = target === '1' ? '0' : '1';
    if (target === fill) return cloneRows(rows);
    var out = cloneRows(rows);
    var stack = [[x, y]];
    var seen = {};
    while (stack.length) {
      var p = stack.pop();
      var px = p[0], py = p[1];
      if (px < 0 || py < 0 || px >= w || py >= h) continue;
      var key = px + ',' + py;
      if (seen[key]) continue;
      seen[key] = true;
      if (getPixel(out, px, py) !== target) continue;
      out = setPixel(out, px, py, fill === '1');
      stack.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
    }
    return out;
  }

  /* ---- Recorte y redimensión -------------------------------------------- */

  /** Caja envolvente del contenido (píxeles '1') de varios fotogramas.
   *  Devuelve null si no hay ningún píxel encendido. */
  function boundingBox(frames) {
    var minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
    frames.forEach(function (f) {
      f.rows.forEach(function (row, y) {
        for (var x = 0; x < row.length; x++) {
          if (row[x] === '1') {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      });
    });
    if (maxX < 0) return null;
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  /** Recorta todos los fotogramas a la caja envolvente del contenido.
   *  Devuelve { frames, w, h, dx, dy } donde dx/dy es el desplazamiento
   *  del contenido recortado respecto a la esquina original (para poder
   *  corregir las posiciones x/y de las pistas que usan la pieza). */
  function trimFrames(frames) {
    var box = boundingBox(frames);
    if (!box) return { frames: cloneFrames(frames), w: 0, h: 0, dx: 0, dy: 0 };
    var w = box.maxX - box.minX + 1;
    var h = box.maxY - box.minY + 1;
    var out = frames.map(function (f) {
      var rows = [];
      for (var y = 0; y < h; y++) {
        rows.push(f.rows[box.minY + y].substring(box.minX, box.minX + w));
      }
      return { duration: f.duration, rows: rows };
    });
    return { frames: out, w: w, h: h, dx: box.minX, dy: box.minY };
  }

  /** Redimensiona unas rows a w × h: recorta lo que sobra y rellena
   *  con '0' lo que falta (por la derecha y por abajo). */
  function resizeRows(rows, w, h) {
    var out = [];
    for (var y = 0; y < h; y++) {
      var row = (rows[y] || '').substring(0, w);
      while (row.length < w) row += '0';
      out.push(row);
    }
    return out;
  }

  /* ---- IDs y validación --------------------------------------------------- */

  var _uidCounter = 0;
  function uid(prefix) {
    _uidCounter++;
    return (prefix || 'id') + '-' + Date.now().toString(36) +
      _uidCounter.toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function isInt(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n; }
  function isBool(b) { return typeof b === 'boolean'; }

  /** Valida un proyecto completo según el modelo de datos.
   *  Devuelve un array de mensajes de error en español (vacío = válido). */
  function validateProject(p) {
    var errors = [];
    if (!p || typeof p !== 'object') return ['El proyecto no es un objeto JSON válido.'];
    if (p.version !== 1) errors.push('La versión debe ser 1 (se recibió: ' + JSON.stringify(p.version) + ').');
    if (typeof p.name !== 'string' || !p.name.trim()) errors.push('El proyecto necesita un nombre (campo "name").');
    var structureOk = true;
    if (!Array.isArray(p.pieces)) { errors.push('Falta el campo "pieces" (debe ser una lista).'); structureOk = false; }
    if (!Array.isArray(p.animations)) { errors.push('Falta el campo "animations" (debe ser una lista).'); structureOk = false; }
    if (!structureOk) return errors;

    var pieceIds = {};
    p.pieces.forEach(function (piece, i) {
      var donde = 'Pieza #' + (i + 1) + ' ("' + (piece.name || '?') + '")';
      if (typeof piece.id !== 'string' || !piece.id) { errors.push(donde + ': falta "id".'); return; }
      if (pieceIds[piece.id]) errors.push(donde + ': el id "' + piece.id + '" está duplicado.');
      pieceIds[piece.id] = true;
      if (typeof piece.name !== 'string' || !piece.name.trim()) errors.push(donde + ': falta "name".');
      if (!isInt(piece.w) || piece.w < 1 || piece.w > 128) errors.push(donde + ': "w" debe ser un entero entre 1 y 128.');
      if (!isInt(piece.h) || piece.h < 1 || piece.h > 64) errors.push(donde + ': "h" debe ser un entero entre 1 y 64.');
      if (!isBool(piece.loop)) errors.push(donde + ': "loop" debe ser true o false.');
      if (!Array.isArray(piece.frames) || piece.frames.length === 0) {
        errors.push(donde + ': necesita al menos un fotograma en "frames".');
        return;
      }
      piece.frames.forEach(function (f, j) {
        var fdonde = donde + ', fotograma #' + (j + 1);
        if (!isInt(f.duration) || f.duration < 10) errors.push(fdonde + ': "duration" debe ser un entero de al menos 10 ms.');
        if (!Array.isArray(f.rows)) { errors.push(fdonde + ': falta "rows".'); return; }
        if (f.rows.length !== piece.h) errors.push(fdonde + ': "rows" debe tener exactamente ' + piece.h + ' filas (tiene ' + f.rows.length + ').');
        f.rows.forEach(function (row, y) {
          if (typeof row !== 'string' || row.length !== piece.w) {
            errors.push(fdonde + ', fila ' + (y + 1) + ': debe medir exactamente ' + piece.w + ' caracteres.');
          } else if (/[^01]/.test(row)) {
            errors.push(fdonde + ', fila ' + (y + 1) + ': solo se permiten los caracteres "0" y "1".');
          }
        });
      });
    });

    var animIds = {};
    p.animations.forEach(function (anim, i) {
      var donde = 'Animación #' + (i + 1) + ' ("' + (anim.name || '?') + '")';
      if (typeof anim.id !== 'string' || !anim.id) { errors.push(donde + ': falta "id".'); return; }
      if (animIds[anim.id]) errors.push(donde + ': el id "' + anim.id + '" está duplicado.');
      animIds[anim.id] = true;
      if (typeof anim.name !== 'string' || !anim.name.trim()) errors.push(donde + ': falta "name".');
      if (!isInt(anim.duration) || anim.duration < 10) errors.push(donde + ': "duration" debe ser un entero de al menos 10 ms.');
      if (!isBool(anim.loop)) errors.push(donde + ': "loop" debe ser true o false.');
      if (!Array.isArray(anim.tracks)) { errors.push(donde + ': falta "tracks" (debe ser una lista).'); return; }
      anim.tracks.forEach(function (t, j) {
        var tdonde = donde + ', pista #' + (j + 1);
        if (!pieceIds[t.pieceId]) errors.push(tdonde + ': la pieza "' + t.pieceId + '" no existe en el proyecto.');
        if (!isInt(t.x)) errors.push(tdonde + ': "x" debe ser un entero.');
        if (!isInt(t.y)) errors.push(tdonde + ': "y" debe ser un entero.');
        if (!isInt(t.z)) errors.push(tdonde + ': "z" debe ser un entero.');
        if (!isBool(t.flipH)) errors.push(tdonde + ': "flipH" debe ser true o false.');
        if (!isBool(t.flipV)) errors.push(tdonde + ': "flipV" debe ser true o false.');
        if (!isBool(t.linked)) errors.push(tdonde + ': "linked" debe ser true o false.');
        if (!isBool(t.loop)) errors.push(tdonde + ': "loop" debe ser true o false.');
        if (!isInt(t.start) || t.start < 0) errors.push(tdonde + ': "start" debe ser un entero mayor o igual a 0.');
        if (!isInt(t.end) || t.end <= t.start) errors.push(tdonde + ': "end" debe ser un entero mayor que "start".');
        if (isInt(t.end) && t.end > anim.duration) errors.push(tdonde + ': "end" (' + t.end + ' ms) supera la duración de la animación (' + anim.duration + ' ms).');
      });
    });
    return errors;
  }

  /* ---- Reproducción ------------------------------------------------------- */

  /** Duración total de una pieza (suma de sus fotogramas) en ms. */
  function pieceDuration(piece) {
    if (!piece || !piece.frames || !piece.frames.length) return 0;
    return piece.frames.reduce(function (s, f) { return s + (f.duration || 0); }, 0);
  }

  /** Índice del fotograma que corresponde al tiempo local `t` (ms) de una pieza.
   *  Respeta el bucle propio de la pieza (si loop=false, se queda en el último). */
  function frameIndexAt(piece, t) {
    if (!piece || !piece.frames || !piece.frames.length) return -1;
    var total = pieceDuration(piece);
    if (total <= 0) return 0;
    if (piece.loop) t = t % total;
    else if (t >= total) t = total - 1;
    var acc = 0;
    for (var i = 0; i < piece.frames.length; i++) {
      acc += piece.frames[i].duration;
      if (t < acc) return i;
    }
    return piece.frames.length - 1;
  }

  /* ---- Preparación para el futuro exportador C++ --------------------------
   *  NOTA: aquí irá el generador a C++ (Arduino/ESP32 + Adafruit SSD1306).
   *  Cada fila de '0'/'1' se convierte en bytes (8 píxeles por byte,
   *  el bit más significativo es el píxel de la izquierda), y esos bytes
   *  se escriben como un array `const unsigned char ... PROGMEM` para
   *  usar con display.drawBitmap(). La conversión de filas a bytes es
   *  rowsToBytes(); el generador de código C++ completo aún no existe.
   * ---------------------------------------------------------------------- */

  /** Convierte unas rows en bytes (8 píxeles por byte, MSB = izquierda).
   *  La última fila de cada byte se rellena con ceros si w no es múltiplo de 8. */
  function rowsToBytes(rows) {
    var bytes = [];
    rows.forEach(function (row) {
      for (var x = 0; x < row.length; x += 8) {
        var b = 0;
        for (var bit = 0; bit < 8; bit++) {
          b <<= 1;
          if (row[x + bit] === '1') b |= 1;
        }
        bytes.push(b);
      }
    });
    return bytes;
  }

  var api = {
    emptyRows: emptyRows,
    cloneRows: cloneRows,
    cloneFrames: cloneFrames,
    getPixel: getPixel,
    setPixel: setPixel,
    countOn: countOn,
    flipH: flipH,
    flipV: flipV,
    floodFill: floodFill,
    boundingBox: boundingBox,
    trimFrames: trimFrames,
    resizeRows: resizeRows,
    uid: uid,
    validateProject: validateProject,
    pieceDuration: pieceDuration,
    frameIndexAt: frameIndexAt,
    rowsToBytes: rowsToBytes
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.OLEDUtils = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
