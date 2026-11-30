# Processy: BPMN desde una descripción

Fecha: 2026-11-30. Estado: aprobado por Emmanuel el 2026-11-30.

## Para qué

Emmanuel quiere que Processy funcione como Archify, pero para procesos BPMN 2.0: le describes un proceso a tu
agente (Claude, Claude Code, Codex y similares) y recibes el diagrama BPMN interactivo. Hoy eso no pasa. El tipo
`bpmn` solo dibuja coordenadas que ya vienen dadas, así que sirve para archivos importados; un proceso descrito con
palabras sale como diagrama de flujo (`workflow`), sin notación BPMN.

El README y la landing publicados ponen el foco en importar archivos, sobre todo de Bizagi. Emmanuel lo corrigió:
importar es una función, no el centro. El centro es describir y obtener BPMN, con instalación y uso simples.

Quién lo usa: alguien con un agente de código que quiere documentar o explicar un proceso de negocio, incluidos los
que cruzan mensajes con un cliente o un proveedor externo.

## Objetivos

1. Un archivo `bpmn` sin coordenadas se dibuja solo: Processy calcula posiciones y flechas.
2. Cubre procesos con varios participantes y mensajes entre ellos (pedido por Emmanuel).
3. La skill manda al agente a usar `bpmn` cuando le describen un proceso de negocio.
4. README (inglés y español) y landing (español e inglés) cuentan eso: qué es, que está pensado para modelos de
   lenguaje, cómo se instala y cómo se usa, de forma simple. Importar `.bpmn` y Bizagi `.bpm` baja a una línea.

## Fuera de alcance

- Eventos pegados al borde de una tarea, subprocesos abiertos, objetos y almacenes de datos, notas, grupos e hitos
  en el modo sin coordenadas. El importador y el dibujante los siguen manejando cuando traen coordenadas.
- Acomodar archivos `.bpmn` importados que no traen posiciones (`test/fixtures/bpmn/own/no-di.bpmn`). Es un
  siguiente paso natural, no parte de esto.
- Editar el diagrama arrastrando elementos.
- Cambios en el visor, en el importador o en el dibujo de las formas.
- Dependencias nuevas.

## Lo que no debe pasar

- Que un archivo con coordenadas (los importados, los ejemplos actuales) cambie un solo píxel.
- Que README o landing prometan algo que la skill no hace, o muestren un ejemplo que no salió de verdad de una
  descripción.
- Cajas encimadas, o flechas que atraviesan una caja, en los ejemplos de prueba.
- Que deje de ser cierto «no hay nada que instalar».
- Lo ya acordado para README y landing sigue: no parecer el Archify oficial, créditos «Basado en» a Archify y
  BPMN 2.0, licencia y no afiliación, sin cifras ni testimonios inventados.

## Formas consideradas

- **A. Acomodo propio dentro de Processy (elegida por Emmanuel).** El agente escribe la lógica; Processy calcula las
  posiciones con código propio, como ya hace el diagrama de flujo. Sin dependencias; el resultado no depende de la
  habilidad del modelo para acomodar. Riesgo: cruces de flechas en procesos muy enredados.
- **B. Librería de acomodo (ELK o la de bpmn.io).** Algoritmo probado, pero mete una dependencia pesada en un
  proyecto que no tiene ninguna y habría que empaquetarla en la skill.
- **C. El agente coloca todo en una cuadrícula.** Lo más rápido de hacer; falla en procesos grandes porque depende
  de que el modelo acomode bien.

## Pieza 1: el formato sin coordenadas

Es el mismo `diagram_type: "bpmn"`, decidido así para no crear un tipo nuevo ni otro dibujante. Un documento está en
uno de dos modos, y mezclar es un error de validación con mensaje claro:

- **Con coordenadas** (hoy): todo trae `x`, `y`, `width`, `height` y las flechas traen `waypoints`. No cambia.
- **Sin coordenadas** (nuevo): ningún pool, carril, nodo ni flecha trae posición. Cada nodo dice a qué carril o
  participante pertenece con un campo nuevo (`lane`, o `pool` si el participante no tiene carriles).

Lo que el agente puede escribir en modo sin coordenadas:

- Participantes (`pools`) con o sin carriles (`lanes`). Un participante sin nodos se dibuja cerrado, como caja
  negra: es el caso del cliente o proveedor del que no se conocen los pasos.
- Nodos: `task` con su `taskType`, `event` de inicio, intermedio y fin con `trigger` (al menos ninguno, mensaje,
  temporizador y terminar), `gateway` exclusiva, paralela e inclusiva, y `subprocess` cerrado.
- Flechas: `sequence` (con `label`, `default`, `conditional`) dentro de un participante, y `message` entre
  participantes distintos, de nodo a nodo o de nodo a participante cerrado.
- `label`, `explanation`, `drilldowns` y `cards` como hoy.

Decisión mía: un proceso sin participantes también vale. Si no hay `pools`, los nodos van sueltos, sin `lane` ni
`pool`, y se acomodan como un solo proceso sin marco; así el pedido más simple no obliga al agente a inventar un
participante. En cuanto hay participantes, todo nodo debe decir a cuál pertenece.

Decisiones mías: el nombre exacto de los campos nuevos y cómo se distingue el modo (por ausencia de coordenadas o
con una marca explícita) quedan al constructor, con la condición de que los archivos actuales sigan validando sin
tocarlos.

## Pieza 2: el acomodo

Un paso nuevo, antes del dibujante actual (`archify/renderers/bpmn/bpmn-compiler.mjs`): recibe el documento sin
coordenadas y devuelve uno con coordenadas que cumple el esquema de hoy. El dibujante no se entera.

Reglas, aprobadas por Emmanuel en la conversación:

- Los participantes se apilan de arriba abajo, en el orden en que se declaran.
- Cada carril es una franja horizontal dentro de su participante.
- Los pasos avanzan de izquierda a derecha según el orden que dan las flechas de secuencia. Un ciclo (una flecha
  que vuelve atrás) no rompe el acomodo: la flecha de vuelta rodea.
- Las ramas de una compuerta se separan en vertical dentro del carril, y el carril crece lo necesario.
- Los mensajes van en vertical entre participantes. Hacia un participante cerrado llegan a su borde.
- Las flechas son ortogonales (tramos horizontales y verticales), no atraviesan cajas y salen y entran por lados
  coherentes con la dirección del flujo.
- Las etiquetas de flechas y los nombres de eventos y compuertas no se enciman con cajas.

Errores que el paso reporta en vez de dibujar mal: nodo sin carril o con carril inexistente, flecha de secuencia
entre participantes distintos, mensaje dentro del mismo participante, flecha hacia un id que no existe.

Tamaño objetivo (decisión mía): debe verse bien un proceso de hasta unos 20 pasos, con dos o tres participantes y
mensajes en ambos sentidos. Procesos más grandes se dibujan, pero pueden tener cruces; reducir cruces a gran
escala no es parte de esto.

Avisos (decisión mía): como hoy en `bpmn`, los hallazgos de acomodo son avisos y no bloquean la entrega. El agente
los ve y puede simplificar la descripción. Convertirlos en bloqueo se decide después, con uso real.

Los avisos de calidad que el proyecto ya tiene (`archify/renderers/shared/route-crossings.mjs`,
`route-quality.mjs`, `layout-report.mjs`) se aprovechan si encajan; el constructor decide.

El modo sin coordenadas se usa con los mismos comandos de hoy (`render-bpmn.mjs` y el flujo normal de la skill);
no hay comando nuevo.

## Pieza 3: la skill

`archify/SKILL.md` y `archify/renderers/bpmn/README.md` dicen hoy «no escribas `bpmn` a mano; usa `workflow`». Pasan
a decir: proceso de negocio descrito con palabras, usa `bpmn` sin coordenadas; archivo `.bpmn` o `.bpm`, usa el
importador como hoy. `workflow` queda para flujos técnicos, como en Archify. Se añade un ejemplo mínimo del formato
donde el agente lo lea, y se regenera `archify.zip`.

La descripción de la skill (límite de 1024 bytes) ya menciona «draw a process described in words»; se ajusta solo si
hace falta.

## Pieza 4: README y landing

Se escriben al final, cuando lo anterior funciona, con un ejemplo real: una descripción en una frase y el diagrama
que salió de ella. Ese ejemplo incluye un participante externo y un mensaje.

README (`README.md` inglés, `README.es.md` español), en este orden:

1. Nombre y una frase: Processy es como Archify, pero para procesos BPMN 2.0; describes un proceso a tu agente y
   recibes un diagrama interactivo en un solo HTML.
2. Imagen del ejemplo y enlace a la landing.
3. Una línea: hecho para modelos de lenguaje y agentes de código: Claude, Claude Code, Codex, Cursor.
4. Instalar: `npx skills add emmanuelbarturen/processy --skill processy`.
5. Usar: la frase que le dices al agente y qué recibes. Corto.
6. También hace: importa `.bpmn` y Bizagi `.bpm` (una línea, con el comando), y lo demás que hereda de Archify.
7. «Basado en» y licencia, como hoy.

Landing (`/processy/` y `/processy/en/` en el sitio de Emmanuel), mismo diseño Hallmark, tema Blueprint:

- El titular y la frase pasan a hablar de describir un proceso, no de importar un archivo.
- La demo de arriba pasa a ser el ejemplo real generado desde una descripción.
- La sección de Bizagi («Un archivo entra, 31 páginas salen») se reemplaza por el ejemplo de uso: la frase a la
  izquierda, el resultado a la derecha.
- Los pasos pasan a ser instalar la skill, describir el proceso, abrir el HTML.
- La fila «Lo que lee y lo que entrega» se ajusta: una descripción o un archivo `.bpmn`/`.bpm` entran; un HTML sale.
- El crédito CC BY del ejemplo de Bizagi se quita si ya no se muestra ningún diagrama suyo.

Decisión mía: los textos exactos los escribe el constructor y Emmanuel los ve antes de publicar. Publicar (subir a
GitHub y `bun run deploy`) se le confirma en ese momento.

## Dónde se trabaja (decisiones mías)

- Repo `processy`: en un worktree limpio, en una rama nueva que sale de `main`. No se toca el checkout principal
  (rama `bpmn-diagram-type`), que tiene trabajo de otra sesión.
- Decidido por Emmanuel: este trabajo sale de `main` y se fusiona primero. La rama `bpmn-diagram-type` (6 commits
  del visor que `main` no tiene) regenera después los ejemplos HTML y `archify.zip`. «El visor funciona igual»
  se refiere al visor de `main`.
- Sitio: `/Users/emmanuelbarturen/Sites/personal-projects/emmanuelbarturen-blog-astro`, rama nueva desde `main`.
- Pruebas con `node --test`, como el resto: un test por regla del acomodo, uno que comprueba que los ejemplos con
  coordenadas dan la misma salida que antes, y dos o tres procesos de ejemplo sin coordenadas (uno con participante
  externo y mensajes, uno con compuertas anidadas, uno con un ciclo) revisados a ojo en navegador.

## Prueba de que está hecho

- Un proceso de ejemplo con dos participantes, carriles, una compuerta y un mensaje, escrito sin coordenadas, se
  dibuja sin cajas encimadas ni flechas atravesando cajas, y el visor funciona sobre él igual que sobre uno
  importado.
- Los archivos con coordenadas producen exactamente la misma salida que antes.
- Con la skill instalada desde una copia local, pedirle a un agente «diagrama este proceso: …» produce el HTML BPMN
  sin que el agente escriba coordenadas.
- README y landing muestran ese ejemplo, y sus comandos funcionan contra el repo público.

## Orden

1. Formato y acomodo. 2. Skill. 3. README. 4. Landing.

## Lo que queda al constructor

- El algoritmo del acomodo y sus medidas (anchos, separaciones).
- Nombres de campos nuevos y cómo se marca el modo.
- Qué avisos de calidad existentes se reutilizan.
- El proceso de ejemplo y los textos exactos de README y landing.
