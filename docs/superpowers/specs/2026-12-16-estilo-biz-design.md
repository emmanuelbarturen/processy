# Processy: estilo `biz` e íconos BPMN del builder

Fecha: 2026-12-16. Estado: aprobado por Emmanuel el 2026-12-16.

## Para qué

Emmanuel diseñó un builder de procesos (una maqueta HTML, fuera de este repo) y en él condensó dos cosas: un juego
de íconos BPMN propio y un conjunto corto de elementos que alcanza para dibujar sus procesos reales. Quiere que
Processy hable ese mismo lenguaje visual: que un mapa BPMN hecho por Processy se vea como el ejemplo de la maqueta,
en íconos y en colores, y que al dibujar un proceso se use ese conjunto de elementos.

Hoy no pasa. Processy dibuja sus propios íconos BPMN y toma los colores de cuatro estilos (`classic`,
`signal-flow`, `blueprint`, `editorial`) pensados para diagramas técnicos; ninguno usa el color fijo por tipo de
elemento del ejemplo (inicio verde, tarea azul, compuerta amarilla, evento ocre, fin rojo).

## Qué se entrega

1. **Un quinto estilo, `biz`**, junto a los cuatro existentes, en claro y en oscuro. Se elige igual que los demás:
   `visual_preset` en el JSON, el menú de estilos del visor (y la tecla `S`), la opción `preset` del marco de
   proceso (`renderProcessEmbed`) y las exportaciones.
2. **El juego de íconos BPMN del builder reemplaza al de Processy, en los cinco estilos.** Es un solo juego: no
   quedan íconos viejos ni dos variantes.
3. **El conjunto recomendado de elementos**, escrito en la guía de autoría, para que quien dibuje un proceso desde
   una descripción use esos 20 elementos por defecto.
4. Documentación, registro de cambios y archivos generados al día.

## Qué no se hace

- `classic` sigue siendo el estilo por defecto. Ningún diagrama cambia de estilo por su cuenta.
- No cambian tamaños, posiciones ni rutas: siguen saliendo del acomodo automático o de las coordenadas dadas.
- No se agregan tipos al esquema (inicio paralelo múltiple, compuertas de arranque basadas en eventos, actividad de
  llamada con forma propia, imagen, caja de encabezado). Ninguno está en el conjunto recomendado.
- No se restringe el esquema ni el importador: un `.bpmn` o un `.bpm` de Bizagi con elementos fuera del conjunto se
  sigue leyendo y dibujando completo.
- No se traen a Processy los nombres ni las descripciones en español de los elementos; ese catálogo vive fuera.
- No se toca ninguna aplicación que use Processy. Que una aplicación anfitriona elija `biz` es trabajo aparte.

## Qué sería un fracaso aunque funcione

- Que alguno de los cuatro estilos existentes cambie de colores.
- Que al cambiar de estilo en el visor queden íconos de un juego con colores de otro, o íconos ilegibles.
- Que un mapa BPMN en `biz` no se reconozca al lado del ejemplo de la maqueta.
- Que entre al repo, que es público, contenido privado de la maqueta: nombres de procesos, de agentes, de empresas
  o capturas del ejemplo. Del diseño solo entran los íconos (geometría) y los colores.

## Decisiones tomadas

Las dos primeras las eligió Emmanuel entre alternativas; el resto son decisiones de quien escribe este diseño y
están marcadas para que las pueda corregir.

### Dónde vive el aspecto (elegido por Emmanuel)

- **Aspecto único de BPMN:** todo mapa BPMN usaría los colores del ejemplo sin importar el estilo. Garantiza un solo
  aspecto, pero BPMN dejaría de seguir los estilos.
- **Un estilo nuevo (elegido):** se suma `biz` y los otros cuatro siguen como hoy. Es más que mantener, y cada
  diagrama o aplicación tiene que elegirlo.

### Qué pasa con los íconos (elegido por Emmanuel)

Un estilo en Processy solo cambia colores, líneas y tipografía, y se cambia en vivo; los íconos se dibujan en
código, iguales para todos.

- **Íconos del builder en todos los estilos (elegido):** un solo juego. Los mapas BPMN de los otros cuatro estilos
  también cambian de íconos; se acepta.
- Dos juegos, uno por estilo: cada mapa llevaría los dos dibujos. Descartado: duplica el peso y el mantenimiento.
- Íconos fijados al generar el mapa: descartado, porque cambiar de estilo en el visor dejaría mezclas.

### Decisiones de quien escribe (corregibles)

- **`biz` vale para todos los tipos de diagrama**, como cualquier estilo, así que necesita su paleta completa.
- **La compuerta exclusiva se dibuja vacía**, sin la X, en los cinco estilos, porque así es en el ejemplo. BPMN
  admite las dos formas. La opción `marker` de `gatewayShape` deja de tener efecto para la exclusiva.
- **El color del símbolo:** en `biz` el símbolo de un nodo toma el color de trazo de su tipo (azul en una tarea,
  rojo en un fin), como en el ejemplo. En los otros cuatro estilos conserva las clases de color de hoy (los de línea,
  el color de las flechas; los rellenos, el de texto), para cambiarlos lo menos posible.
- **Los 20 elementos son una recomendación, no un límite.** La tarea sin tipo queda fuera a propósito.
- **`biz` no se agrega al visor de deltas** (`archify/delta/architecture-delta.mjs`), que tampoco incluye `editorial`.
- **Textos del menú:** nombre «Biz»; pista en inglés «Business process colours» y en español «Colores de proceso de
  negocio»; las demás lenguas, su traducción. La palabra «Bizagi» no se usa en ningún texto.

## El estilo `biz`

### Claro

Valores tomados del ejemplo. Los nombres son las variables que ya define cada estilo en `viewer/viewer.css`.

| Uso | Variable | Valor |
| --- | --- | --- |
| Fondo del diagrama | `--bg`, `--mask` | `#FFFFFF` |
| Campo de puntos del lienzo | `--canvas-dot`, `--grid` | `#E2E7EC` |
| Paneles | `--panel`, `--panel-border` | `#FFFFFF`, `#E4E4DF` |
| Texto | `--text`, `--text-muted` | `#0E1116`, `#6B6F76` |
| Líneas y flechas | `--arrow`, `--lane-stroke` | `#2A2E35` |
| Franja del nombre de pool y carril | (nueva, ver abajo) | `rgba(14, 17, 22, 0.035)` |
| Énfasis (selección, foco) | `--arrow-emphasis` | `#6C3DF4` |
| Tarea y subproceso | `--frontend-fill`, `--frontend-stroke` | `#E6EFFB`, `#2F67B1` |
| Evento de inicio | `--backend-fill`, `--backend-stroke` | `#E4F2B2`, `#8DA62A` |
| Compuerta | `--cloud-fill`, `--cloud-stroke` | `#FFFBC4`, `#B3A230` |
| Evento intermedio | `--messagebus-fill`, `--messagebus-stroke` | `#FBF4D0`, `#A68B2C` |
| Evento de fin | `--security-fill`, `--security-stroke` | `#F4B3B3`, `#A3262B` |

La correspondencia entre tipo BPMN y variable es la que ya usa `TONE` en `archify/renderers/bpmn/bpmn-shapes.mjs`;
no cambia.

El ejemplo no define color para datos (`--database-*`) ni para elementos externos o genéricos (`--external-*`).
Propuesta: datos en violeta apagado (`#EFEAFB`, `#6B55B0`) y externos en gris neutro (`#F1F1EE`, `#6B6F76`). El
resto de variables del estilo (`--text-dim`, `--text-faint`, barra de herramientas, `--arrow-security`,
`--arrow-dashed`, `--edge-label`) las deriva quien construye de estos valores, cumpliendo los mismos mínimos de
contraste que los otros estilos.

**Contraste (elegido por Emmanuel).** Los trazos de inicio, compuerta y evento intermedio del ejemplo tienen poco
contraste sobre blanco (entre 2,3:1 y 3,3:1; los otros estilos no bajan de 3,2:1). En los mapas BPMN se usan tal
cual, en las formas y en los símbolos: ahí manda el ejemplo. Donde un color de tipo se usa como color de texto, que
es en los demás tipos de diagrama (clases `t-backend`, `t-cloud` y similares), `biz` usa una versión más oscura del
mismo matiz que cumpla el contraste de texto que cumplen los otros estilos. `biz` entra en las pruebas de contraste
de texto existentes; el trazo y el símbolo de esos tres tipos en un mapa BPMN son la excepción documentada. Se
descartó copiar la paleta en todo (texto ilegible fuera de BPMN) y oscurecer los tres colores (deja de ser el
ejemplo).

Además de los colores, en `biz`:

- Los rellenos son opacos, como en el ejemplo, no translúcidos.
- El lienzo lleva el campo de puntos que ya usa `classic`, con el color de la tabla.
- **Pool y carril:** el cuerpo del pool va sin relleno y solo la franja del nombre (la del pool y la de cada carril)
  lleva el tinte de la tabla. Hoy no existe esa franja como elemento: `--lane-fill` pinta el pool entero. Se agrega
  al dibujo un rectángulo para la franja, con clase propia. En los cuatro estilos existentes esa franja es
  transparente y el pool conserva su relleno actual, así que su aspecto no cambia aunque cambie el marcado.
- La caja de la tarea conserva su forma actual (radio 8, trazo 1,5); es código común a los cinco estilos.
- **Tipografía (elegido por Emmanuel):** en los mapas BPMN, `biz` usa la sans del sistema
  (`-apple-system, "Inter", "Segoe UI", sans-serif`), como el ejemplo. Los demás tipos de diagrama conservan en
  `biz` la letra de siempre (JetBrains Mono). El corte de los textos se sigue calculando como hoy; la sans es más
  angosta, así que el texto cabe. Se acepta que una exportación a PNG o SVG de un mapa BPMN en `biz` dependa de las
  letras instaladas en cada máquina. Se descartó la sans en todos los tipos (obliga a revisar desbordes en los once)
  y conservar la mono (la letra no sería la del ejemplo).
- El nombre del pool va en negrita; las etiquetas de las flechas, en el color de texto apagado con halo del color
  de fondo.
- El flujo de secuencia es una línea continua con punta rellena; el flujo de mensaje, una línea de guiones con
  círculo hueco al salir y punta hueca al llegar. Processy ya dibuja las dos así; solo toman el color de `biz`.
- Sin adornos propios de otros estilos: sin placa, sin insignia de estilo, sin brillo ni sombras en los nodos.

### Oscuro

El ejemplo solo existe en claro. La versión oscura se deriva: mismo matiz por tipo, fondo oscuro neutro, rellenos
oscuros del matiz del tipo y trazos aclarados hasta cumplir el contraste que cumplen los otros estilos en oscuro.
Los valores exactos los propone quien construye y Emmanuel los aprueba viendo una captura.

## Los íconos

La referencia es `docs/superpowers/specs/2026-12-16-estilo-biz-iconos.md`: la copia textual del juego del builder,
en una cuadrícula de 24 × 24 con trazo de 1,5. Se portan a `bpmn-shapes.mjs` conservando la geometría; cómo se
escalan y colocan dentro de la caja de cada nodo lo decide quien construye, con estas reglas:

| En Processy | Símbolo del builder |
| --- | --- |
| Evento, `trigger` `message`, `timer`, `link`, `terminate`, `error`, `signal`, `escalation`, `compensation`, `cancel`, `multiple` | `GLYPH` del mismo nombre |
| Evento, `trigger: conditional` | `GLYPH.condition` |
| Tarea, `taskType` `user`, `manual`, `service`, `script` | `GLYPH` del mismo nombre |
| Tarea, `taskType: receive` / `send` | `GLYPH.message` / `GLYPH.messageFilled` |
| Tarea, `taskType: businessRule` | `GLYPH.rule` |
| `loop: standard` | `GLYPH.loop` |
| `loop: multiParallel` / `multiSequential` | `GLYPH.multiInstance`, y el mismo girado 90° |
| Subproceso cerrado | `GLYPH.subprocess` |
| Compuerta `exclusive`, `parallel`, `inclusive`, `eventBased`, `complex` | el interior de `gateway-none` (vacío), `gateway-parallel`, `gateway-or`, `gateway-eventbased`, `gateway-complex` |

- **Marcos de evento:** inicio con un aro fino, intermedio con dos aros, fin con un aro grueso, en las proporciones
  de `FRAME`. El evento que no interrumpe sigue con el aro punteado, como hoy.
- **Símbolo relleno o de línea:** se conserva la regla actual de Processy: relleno en los eventos de fin y en los
  que lanzan (`throwing`), de línea en los que esperan. El relleno usa la variante `k` del símbolo.
- **Colocación:** en un evento o una compuerta el símbolo va centrado y a la escala del nodo, como en el ejemplo.
  En una tarea va arriba a la izquierda; en un subproceso, el `+` abajo al centro; los marcadores de bucle, abajo
  al centro, como hoy.
- **Trazo:** el grosor del símbolo se ve parejo (cercano a 1,5 px) en cualquier tamaño de nodo, también en las
  exportaciones a PNG y SVG.
- **Sin cambio de forma:** objeto de datos, almacén de datos, anotación, grupo, texto y genérico conservan su
  dibujo actual; son cajas que se estiran y el builder solo tiene de ellos un ícono de botón.
- **En el marco de proceso**, cuando la aplicación anfitriona pinta un nodo con un tono de estado, el símbolo sigue
  siendo legible sobre los nueve tonos, en claro y en oscuro.

## El conjunto recomendado

Se agrega a la guía de autoría (`archify/SKILL.md` o `archify/references/authoring-contract.md`, donde hoy se
explica cómo escribir un `bpmn`) y a `archify/renderers/bpmn/README.md`. Dice que un proceso descrito con palabras
se dibuja por defecto con estos elementos, y que los demás siguen siendo válidos cuando el proceso los necesita:

| Grupo | Elementos |
| --- | --- |
| Inicio | `trigger` `none`, `timer`, `message` |
| Tarea | `taskType` `user`, `service`, `send`, `script`, `businessRule` |
| Subproceso | `subprocess` cerrado |
| Compuerta | `gatewayType` `exclusive`, `parallel` |
| Evento intermedio | `trigger` `timer`, `message`, sueltos o pegados a una tarea |
| Fin | `trigger` `none`, `message`, `error` |
| Flujos | `sequence`, `message` |
| Participantes | `pools`, `lanes` |

## Dónde toca

Lista de partida, tomada de `origin/main` en `189f7aeb`; quien construye la completa buscando `signal-flow` y
`editorial` en el repo.

- La lista de estilos: `archify/schemas/common.schema.json` (y los validadores generados),
  `archify/embed/index.mjs`, `archify/renderers/shared/svg-bake.mjs`, `viewer/template.source.html` (menú, lista
  `PRESETS`, muestra de color), `viewer/motion-governor.js`, `viewer/export.js`, `archify/story/`,
  `archify/recipes/scenarios.mjs`.
- Los colores y reglas del estilo: `viewer/viewer.css`, `archify/renderers/shared/node-card-style.mjs`.
- Los textos del menú: todos los archivos de `archify/locales/`.
- Los íconos: `archify/renderers/bpmn/bpmn-shapes.mjs` y lo que lo usa (`bpmn-compiler.mjs`, `viewer/process-frame.js`
  si depende de la estructura del símbolo).
- Documentación: `archify/renderers/bpmn/README.md`, `archify/schemas/README.md`,
  `archify/references/authoring-contract.md`, `CHANGELOG.md` y los README de la raíz si enumeran los estilos.
- Generados: plantilla del visor, bundle del marco, demo del marco, ejemplos y goldens, según
  `CONTRIBUTING.md` («Packages and generated artifacts»). `pnpm run test:generated` debe pasar.

## Cómo se comprueba

- Pruebas: `biz` aceptado en el esquema y en `renderProcessEmbed`, y un estilo desconocido sigue rechazado; las
  pruebas de formas BPMN actualizadas al juego nuevo; los goldens BPMN regenerados y revisados uno por uno, no solo
  reemplazados.
- Los cuatro estilos existentes: sus variables de color quedan idénticas (comparación de `viewer.css` antes y
  después) y un diagrama que no es BPMN se ve igual en cada uno.
- Aceptación visual, que da Emmanuel: capturas de un mismo mapa BPMN en `biz` claro y oscuro, y en `classic` para ver
  los íconos nuevos fuera de `biz`. El mapa de prueba es propio de este repo y de contenido neutro: un pool con dos
  carriles, inicio de temporización, tareas de servicio, envío, usuario y regla de negocio, compuertas exclusivas,
  fin simple y fin de error. La captura de `biz` claro se compara con el ejemplo de la maqueta, que Emmanuel tiene
  en su máquina y no se copia al repo.

## Entrega

Rama `feat/biz-style`, creada desde `origin/main`. Se fusiona cuando Emmanuel lo pida.
