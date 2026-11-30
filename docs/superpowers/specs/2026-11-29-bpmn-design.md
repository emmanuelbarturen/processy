# Diagramas de proceso BPMN en Processy — diseño

Fecha: 2026-11-29 · Estado: aprobado

## Intención

Processy es un fork de Archify 3.3.2. Archify se ve muy bien, y por eso es la
base, pero no sabe dibujar procesos de negocio: su tipo `workflow` solo tiene
tarjetas rectangulares. Faltan los rombos de decisión y el resto del
vocabulario de BPMN.

Queremos que Processy:

1. dibuje procesos con los elementos de BPMN 2.0;
2. acepte archivos BPMN 2.0 (`.bpmn`);
3. importe archivos de Bizagi Modeler (`.bpm`) y que se vean **igual en
   disposición**: cada elemento en la posición y tamaño que tenía en Bizagi,
   con las mismas formas BPMN, pero con la tipografía, colores, temas e
   interactividad de Archify.

## Objetivos

- Un diagrama importado se reconoce de un vistazo como el mismo diagrama de
  Bizagi: mismas posiciones, mismos tamaños, mismos recorridos de flechas.
- Soportar procesos reales de complejidad media: varios pools, flujos de
  mensaje, subprocesos enlazados, hasta ~150 elementos por diagrama.
- Un proceso descrito a un agente (sin archivo) sale con decisiones y eventos
  de inicio/fin, no solo tarjetas.
- No romper nada de lo que Archify ya hace: los diagramas existentes se
  renderizan byte a byte igual que antes.

## Fuera de alcance

- Editar diagramas en el navegador.
- Simulación o ejecución del proceso; validar que el BPMN sea semánticamente
  correcto.
- Exportar de vuelta a `.bpmn` o `.bpm`.
- Colocación automática para el tipo `bpmn` (siempre recibe coordenadas).
- Copiar los colores y el estilo visual de Bizagi.
- Otros formatos (Visio, XPDL suelto, imágenes).
- Renombrar `archify` a `processy` en el código.
- Animación de recorrido (`trace`) en el tipo `bpmn`.

## Lo que sería un fracaso aunque funcione

- Que el diagrama importado se reacomode y ya no se parezca al original.
- Que el resultado se vea como Bizagi o como bpmn.io y pierda el aspecto de
  Archify.
- Que un elemento que no entendemos desaparezca en silencio.

## Restricciones

- Los renderers de Archify no tienen dependencias en tiempo de ejecución
  (Node ≥ 18, validador generado e incluido). Se mantiene.
- Las salidas de los tipos existentes están cubiertas por pruebas "golden":
  cualquier campo nuevo debe ser opcional y, ausente, no cambiar ni un byte.
- Los archivos importados son datos no confiables (ver Seguridad).
- Seguir `CONTRIBUTING.md` y `AGENTS.md` del repo.

## Enfoques considerados

**A. Tipo nuevo `bpmn` + importadores + formas en `workflow` (elegido).**
Un tipo de diagrama número 11 con esquema JSON y renderer propios que dibuja
cada elemento donde se le indica. Dos importadores (`.bpmn` y `.bpm`)
producen ese JSON. Las mismas funciones de dibujo se ofrecen como formas
opcionales en `workflow`. Cuesta escribir a mano el dibujo de cada elemento,
y `workflow` sigue limitado a 6 columnas.

**B. Renderer directo de `.bpmn` sin JSON intermedio.** Menos código, pero
queda fuera del sistema de Archify: sin validación, sin tarjetas ni
explicaciones, y un agente no puede corregir ni enriquecer el proceso.

**C. Incrustar bpmn-js (bpmn.io) con tema propio.** Cubre todo BPMN desde el
primer día, pero añade ~1 MB a un proyecto sin dependencias, su licencia
obliga a mostrar el logo de bpmn.io, y no encaja con la exportación, los
temas ni la interactividad actuales.

El usuario eligió **A**: es la única que resuelve las dos quejas (dibujar
procesos bien e importar) conservando el aspecto de Archify.

## Diseño

### 1. Tipo de diagrama `bpmn`

Archivo fuente `*.bpmn.json`, `diagram_type: "bpmn"`, `schema_version: 1`.
Todas las coordenadas son absolutas, en las unidades del archivo de origen;
el renderer calcula el `viewBox` a partir de los límites de todo el contenido
más un margen.

Forma del JSON (los nombres exactos de campos quedan al constructor, salvo
los que reutilizan `common.schema.json`):

- `meta`: `title`, `output`, `visual_preset`, `locale`, y `source`
  (formato de origen, nombre del archivo y del diagrama; informativo).
- `pools[]`: `id`, `label`, `x`, `y`, `width`, `height`, `collapsed`.
- `lanes[]`: `id`, `pool`, `label`, `x`, `y`, `width`, `height`.
- `nodes[]`: `id`, `kind`, `x`, `y`, `width`, `height`, `label`,
  `explanation` (ya existe en common), `drilldowns` (ya existe), y según
  `kind`:
  - `event`: `position` (`start` | `intermediate` | `end`), `trigger`
    (`none`, `message`, `timer`, `link`, `terminate`, `error`, `signal`,
    `conditional`, `escalation`, `compensation`, `cancel`, `multiple`),
    `throwing` (booleano), `attachedTo` (id de la tarea, para eventos de
    borde), `interrupting`.
  - `task`: `taskType` (`none`, `user`, `manual`, `service`, `send`,
    `receive`, `script`, `businessRule`), marcadores `loop` /
    `multiInstance`.
  - `subprocess`: `collapsed`; colapsado lleva el marcador `+`; expandido se
    dibuja como marco redondeado.
  - `gateway`: `gatewayType` (`exclusive`, `parallel`, `inclusive`,
    `eventBased`, `complex`).
  - `dataObject`, `dataStore`, `annotation`, `group`.
  - `text`: bloque de texto libre (encabezado y texto con formato de
    Bizagi), dibujado como texto plano dentro de su caja.
- `milestones[]`: `id`, `label`, `x`, `y`, `width`, `height`. Son las fases
  de Bizagi: columnas de alto completo con su título arriba (el P00 tiene
  seis, "S1. Conception and Planning" … "S6. Closing"). Se dibujan como
  banda de fase detrás del resto.
- `edges[]`: `id`, `from`, `to`, `kind` (`sequence` | `message` |
  `association` | `dataAssociation`), `label`, `labelAt`, `waypoints`
  (lista de `[x, y]`, tal cual el origen), `default`, `conditional`.
- `cards[]`: igual que los demás tipos (opcional).

Reglas de dibujo:

- Las formas siguen la notación BPMN 2.0: círculo de línea fina (inicio),
  doble (intermedio), gruesa (fin); rombo con su símbolo interior; tarea
  como rectángulo redondeado con ícono de tipo arriba a la izquierda;
  objeto de datos como hoja con esquina doblada; almacén como cilindro;
  anotación como corchete abierto; pool y carril con el título vertical a la
  izquierda.
- Flujo de secuencia: línea continua con punta rellena. Flujo de mensaje:
  punteado, círculo al inicio y punta hueca. Asociación: punteado fino sin
  punta (con punta en asociaciones de datos). Las flechas pasan exactamente
  por los `waypoints`, con esquinas ligeramente redondeadas.
- El aspecto sale de las variables CSS de la plantilla de Archify, para que
  los cuatro presets y el tema claro/oscuro funcionen sin trabajo extra.
  Propuesta de tonos (decisión mía, ajustable al ver el resultado): tareas
  en el tono neutro-azulado de las tarjetas, compuertas en ámbar, inicio en
  esmeralda, fin en rosa, intermedios en el tono de mensajería, datos en el
  tono de base de datos, anotaciones y grupos neutros.
- **Texto que no cabe:** el tamaño de la caja nunca cambia. Se parte en
  líneas; si aún no cabe se reduce la fuente hasta un mínimo legible; si
  aún no cabe se recorta con puntos suspensivos y el texto completo queda en
  el detalle del elemento. El renderer emite un aviso por cada recorte.
- Etiquetas externas (eventos, compuertas, datos): en la posición que trae
  el origen cuando existe; si no, centrada debajo.
- Interactividad: la existente. Clic en un elemento abre su detalle con
  `explanation`; un subproceso con `drilldowns` navega al diagrama hijo;
  zoom, desplazamiento, temas y exportación SVG/PNG como en los demás tipos.

### 2. Importadores

Un comando nuevo:

```
archify import bpmn <archivo.bpmn | archivo.bpm | carpeta> <carpeta-salida>
```

Escribe un `*.bpmn.json` por diagrama y, por defecto, renderiza cada uno a
HTML con el renderer del punto 1. Los nombres de archivo salen del nombre del
diagrama, normalizados y sin colisiones.

**`.bpmn` (BPMN 2.0 XML).** Lee la semántica del `process` /
`collaboration` y la geometría de `BPMNDiagram` (`BPMNShape` con `Bounds`,
`BPMNEdge` con `waypoint`, `BPMNLabel`). Los archivos de referencia traen un
diagrama por archivo; si hay varios `BPMNDiagram`, uno por salida.

**`.bpm` (Bizagi nativo).** Es un zip; cada diagrama es un `.diag` (otro zip)
con un `Diagram.xml` en XPDL 2.2. Se leen `Pools`, `Lanes`, `Activities`
(tareas, `Route` = compuerta, `Event`, `SubFlow`), `Transitions`,
`MessageFlows`, `Associations`, `Artifacts`, `DataObjects`,
`DataStoreReferences`, con sus `NodeGraphicsInfo` y `ConnectorGraphicsInfo`.
Un `.bpm` puede traer decenas de diagramas (31 en los de referencia).

Comunes a los dos:

- La documentación del elemento pasa a `explanation` como texto plano (Bizagi
  la guarda como HTML; se quitan las etiquetas). El resto de propiedades
  propias de Bizagi se ignora.
- Un subproceso que apunta a otro diagrama del mismo archivo o de la misma
  carpeta importada recibe un `drilldowns` al HTML correspondiente. Si el
  destino no se puede resolver, queda como subproceso sin enlace y se avisa.
- Un elemento desconocido o sin geometría **no se descarta en silencio**: si
  tiene límites se dibuja como caja genérica con su nombre; en todo caso se
  lista en un resumen al final de la importación.
- Los colores y fuentes del origen se ignoran.
- **La verdad es lo que Bizagi dibuja, no lo que el archivo dice
  literalmente.** Un `.bpmn` exportado por Bizagi (se detecta por el espacio
  de nombres `bizagi.com`) trae dos desajustes conocidos que el importador
  corrige: los carriles vienen con `x` relativa al pool (hay que sumarle la
  `x` del pool) y aparece un `BPMNShape` para el pool oculto por defecto de
  Bizagi (700×350 en 30,30; en el `.bpm` es `BoundaryVisible="false"`), que
  no se dibuja. La prueba de fidelidad compara contra los valores ya
  corregidos.
- Un `.bpmn` de otra herramienta (Camunda, bpmn.io…) es entrada soportada y
  se lee literalmente según el estándar, sin correcciones.
- Las fases, el encabezado y el texto con formato solo existen en el `.bpm`
  (el `.bpmn` exportado los pierde). La prueba de paridad entre formatos se
  define sobre los elementos que ambos formatos traen.

### 3. Formas en `workflow`

Los nodos de `workflow` aceptan un campo opcional `shape`: `card` (por
defecto), `decision` (rombo), `start`, `end` (círculos). Usan las mismas
funciones de dibujo del punto 1. El motor de colocación y enrutado **no se
toca**: sigue tratando el nodo como su caja. Como el motor reparte los
extremos de las flechas a lo largo del lado cuando hay varias (pasos de
12 px), al dibujar se ajusta cada extremo hasta el contorno real de la forma
(se alarga o recorta el último tramo), para que ninguna flecha quede
flotando. La etiqueta va dentro de la forma; los nodos con `shape:
"decision"` usan un tamaño por defecto mayor mediante los campos `width` /
`height` que el esquema ya tiene, y el texto sigue la regla de "texto que no
cabe". Sin `shape`, la salida es idéntica byte a
byte a la actual. `SKILL.md` y el contrato de autoría se actualizan para que
el agente use `decision` en las bifurcaciones.

### 4. Registro del tipo

`bpmn` se añade donde hoy se enumeran los tipos: validadores generados,
`shared/cli.mjs`, `bin/archify.mjs`, `bin/preview.mjs`,
`shared/svg-export.mjs`, `scripts/render-examples.mjs`, el enum de tipos en
`common.schema.json` (incluido el de `drilldownTarget.diagram_type`), README
del renderer, `SKILL.md` y `schemas/README.md`. `explanation` se define en el
esquema `bpmn` con el mismo límite que usan los demás (1200 caracteres); el
importador recorta la documentación más larga y lo avisa.

Los estilos BPMN viven en el renderer, no en la plantilla compartida, para
que las salidas "golden" de los otros tipos no cambien. Las comprobaciones
de calidad de trazado (`check`, `browser-check`) son solo avisos para
`bpmn`, porque su geometría viene dada y no se puede "reparar".

**Listo significa** (Processy es un fork propio que sigue su camino): los puntos de
esta sección más `pnpm run test:full` en verde. No incluye el procedimiento
de publicación de Archify: READMEs traducidos, sitio web, galería, guía,
`llms.txt`, ni el requisito de acordar el cambio con los mantenedores de
Archify. `archify.zip` se regenera solo si alguna prueba lo exige.

### Seguridad

Los archivos importados no son de confianza:

- límites de tamaño al descomprimir (por entrada y total) y de número de
  entradas; el contenido se lee en memoria, nunca se extrae a disco por la
  ruta que dice el zip;
- el XML se procesa sin DTD ni entidades externas;
- todo texto de origen se escapa al escribir SVG/HTML; la documentación HTML
  de Bizagi se reduce a texto plano.

## Cómo se comprueba

- **Fidelidad:** para cada elemento importado, sus límites en el SVG
  coinciden con los del origen, y cada flecha pasa por sus puntos de origen.
  Prueba automática sobre los archivos de referencia.
- **Paridad entre formatos:** el mismo diagrama importado desde `.bpm` y
  desde su `.bpmn` equivalente produce la misma geometría.
- **Vista:** comparación visual del proceso "Atención en consultorio" con la
  imagen que exportó Bizagi, y del macroproceso P00 (150 elementos) en tema
  claro y oscuro.
- **No regresión:** las pruebas "golden" existentes pasan sin cambios.
- Importadores: pruebas con archivos pequeños propios que cubren cada tipo de
  elemento, más archivos malformados y un zip sobredimensionado.

Archivos de referencia: una selección de
`talitadalbosco/Public-Works-Macroprocess` (CC BY 4.0, con atribución en
`test/fixtures/bpmn/public-works/ATTRIBUTION.md` (no en THIRD_PARTY_NOTICES.md: ese archivo se incrusta en cada HTML generado y cambiarlo altera todas las salidas existentes)) como fixtures. Los `.bpm` de
`alvarezayelen11/BPM_Procesos_Modelados_en_Bizagi` no tienen licencia: se
usan solo como referencia local y no se copian al repo.

## Orden de construcción

1. Esquema y renderer `bpmn` con un ejemplo escrito a mano que use todos los
   elementos.
2. Importador `.bpmn`.
3. Importador `.bpm`.
4. Formas en `workflow`.
5. Registro, documentación y `SKILL.md`.

Cada paso deja algo que se puede ver y probar por separado.

## Queda al constructor

- Nombres exactos de campos y la estructura interna del renderer.
- Cómo leer XML y zip sin añadir dependencias al núcleo: parser mínimo
  propio y lector de zip sobre `node:zlib`, o colocar los importadores como
  módulo aparte (como `modules/code-analysis`, que ya trae un `DOMParser`
  empaquetado).
- Tamaño mínimo de fuente, radios, grosores y el detalle de cada ícono.
- Si `shape` en `workflow` se admite solo en `schema_version: 2` o en ambos.
- Qué archivos concretos de Public-Works entran como fixtures (pocos y
  pequeños, más el P00).

## Riesgos conocidos

- La tipografía de Archify es más ancha que la de Bizagi: en diagramas
  densos habrá etiquetas reducidas o recortadas. Es el punto donde "verse
  igual" más puede flaquear y conviene revisarlo pronto con el P00.
- Solo tenemos archivos de Bizagi Modeler 2.x–4.x de tres autores; otras
  versiones pueden guardar detalles distintos.
- Los eventos de borde y las tareas con ícono de tipo solo los vimos en
  imágenes (GSU), no en un archivo fuente: su lectura desde `.bpm`/`.bpmn`
  está diseñada según el estándar pero no verificada contra un archivo real.
