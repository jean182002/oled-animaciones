/* ============================================================================
 * io.js — Importar / exportar proyectos en JSON
 * ----------------------------------------------------------------------------
 * El JSON es el formato principal de almacenamiento e intercambio.
 * La exportación descarga un archivo .json con el modelo de datos.
 * La importación valida la estructura y muestra errores claros en español.
 * El generador a C++ (Arduino/ESP32 + Adafruit SSD1306) se añadirá aquí
 * en el futuro: ver la nota en utils.js (rowsToBytes).
 * ========================================================================== */
(function (global) {
  'use strict';

  var U = global.OLEDUtils;

  var IO = {};

  /** Descarga el proyecto actual como archivo .json. */
  IO.exportJSON = function () {
    var entry = Store.currentEntry();
    if (!entry) return;
    var json = JSON.stringify(entry.data, null, 2);
    var blob = new Blob([json], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = (entry.name || 'proyecto-oled').replace(/[^\wáéíóúñÁÉÍÓÚÑ\- ]/g, '').trim().replace(/\s+/g, '-') + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  };

  /** Valida y carga un proyecto desde texto JSON.
   *  Devuelve { ok: true } o { ok: false, errors: [...] }. */
  IO.importFromText = function (text) {
    var obj;
    try {
      obj = JSON.parse(text);
    } catch (e) {
      return { ok: false, errors: ['El texto no es un JSON válido: ' + e.message] };
    }
    var errors = U.validateProject(obj);
    if (errors.length) return { ok: false, errors: errors };
    Store.newProject(obj.name || 'Proyecto importado', obj);
    return { ok: true };
  };

  /** Carga un archivo .json seleccionado por el usuario. */
  IO.importFromFile = function (file, done) {
    var reader = new FileReader();
    reader.onload = function () {
      var result = IO.importFromText(String(reader.result || ''));
      if (done) done(result);
    };
    reader.onerror = function () {
      if (done) done({ ok: false, errors: ['No se pudo leer el archivo.'] });
    };
    reader.readAsText(file);
  };

  /** Crea un proyecto nuevo a partir del ejemplo incluido (Ojos del robot). */
  IO.loadExample = function () {
    if (typeof window === 'undefined' || !window.EJEMPLO_PROYECTO) {
      return { ok: false, errors: ['El ejemplo no está disponible (falta js/ejemplo-data.js).'] };
    }
    var copy = JSON.parse(JSON.stringify(window.EJEMPLO_PROYECTO));
    Store.newProject(copy.name, copy);
    return { ok: true };
  };

  global.IO = IO;
})(typeof window !== 'undefined' ? window : globalThis);
