# Processy: nombre de instalación, README propio y landing

Fecha: 2026-11-30. Estado: aprobado por Emmanuel el 2026-11-30.

## Para qué

Processy es la versión de Emmanuel de Archify (`tt-a1i/archify`, Apache 2.0). Su valor es mostrar diagramas BPMN de
forma interactiva: se importa un `.bpmn` o un `.bpm` de Bizagi y sale un HTML navegable. Hoy el repo público
(`github.com/emmanuelbarturen/processy`) se presenta entero como Archify: README, descripción, enlace y nombre de la
skill. Quien llega no puede saber que esto es otra cosa ni cómo usarla.

Queremos que Processy tenga cara propia, dejando claro que es una modificación de Archify con enfoque en procesos.
Todo simple y sencillo.

Quién lo lee: gente que tiene procesos en BPMN (o en Bizagi) y quiere verlos o compartirlos, y gente que usa agentes
(Claude Code, Codex, Cursor) y quiere la skill.

## Objetivos

1. La skill se instala con el nombre `processy` y no choca con un Archify ya instalado.
2. Un README propio, corto, en inglés y en español (pedido por Emmanuel), que diga qué es, cómo se usa y que
   deriva de Archify.
3. Una landing en `https://emmanuelbarturen.com/processy/`, en inglés y en español (pedido por Emmanuel),
   construida con la skill Hallmark, con la demo BPMN real.
4. La acción que empujan README y landing es la misma: clonar el repo y correr el importador. Instalar como skill es
   la segunda vía.

## Fuera de alcance

- Renombrar la carpeta `archify/`, el comando `archify.mjs`, el paquete o las menciones internas de «archify».
- La skill `archify-pr`: se queda como está.
- El sitio de Archify dentro del repo (`docs/`, `website/`): no se toca ni se publica.
- README o landing en idiomas distintos de inglés y español.
- El trabajo en curso del mapa de proceso incrustado (los ~60 archivos sin commitear de la rama): no se mezcla en
  estos commits.
- Dominio, DNS o un sitio nuevo: la landing es una página más del sitio que ya existe.

## Lo que no debe pasar

- Que Processy parezca el Archify oficial, o que use su logo, sus insignias, sus patrocinadores o sus canales.
- Que se pierda la atribución: `LICENSE`, `LICENSE-MIT`, `NOTICE` y `THIRD_PARTY_NOTICES.md` se conservan intactos.
- Que un usuario de Processy reciba un aviso para «actualizar» al Archify original.
- Que README o landing den un comando que no funciona en el repo público.
- Cifras, testimonios o logos inventados en la landing.
- Que la landing rompa el build del sitio (toda página debe usar `BaseHead`; el build falla si no).

## Formas consideradas

- **A. Renombrar solo la identidad de instalación (elegida por Emmanuel).** Cambia el `name:` de la skill; la carpeta
  y el comando se quedan. Pocos archivos, y se pueden seguir trayendo mejoras del original. Comprobado en una copia
  de prueba: `npx skills add <ruta> --list` reconoce la skill como `processy` aunque la carpeta se llame `archify`.
- **B. Renombrar también la carpeta a `processy/`.** Coherente por fuera, pero toca cientos de tests y scripts y
  cada sincronización con el original trae conflictos de rutas.
- **C. Cambiar la marca en todo el repo.** Unas 10.800 menciones en 987 archivos; rompe la relación con el original
  y enreda la atribución. Descartada.

## Pieza 1: nombre de instalación

Repo: `processy`. Decidido por Emmanuel: forma A.

- `archify/SKILL.md`: `name: processy`. La descripción se reescribe para que un agente la elija ante procesos y
  archivos `.bpmn`/`.bpm`, sin dejar de mencionar los demás tipos de diagrama que sigue sabiendo hacer. El título
  del cuerpo pasa a «Processy» con una línea que diga que deriva de Archify. `metadata.author` conserva al autor
  original y añade a Emmanuel.
- El aviso de actualizaciones queda apagado en esta versión: ni consulta la red ni muestra aviso. Existe ya un
  interruptor (`ARCHIFY_UPDATE_CHECK_DISABLED=1` en `archify/scripts/check-update.mjs`) y una sección «Update
  awareness» en `SKILL.md`. El constructor elige el cambio más pequeño que lo deje apagado por defecto.
- El identificador interno del contrato de actualizaciones (`SKILL_ID`, `skill-release.json`) no se renombra salvo
  que haga falta para lo anterior.
- `archify.zip` se regenera con el script del repo para que lleve el `SKILL.md` nuevo.

Prueba de que está hecho: `npx -y skills add . --list --full-depth` desde la raíz muestra `processy` y
`archify-pr`, y `pnpm run test:changed` pasa.

## Pieza 2: README

Repo: `processy`. Dos archivos con el mismo contenido y la voz de Emmanuel (directa, sin marketing). Decisión mía:
`README.md` en inglés, porque es el que GitHub muestra y el que lee quien llega de fuera, y `README.es.md` en
español; cada uno enlaza al otro en la primera línea. Contenido, en este orden:

1. Nombre y una frase: qué es.
2. Una imagen del BPMN de ejemplo y el enlace a la landing/demo.
3. Cómo usarlo: clonar, instalar dependencias y `node archify/bin/archify.mjs import bpmn <archivo> <salida>`.
   El constructor verifica cada comando en un clon limpio antes de escribirlo.
4. Instalarlo como skill: `npx skills add emmanuelbarturen/processy --skill processy`.
5. Qué añade Processy sobre Archify: el tipo de diagrama `bpmn`, el importador de `.bpmn` y `.bpm`, y lo demás que
   exista de verdad en la rama al momento de escribir. Nada que aún no esté en el repo.
6. Una sección de créditos al estilo del «Inspired by» del README de Hallmark (pedido por Emmanuel): un título y
   una sola línea de enlaces separados por `·`, sin párrafos. Lleva dos enlaces:
   [Archify](https://github.com/tt-a1i/archify) y [BPMN 2.0](https://www.omg.org/spec/BPMN/2.0/) (el estándar de
   OMG). El título es «Basado en», no «Inspirado en» (aprobado por Emmanuel), porque Processy contiene el código de Archify
   y Emmanuel pidió dejar claro que es una modificación. Debajo, en la sección de licencia, una frase: Apache 2.0,
   trabajo derivado de Archify con cambios, sin afiliación ni respaldo de Archify ni de OMG.

Se eliminan `README_EN.md`, `README_ZH.md`, `README_JA.md` y `README_KO.md`. El título de créditos es «Basado en»
en español y «Based on» en inglés.

Aprobado por Emmanuel: unos 40 tests y scripts del repo leen los README y exigen la
estructura de Archify en cinco idiomas (por ejemplo `scripts/check-release-identity.mjs`,
`test/readme-showcase.test.mjs`, `test/readme-support.test.mjs`). Los que fallen solo por el README nuevo o por el
nombre de la skill se ajustan o se retiran, uno por uno, y se listan en el commit. No se retira ningún test que
cubra el comportamiento de los diagramas.

Además, en GitHub (lo hace Emmanuel o lo autoriza): descripción del repo y enlace apuntando a la landing, y subir
la rama para que el contenido BPMN sea público. Sin eso los comandos del README no funcionan para nadie.

## Pieza 3: landing

Repo: `/Users/emmanuelbarturen/Sites/personal-projects/emmanuelbarturen-blog-astro` (Astro 7, Cloudflare Pages,
`bun run deploy`). Decidido por Emmanuel: ruta `/processy/` y construida con Hallmark.

- Se construye sobre `main` del sitio. Emmanuel pidió fusionar `v3-editorial` a `main` y que `main` sea la
  principal; la fusión local está hecha (2026-11-30) y falta subirla a GitHub.
- Sigue el molde de `/benefi/`: `src/pages/processy/index.astro`, con marco propio si hace falta, `BaseHead` para
  la analítica y tokens propios bajo una clase en `:root`, sin tocar el resto del sitio.
- Dos idiomas. Decisión mía: `/processy/` en español (`es-PE`), como el resto del sitio, y `/processy/en/` en
  inglés. Un solo componente con el diseño y un objeto de textos por idioma; cada página enlaza a la otra y declara
  `hreflang`. La demo es la misma en ambas. El sitio no tiene hoy sistema de idiomas y no se le añade uno.
- El diseño lo decide Hallmark: reparte temas, se elige uno y Emmanuel ve la elección antes de construir. Entradas
  para Hallmark:
  - Material: la demo real `examples/bpmn-all-elements-rendered.html` (940 KB, un solo archivo), copiada a
    `public/processy/` y mostrada viva en la primera pantalla. Sin fotos, cifras, citas ni logos.
  - Audiencia: quien tiene procesos en BPMN o Bizagi; quien usa agentes de código.
  - Acción única: ir al repo para clonar y correr el importador.
  - Tono: técnico y austero (decisión mía; Emmanuel puede cambiarlo cuando Hallmark pregunte).
- Contenido: qué es, la demo, qué hace, cómo usarlo (los mismos comandos del README), y la misma línea de créditos del README
  (Archify y BPMN 2.0) con la aclaración de no afiliación.
- La revisión en navegador de Hallmark necesita `puppeteer-core` global. Decisión mía: preguntarlo al construir; si
  no se instala, corren solo los chequeos estáticos y se dice.

Prueba de que está hecho: `bun run build` pasa (incluye el chequeo de analítica), la demo carga y responde a clics
en `/processy/` en el servidor local, y el lint de Hallmark no deja fallos. Publicar (`bun run deploy`) lo hace
Emmanuel o lo pide expresamente.

## Dónde se trabaja (decisiones mías)

- En `processy` se construye en un worktree limpio, en una rama nueva que sale de la punta de `bpmn-diagram-type`.
  Los ~60 archivos sin commitear del mapa incrustado no entran. El zip y la demo de la landing salen de lo que
  esté commiteado en esa rama al momento de construir.
- «No choca» cubre solo la instalación: dos carpetas de skill distintas. Si alguien tiene Archify y Processy a la
  vez, comparten la caché de actualizaciones y las variables `ARCHIFY_*`. Es un límite conocido; con el aviso de
  actualizaciones apagado en Processy no tiene efecto visible.
- `AGENTS.md`: la regla de instalaciones se ajusta para esperar `processy` y `archify-pr` desde
  `emmanuelbarturen/processy`; si no, un agente que la siga se detiene al instalar Processy.
- `llms.txt`, `PRODUCT.md`, `SECURITY.md`, `ROADMAP.md`, `CONTRIBUTING.md` y `CHANGELOG.md` no se tocan: siguen
  describiendo Archify. El README dice que esos documentos vienen del proyecto original.
- Los workflows heredados (`release.yml`, `contributors.yml`, `star-history.yml`, `contributor-cards.yml`,
  `dsh.yml`) no se editan. En un fork GitHub Actions viene apagado hasta que el dueño lo activa; se le recuerda a
  Emmanuel no activar esos.

## Orden

1. Nombre de instalación. 2. README. 3. Fusionar a `main` y publicar. 4. Landing.

Paso 3 (decidido por Emmanuel: fusionar a `main`): la rama de trabajo se fusiona a `main` y se sube, para que
`git clone` y `npx skills add emmanuelbarturen/processy` funcionen sin indicar rama. Antes de subir se le confirma
a Emmanuel, porque publica el contenido. Después se comprueban los comandos del README contra el repo público y se
actualizan la descripción y el enlace del repo en GitHub.

La landing va al final porque enlaza al repo y copia los comandos ya verificados del README.

## Lo que queda al constructor

- El texto exacto del README y de la landing.
- El mecanismo concreto para apagar el aviso de actualizaciones.
- Qué tests se ajustan y cuáles se retiran, dentro de la regla de la pieza 2.
- La imagen del README (captura del ejemplo BPMN).
- Si la landing necesita un layout aparte o basta la página.
