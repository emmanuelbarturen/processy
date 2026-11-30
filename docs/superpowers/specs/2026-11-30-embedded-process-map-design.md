# Mapa de proceso incrustado (processy dentro de Compas)

Fecha: 2026-11-30. Estado: pendiente de aprobación.

## Para qué

Compas (app de escritorio y web del equipo; código en
`/Users/emmanuelbarturen/Sites/verifica-id-projects/multica`) dibuja hoy sus mapas de proceso con un componente propio,
`packages/views/processes/components/process-diagram.tsx`. Queremos reemplazar ese dibujo por el diagrama `bpmn` de
processy: rombos de decisión, etiquetas en las flechas, estilos visuales y el flujo animado.

El mapa de Compas no es un dibujo estático. Lleva datos vivos encima (cuántos casos hay en cada paso, dónde está un
caso, si va a tiempo) y avisa qué paso se pulsó. El diagrama nuevo tiene que hacer lo mismo, dentro de un espacio
pequeño (unos 300 px de alto) y sin nada alrededor.

Quién lo usa: el equipo, dentro de Compas, para operar procesos.

## Objetivos

1. Un **modo incrustado interactivo** del visor: solo el diagrama, sin título, barra superior, Exportar, índice, pie
   ni barra de Ruta/Lente/buscar/zoom.
2. **Estilo visual y movimiento fijados al crear el diagrama**, sin botones para cambiarlos.
3. Un **botón discreto de tema claro/oscuro** en una esquina del gráfico.
4. **Estado vivo por paso** enviado por la aplicación que lo aloja, pintado sobre cada nodo.
5. **Aviso a la aplicación** de qué paso se pulsó.
6. Una **tarjeta nueva al pulsar un paso**: nombre, quién lo hace, estado y una descripción que explique el paso.
7. Un **paquete para navegador** que arma el HTML del diagrama sin Node, para que Compas lo genere al abrir la pantalla.
8. En Compas: convertir su `diagram` al formato `bpmn` y reemplazar el dibujo actual por el diagrama incrustado en
   las dos pantallas que usan `ProcessDiagram`.

## Fuera de alcance

- El «Diagrama de todos los procesos» de Compas (`processes-diagram-page.tsx`).
- Cambiar el visor normal (el HTML completo con barra y Exportar) o los demás tipos de diagrama.
- El modo incrustado que ya existe (`?embed=1`, miniatura estática para la galería): se queda como está.
- Editar el proceso desde el diagrama.
- Guardar HTML generado en el servidor de Compas.
- La leyenda de colores: la sigue pintando Compas fuera del gráfico.

## Lo que no debe pasar

- Que el mapa nuevo muestre menos información operativa que el actual (conteos, plazo, p50, «Aquí», tonos).
- Que el mapa quede desactualizado respecto a los datos de Compas.
- Que el gráfico capture el desplazamiento de la página o robe el foco del teclado de Compas.
- Que texto venido de Compas (nombres, notas, estados) se inserte como HTML.

## Enfoques considerados

- **A. HTML generado al publicar el proceso y guardado.** Usa el visor tal cual, pero añade un paso con Node a la
  publicación, guarda unos 800 KB por proceso y el mapa queda viejo si alguien edita los pasos en Compas.
- **B. Sin `iframe`: Compas inserta el SVG y reimplementa animación, temas y tarjeta.** Liviano, pero duplica el
  visor y hay que mantener dos versiones.
- **C. `iframe` armado en el momento (elegido).** Processy publica un paquete para navegador con la plantilla del
  visor y el compilador `bpmn`. Compas convierte su `diagram` y arma el `iframe` al abrir la pantalla. El mapa siempre
  refleja los datos actuales, no se guarda nada y el `iframe` aísla estilos. Cuesta unos 800 KB en el paquete de
  Compas, una sola vez.

El usuario eligió C, y dentro de C eligió **estado vivo** (frente a «solo el dibujo») y **encajar todo el proceso en el
recuadro** (frente a desplazar o agrandar los nodos): el detalle legible lo da la tarjeta y el botón de ampliar que
Compas ya tiene.

## Prototipo de referencia

Hay un prototipo desechable que muestra el comportamiento esperado con el proceso real PRO-MKT-03 SEO. No es código a
conservar; sirve para ver el resultado. Está en la carpeta temporal de la sesión
(`scratchpad/spike/compas-simulado.html`, con `embed-inject.html` y `build.mjs`). Si ya no existe, este documento
basta.

## Parte 1 · processy

### 1.1 Modo incrustado interactivo

Un modo nuevo del visor, distinto de `data-embed="true"`. Lo activa el generador al armar el HTML (no un parámetro de
URL, porque el `iframe` se carga con `srcdoc`). En este modo:

- Se muestra solo `.diagram-container`, a todo el ancho y alto del `iframe`, sin borde, sombra ni margen.
- No existen para el usuario: barra superior, título y subtítulo, Exportar, selector de estilo, botón Fija/Activa,
  barra de Ruta/Lente/buscar/ayuda/zoom, índice de nodos, tarjetas, pie de página, radar, avisos flotantes y el
  «Pasaporte semántico».
- El diagrama **encaja entero** en el recuadro, centrado, y se reajusta si el recuadro cambia de tamaño.
- **Sin zoom ni arrastre** dentro del gráfico: la rueda del ratón desplaza la página de Compas. Ampliar es cosa de
  Compas (su diálogo de pantalla completa aloja el mismo diagrama más grande). *(Decisión mía.)*
- Al pasar el cursor o pulsar un paso **no se atenúa el resto** del diagrama. *(Decisión mía: el atenuado tapa los
  estados.)*

### 1.2 Estilo, movimiento y tema

- **Estilo visual** (`classic`, `signal-flow`, `blueprint`, `editorial`) se pasa al generar y no cambia después.
- **Movimiento** (`live` o `still`): el inicial se pasa al generar. El usuario no tiene botón para cambiarlo; la
  aplicación sí puede cambiarlo con un mensaje, sin recargar el gráfico (en Compas, una corrida empieza o termina con
  la pantalla abierta). *(Decisión mía.)*
- El movimiento gobierna solo el **flujo animado por las flechas**. El latido de «Aquí» (1.4) es independiente.
- No se leen ni se guardan preferencias del navegador en este modo.
- «Reducir movimiento» del sistema sigue mandando: con esa preferencia no hay animación aunque se pida `live`.
- **Tema:** el inicial se pasa al generar. La aplicación puede cambiarlo después con un mensaje (para seguir su propio
  tema). El botón del gráfico lo cambia solo dentro del gráfico y no se guarda. *(Decisión mía.)*
- **Botón de tema:** círculo pequeño arriba a la derecha del gráfico, casi transparente en reposo y opaco al pasar el
  cursor o recibir foco. Accesible por teclado, con nombre para lectores de pantalla.

### 1.3 Canal de mensajes

Mensajes `postMessage` entre la aplicación y el `iframe`. La forma copia la de `NodeDecoration` de Compas.

De la aplicación al diagrama:

| Mensaje | Contenido | Efecto |
|---|---|---|
| `state` | `nodes`: por id de nodo, `{ tone, detail?, stateLabel?, here?, hereStill?, action? }` | Reemplaza todo el estado pintado. Un nodo ausente queda sin estado. `nodes` vacío limpia. |
| `theme` | `theme`: `light` o `dark` | Cambia el tema del gráfico. |
| `motion` | `motion`: `live` o `still` | Enciende o apaga el flujo animado. No cierra la tarjeta. |
| `select` | `id` o `null` | Abre la tarjeta de ese paso o la cierra. No reenvía aviso de selección. |

Del diagrama a la aplicación:

| Mensaje | Contenido | Cuándo |
|---|---|---|
| `ready` | — | El gráfico terminó de cargar y puede recibir `state`. |
| `select` | `id` o `null` | El usuario pulsó un paso, o cerró la tarjeta. Se emite para cualquier nodo pulsable; la aplicación decide cuáles le importan. |
| `action` | `id` | El usuario pulsó la acción de la tarjeta de ese nodo. |

Reglas:

- `tone` es uno de: `neutral`, `agent`, `human`, `done`, `done_late`, `near_deadline`, `overdue`, `pending`,
  `external`. Un valor desconocido se trata como `neutral`.
- El diagrama solo atiende mensajes de su ventana madre; la aplicación solo los de su `iframe`. Todo mensaje lleva una
  marca fija que lo identifica como de este canal; lo demás se ignora.
- Un mensaje con forma inválida o un id que no existe se ignora sin romper nada.
- Los textos se insertan como texto, nunca como HTML, y se recortan a un largo máximo razonable.
- Un `state` que llega antes de `ready` puede perderse: la aplicación envía el estado al recibir `ready` y cada vez
  que cambia.

### 1.4 Estado sobre los nodos

- **Tono:** borde y relleno suave del nodo en el color del tono. Colores propios para tema claro y oscuro, con
  contraste suficiente en los cuatro estilos.
- **`pending`:** nodo atenuado y con borde punteado.
- **`detail`:** una línea corta bajo el nodo, en el color del tono («2 en curso · p50 4 min»). Si no cabe, se recorta
  con puntos suspensivos; el texto completo está en la tarjeta.
- **`here`:** una etiqueta pequeña sobre el nodo («Aquí», «Esperando», «3 esperan»), el nodo late y un pulso corre
  por sus flechas de llegada, como hoy en Compas. Con `hereStill` la etiqueta queda fija, sin latido ni pulso
  («Terminó aquí»).
- El latido y ese pulso no dependen del movimiento `live`/`still`. Solo «reducir movimiento» los apaga; la etiqueta
  se muestra igual.
- **`done_late`** tiene color propio, distinto de `done`. *(Decisión mía: hoy Compas los distingue con un reloj; un
  color aparte se lee mejor en pequeño.)*
- El estado nunca cambia la geometría del diagrama ni mueve nodos.
- El estado se anuncia a lectores de pantalla junto al nombre del paso.

### 1.5 Tarjeta al pulsar un paso

Reemplaza al «Pasaporte semántico» en este modo. Contenido, en este orden:

1. **Nombre** del paso.
2. **Quién lo hace:** el nombre del carril donde está el nodo. Si el nodo no está en ningún carril, se omite.
3. **Estado actual:** `stateLabel`, o `detail` si no hay `stateLabel`, con el color del tono. Sin estado, se omite.
4. **Descripción:** el campo `explanation` del nodo. Si está vacío, se omite el bloque.
5. **Acción** (opcional): si el estado del nodo trae `action: { label }`, un único enlace con ese texto. Al pulsarlo
   se emite `action`; el gráfico no navega por su cuenta. *(Decisión mía: hoy el nodo inicial de Compas enlaza a su
   autopilot o al proceso que publica el evento, y eso no debe perderse.)*

No muestra id interno, alcance, conexiones ni «copiar enlace».

Comportamiento:

- Aparece junto al paso pulsado, dentro del recuadro, sin salirse de él; si no cabe debajo, va encima.
- Se cierra con ×, con Escape, o pulsando fuera de un paso.
- Si llega un `state` nuevo con la tarjeta abierta, su estado se actualiza.
- El paso seleccionado se marca con un borde más grueso.
- Los pasos son alcanzables con Tab y se abren con Enter o Espacio.
- Si la descripción es larga, la tarjeta tiene un alto máximo y desplazamiento interno.

Pulsables: tareas, eventos, compuertas y subprocesos. No lo son los objetos de datos, notas, grupos ni textos.
*(Decisión mía.)*

### 1.6 Paquete para navegador

Un módulo que corre en un navegador, sin Node ni acceso a disco:

- Entrada: un documento `bpmn` (el mismo formato JSON que acepta el renderer) y opciones: estilo, movimiento, tema
  inicial e idioma.
- Salida: el HTML completo del diagrama en modo incrustado, como texto, listo para `srcdoc`.
- Valida el documento con el mismo esquema que el renderer y falla con un error legible si no es válido.
- Incluye la plantilla del visor dentro del paquete.
- Su salida para un documento dado es la misma que produciría el renderer de Node en modo incrustado.

El compilador `bpmn` hoy importa utilidades de `renderers/shared/cli.mjs`, que usa `node:fs`, `node:path` y
`node:crypto`. Cómo separar lo que sirve en navegador, y si se empaqueta con una herramienta o se entrega como módulos,
lo decide quien construye. El repositorio hoy no tiene empaquetador y se mantiene sin dependencias de ejecución.

El paquete se genera con un comando del repositorio y se comprueba en las pruebas que está al día, igual que la
plantilla del visor.

### 1.7 Página de prueba

Una página en el repositorio que hace de aplicación: aloja el diagrama en un recuadro pequeño, envía estados de
ejemplo («mapa general» y «un caso»), avanza un caso, cambia el tema y muestra el último paso pulsado. Sirve para
probar a mano y para las pruebas de navegador.

### 1.8 Pruebas

- El modo incrustado no muestra ninguno de los elementos listados en 1.1.
- Estilo y movimiento fijados se respetan y no dependen de preferencias guardadas.
- Cada mensaje del canal hace lo que dice 1.3, y los inválidos se ignoran.
- Los textos con marcado HTML se muestran como texto.
- La tarjeta muestra y omite cada bloque según 1.5, y no se sale del recuadro.
- El paquete para navegador produce la misma salida que el renderer de Node.

## Parte 2 · Compas

Se hace después de la Parte 1, en el repositorio de Compas, con su propio plan.

### 2.1 Conversión del mapa

Una función pura que convierte lo que hoy recibe `ProcessDiagram` (`diagram` o, si no hay, `steps`; nombres de
carriles; nodo inicial de autopilot o evento) en un documento `bpmn`:

- **Carriles** en el orden actual: Cliente, Sistema, Agente AI, Equipo. Solo los que se usan.
- **Posición:** de `lane` y `col`, como hoy. Varios nodos en el mismo carril y columna se apilan dentro del carril.
  Cada fila deja sitio bajo el nodo para la línea de estado.
- **Nodo inicial** (autopilot, evento o «sin automatización»): evento de inicio en Sistema, como hoy. Su descripción
  es lo que hoy muestra como segunda línea (horario y estado, o las suscripciones). Si hoy enlaza a algo, su estado
  lleva `action` y Compas navega al recibir `action`.
- **Sin `diagram`:** los pasos van por `position`, uno por columna, y cada `is_exception` cuelga del paso principal
  anterior, como hoy.
- **Decisiones:** el `diagram` de Compas no distingue hoy una decisión de un paso (su campo `type` solo usa
  `external`). Un nodo se dibuja como rombo si tiene dos o más flechas de salida con etiqueta. *(Decisión mía. Más
  adelante se puede añadir un `type: decision` explícito al formato.)*
- **Inicio y fin:** el nodo inicial es evento de inicio; un nodo sin flechas de salida en el camino principal es
  evento de fin. *(Decisión mía.)*
- **Flechas:** rutas en ángulo recto, con su etiqueta. Una flecha con algún extremo fuera de `mainPath` sigue
  marcándose como excepción.
- **Descripción de cada paso:** la `note` del paso cuya `key` coincide con el id del nodo; si no hay paso, el
  `sublabel` del nodo.
- **Nombre del paso:** el del paso si existe, como hoy; si no, el `label` del nodo.

### 2.2 Componente

`ProcessDiagram` conserva sus propiedades (`diagram`, `process`, `steps`, `laneLabels`, `decorate`, `onSelectStep`,
`selectedStep`, `live`, `label`) y cambia por dentro:

- Arma el HTML con el paquete de processy y lo carga en un `iframe` con `srcdoc`.
- Al recibir `ready` y cada vez que cambian los datos, envía `state` con el resultado de `decorate` por nodo.
- `onSelectStep` se llama al recibir `select` solo si el id corresponde a un paso, como hoy; `selectedStep` se envía
  como `select`.
- La tarjeta del gráfico y el panel «Entrada y salida» de Compas conviven: la tarjeta explica el paso, el panel
  muestra lo del caso. *(Decisión mía, es lo que muestra el prototipo.)*
- En el diálogo de pantalla completa, elegir un paso ya no cierra el diálogo. *(Decisión mía: cerrarlo destruiría la
  tarjeta recién abierta.)*
- `live` decide el movimiento inicial y, si cambia, se envía `motion`.
- `NodeDecoration` gana un texto `stateLabel` para la tarjeta («En curso, cerca del plazo»). `ariaLabel` no sirve
  para eso porque ya incluye el nombre del paso.
- El tema del gráfico sigue al de Compas.
- El botón de ampliar y su diálogo se conservan, alojando el mismo diagrama.
- `detail` hoy puede ser un nodo de React; al canal solo viaja texto.

El estilo visual es uno solo para todo Compas, definido en un lugar. Por defecto, `classic`. *(Decisión mía.)*

### 2.3 Cómo llega el paquete a Compas

El paquete generado se copia al repositorio de Compas como archivo, con un comando que lo actualiza desde processy.
Sin registro privado de paquetes. *(Decisión mía.)*

### 2.4 Riesgo a comprobar primero

Que Compas (escritorio y web) permita scripts dentro de un `iframe` con `srcdoc`. Compas ya carga HTML así en
`packages/views/editor/html-block-preview.tsx`, y no encontré una política de seguridad de contenido que lo impida,
pero no revisé toda la configuración de Electron. Es lo primero que se prueba en la Parte 2; si fallara, el HTML se
serviría desde una URL propia en vez de `srcdoc`.

## Lo que queda a quien construye

- Nombres de atributos, clases, archivos y de la marca del canal.
- Cómo se separa el código de navegador del de Node y cómo se empaqueta.
- Colores exactos de cada tono, respetando contraste en los dos temas y los cuatro estilos.
- Largo máximo de los textos y medidas de la tarjeta.
- El algoritmo de rutas de las flechas en la conversión de Compas.
