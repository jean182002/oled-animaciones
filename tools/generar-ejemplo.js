/* ============================================================================
 * tools/generar-ejemplo.js — Genera el proyecto de ejemplo
 * ----------------------------------------------------------------------------
 * Uso:  node tools/generar-ejemplo.js
 * Escribe dos archivos con el MISMO contenido:
 *   - ejemplo.json          (para importar desde la app)
 *   - js/ejemplo-data.js    (cargado por index.html, para "Cargar ejemplo"
 *                            sin depender de fetch, que falla en file://)
 *
 * Los ojos se dibujan con píxeles de verdad: elipses rellenas generadas
 * por ecuación, arco de parpadeo y arco feliz generados por curva.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const W = 24, H = 16;

function makeRows(fn) {
  const rows = [];
  for (let y = 0; y < H; y++) {
    let s = '';
    for (let x = 0; x < W; x++) s += fn(x, y) ? '1' : '0';
    rows.push(s);
  }
  return rows;
}

/* Ojo abierto: elipse rellena + pupila (círculo apagado) + brillo (2×2). */
function ojoAbierto() {
  return makeRows((x, y) => {
    const ex = (x - 11.5) / 10.5, ey = (y - 7.5) / 7;
    let on = (ex * ex + ey * ey) <= 1;                    // elipse del ojo
    const px = (x - 10) / 3, py = (y - 7) / 3.5;
    if ((px * px + py * py) <= 1) on = false;             // pupila apagada
    if (x >= 8 && x <= 9 && y >= 4 && y <= 5) on = true;  // brillo
    return on;
  });
}

/* Ojo cerrado (parpadeo): arco en forma de ∩, grosor 2. */
function ojoCerrado() {
  return makeRows((x, y) => {
    if (x < 3 || x > 20) return false;
    const y0 = Math.round(9 - ((x - 11.5) * (x - 11.5)) / 16);
    return y === y0 || y === y0 + 1;
  });
}

/* Ojo feliz: arco grueso en forma de ∩, grosor 3, más alto. */
function ojoFeliz() {
  return makeRows((x, y) => {
    if (x < 2 || x > 21) return false;
    const y0 = Math.round(11 - ((x - 11.5) * (x - 11.5)) / 9);
    return y === y0 || y === y0 + 1 || y === y0 + 2;
  });
}

const proyecto = {
  version: 1,
  name: 'Ojos del robot (ejemplo)',
  pieces: [
    {
      id: 'pieza-ojo',
      name: 'Ojo',
      w: 24, h: 16, loop: true,
      frames: [
        { duration: 900, rows: ojoAbierto() },
        { duration: 120, rows: ojoCerrado() }
      ]
    },
    {
      id: 'pieza-ojo-feliz',
      name: 'Ojo feliz',
      w: 24, h: 16, loop: true,
      frames: [
        { duration: 1500, rows: ojoFeliz() }
      ]
    }
  ],
  animations: [
    {
      id: 'anim-parpadeo',
      name: 'Parpadeo',
      duration: 2000, loop: true,
      tracks: [
        { pieceId: 'pieza-ojo', x: 24, y: 24, z: 0, flipH: false, flipV: false, linked: true, start: 0, end: 2000, loop: true },
        { pieceId: 'pieza-ojo', x: 80, y: 24, z: 1, flipH: true, flipV: false, linked: true, start: 0, end: 2000, loop: true }
      ]
    },
    {
      id: 'anim-feliz',
      name: 'Feliz',
      duration: 1500, loop: true,
      tracks: [
        { pieceId: 'pieza-ojo-feliz', x: 24, y: 24, z: 0, flipH: false, flipV: false, linked: true, start: 0, end: 1500, loop: true },
        { pieceId: 'pieza-ojo-feliz', x: 80, y: 24, z: 1, flipH: true, flipV: false, linked: true, start: 0, end: 1500, loop: true }
      ]
    }
  ]
};

/* Verificación rápida antes de escribir. */
proyecto.pieces.forEach(p => {
  p.frames.forEach((f, i) => {
    if (f.rows.length !== p.h) throw new Error(p.name + ' f' + i + ': ' + f.rows.length + ' filas, se esperaban ' + p.h);
    f.rows.forEach((r, y) => {
      if (r.length !== p.w) throw new Error(p.name + ' f' + i + ' fila ' + y + ': ' + r.length + ' caracteres, se esperaban ' + p.w);
      if (/[^01]/.test(r)) throw new Error(p.name + ' f' + i + ' fila ' + y + ': caracteres distintos de 0/1');
    });
  });
});

const root = path.join(__dirname, '..');
fs.writeFileSync(path.join(root, 'ejemplo.json'), JSON.stringify(proyecto, null, 2) + '\n');
fs.writeFileSync(
  path.join(root, 'js', 'ejemplo-data.js'),
  '/* Proyecto de ejemplo. Generado por tools/generar-ejemplo.js — no editar a mano. */\n' +
  'window.EJEMPLO_PROYECTO = ' + JSON.stringify(proyecto, null, 2) + ';\n'
);
console.log('ejemplo.json y js/ejemplo-data.js escritos OK');
console.log('Piezas:', proyecto.pieces.map(p => p.name + ' (' + p.frames.length + ' fot.)').join(', '));
console.log('Animaciones:', proyecto.animations.map(a => a.name).join(', '));
