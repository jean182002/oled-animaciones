# Estudio OLED — Editor de animaciones para robots

Aplicación web para diseñar, animar y organizar expresiones faciales para un
robot con pantalla **OLED SSD1306 de 128 × 64 píxeles**, controlada por un
**ESP32-C3 SuperMini**.

Piensa en ojos como piezas independientes: los dibujas por píxeles, los
animas por fotogramas, los duplicas y los reflejas para crear ojos
simétricos, los combinas en composiciones y ves exactamente cómo se
reproducirán en la pantalla OLED.

## Cómo abrirla

No necesita servidor ni instalación. Solo abre `index.html` con doble clic
en el navegador (funciona con `file://`). No usa dependencias externas ni
CDN: todo es HTML, CSS y JavaScript puros y locales.

## Cómo se usa

### 1. Editor de piezas (centro)
- **Herramientas** (panel izquierdo): lápiz, borrador, relleno y selección.
  - *Selección*: arrastra un rectángulo; luego arrástralo para moverlo,
    `Supr` lo borra y `Esc` lo cancela.
- **Zoom**: botones `−` / `＋` o la rueda del ratón.
- **Deshacer/rehacer**: botones o `Ctrl+Z` / `Ctrl+Y`.
- Cada pieza tiene nombre y dimensiones propias. Con **Aplicar tamaño**
  se redimensiona (recorta o expande con píxeles apagados).
- **Ajustar al contenido** recorta el área de la pieza a lo dibujado en
  todos sus fotogramas, y corrige las posiciones de las pistas para que
  la pieza no se mueva en pantalla.
- **Fotogramas**: tira inferior con miniaturas; cada fotograma tiene su
  duración en ms. `＋ Fotograma`, `Duplicar`, `Eliminar` y
  `▶ Reproducir pieza` (bucle).

### 2. Biblioteca (panel izquierdo)
- Muestra todas las piezas con miniatura. Clic para editarla.
- **Duplicar pieza** crea una copia independiente (nuevo id).
- **Reflejar H / V → animación** añade a la animación actual una
  instancia **vinculada** de la pieza reflejada: no es una copia, es la
  misma pieza con `flipH` o `flipV`. Si editas la pieza original, el
  reflejo se actualiza solo. Así se hacen ojos simétricos.
- **＋ Añadir a animación** añade la pieza como pista.
- También puedes **arrastrar** una pieza desde la biblioteca hasta la
  línea de tiempo.

### 3. Animaciones y línea de tiempo (panel derecho)
- Crea, renombra, duplica y elimina animaciones. Cada una tiene duración
  total (ms) y bucle general.
- La línea de tiempo tiene una fila por pista, con una barra que muestra
  inicio y fin. Clic en la barra para seleccionarla; arrastra la barra
  para moverla y sus bordes para cambiar inicio/fin. Clic en la regla
  para mover el cabezal.
- Cada pista tiene: posición `x`/`y`, orden `z` (subir/bajar), reflejos
  `flipH`/`flipV`, inicio/fin en ms, bucle propio y estado
  vinculado/desvinculado.
- **Desvincular** convierte la pista en una copia independiente de la
  pieza: los cambios futuros a la original ya no le afectarán.
- Controles: reproducir, pausar y reiniciar la composición completa.

### 4. Vista previa OLED (centro, abajo)
- Representación exacta de 128 × 64 píxeles, fondo negro y píxeles
  encendidos en blanco.
- Reproduce la animación seleccionada en tiempo real.
- **Arrastra una pieza** dentro de la vista previa para moverla (se
  actualiza su `x`/`y`).
- Si una pieza sale del área visible, se marca con un **contorno rojo
  discontinuo** y aparece un aviso con cuáles están fuera y por dónde
  salen.
- El interruptor **Mostrar rejilla** dibuja una rejilla tenue cada 8 px.

### 5. Proyectos
- **Autoguardado** en el navegador (localStorage) con indicador
  "Guardado ✓" y hora. `Ctrl+S` guarda ahora mismo.
- En la barra superior: crear, renombrar, duplicar y eliminar proyectos,
  y cambiar entre ellos con el selector.
- **Exportar JSON** descarga el proyecto completo. **Importar JSON**
  acepta un archivo `.json` o JSON pegado, y valida la estructura
  mostrando errores claros en español si algo no cuadra.
- **Cargar ejemplo** crea un proyecto con los ojos del robot
  (parpadeo y ojos felices).

## Formato JSON

El JSON es el formato principal de almacenamiento e intercambio:

```json
{
  "version": 1,
  "name": "Mi proyecto",
  "pieces": [
    { "id": "pieza-abc", "name": "Ojo izquierdo", "w": 24, "h": 16, "loop": true,
      "frames": [ { "duration": 120, "rows": ["0001000...", "..."] } ] }
  ],
  "animations": [
    { "id": "anim-abc", "name": "Parpadeo", "duration": 1000, "loop": true,
      "tracks": [
        { "pieceId": "pieza-abc", "x": 20, "y": 24, "z": 0, "flipH": false, "flipV": false,
          "linked": true, "start": 0, "end": 1000, "loop": true }
      ] }
  ]
}
```

- `rows`: un string de `'0'`/`'1'` por fila; cada string mide exactamente
  `w` y hay exactamente `h` filas.
- Una pieza tiene sus propios fotogramas con duración en ms y bucle propio.
- Una animación tiene duración total, bucle y pistas. Cada pista referencia
  una pieza por `pieceId`, con posición, orden `z`, reflejos, inicio/fin,
  bucle propio y `linked` (true = instancia vinculada a la original).
- Reflejar una pieza **no** crea una copia: crea una instancia vinculada
  con `flipH` o `flipV`. "Duplicar pieza" sí crea una copia independiente
  con nuevo id.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html` | Estructura y paneles; carga los scripts en orden |
| `css/style.css` | Tema oscuro, tipo editor profesional de pixel art |
| `js/utils.js` | Funciones puras de píxeles (también funciona bajo node) |
| `js/store.js` | Estado global, localStorage, proyectos, deshacer/rehacer |
| `js/piece-editor.js` | Editor de piezas por píxeles |
| `js/timeline.js` | Editor de animaciones y línea de tiempo |
| `js/preview.js` | Vista previa OLED 128×64 |
| `js/io.js` | Importar/exportar JSON, cargar ejemplo |
| `js/app.js` | Arranque y cableado de la interfaz |
| `js/ejemplo-data.js` | Proyecto de ejemplo (ojos del robot) |
| `ejemplo.json` | El mismo ejemplo, como archivo JSON importable |
| `tools/generar-ejemplo.js` | Genera `ejemplo.json` y `js/ejemplo-data.js` |

## Siguiente paso (aún no hecho)

Exportar a **C++ para Arduino/ESP32 con la biblioteca Adafruit SSD1306**.
El diseño ya lo deja preparado: en `js/utils.js` está `rowsToBytes()`,
que convierte cada fila de `'0'`/`'1'` en bytes (8 píxeles por byte, el
bit más significativo es el píxel de la izquierda), y un comentario
marca dónde irá el generador de código C++ (arrays `PROGMEM` para
`display.drawBitmap()`). La integración física con sensores, servos o
buzzer tampoco está incluida todavía: primero el editor y su JSON.
