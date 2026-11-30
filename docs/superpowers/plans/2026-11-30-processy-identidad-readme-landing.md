# Processy: nombre de instalación, README y landing — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que Processy se instale como `processy`, tenga README propio en inglés y español, quede publicado en `main` y tenga landing bilingüe en `emmanuelbarturen.com/processy/`.

**Architecture:** Cambio mínimo de identidad (solo el `name:` de la skill y el aviso de actualizaciones; carpeta y comando siguen siendo `archify`). README nuevo que reemplaza los de Archify, retirando los chequeos que los vigilaban. Landing como dos páginas Astro que comparten un componente, diseñadas con la skill Hallmark.

**Tech Stack:** Node ≥ 18, pnpm, `node --test` (repo `processy`); Astro 7, bun, Cloudflare Pages (repo del sitio); skill `hallmark` instalada en `~/.claude/skills/hallmark`.

**Spec:** `docs/superpowers/specs/2026-11-30-processy-identidad-readme-landing-design.md`

## Global Constraints

- Repos: `processy` = `/Users/emmanuelbarturen/Sites/personal-projects/processy`; sitio = `/Users/emmanuelbarturen/Sites/personal-projects/emmanuelbarturen-blog-astro` (rama `main`).
- En `processy` se trabaja en un worktree limpio, rama `processy-identity`, creada desde la punta de `bpmn-diagram-type` (skill `superpowers:using-git-worktrees`). Los archivos sin commitear del mapa incrustado no entran en ningún commit.
- No se renombra la carpeta `archify/`, `archify/bin/archify.mjs`, el paquete, `SKILL_ID` ni `skill-release.json`. No se toca `archify-pr/`.
- `LICENSE`, `LICENSE-MIT`, `NOTICE`, `THIRD_PARTY_NOTICES.md` quedan byte a byte iguales.
- No se tocan `docs/`, `website/`, `llms.txt`, `PRODUCT.md`, `SECURITY.md`, `ROADMAP.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `.github/workflows/`.
- Processy no usa logo, insignias, patrocinadores ni canales de Archify. Ningún texto sugiere afiliación con Archify ni con OMG.
- Créditos, texto fijo: título `Based on` / `Basado en`; línea `[Archify](https://github.com/tt-a1i/archify) · [BPMN 2.0](https://www.omg.org/spec/BPMN/2.0/)`.
- Comando de instalación, texto fijo: `npx skills add emmanuelbarturen/processy --skill processy`.
- Todo comando que aparezca en README o landing se ejecuta antes de escribirlo; ninguno se copia de memoria.
- Landing: sin cifras, testimonios ni logos inventados; toda página usa `BaseHead`.
- Subir a GitHub (`git push`) y publicar el sitio (`bun run deploy`) requieren el sí de Emmanuel en el momento.
- Commits terminan con `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Review Focus

1. Archify original ya instalado en la misma máquina: instalar Processy debe dejar dos carpetas (`archify`, `processy`) sin pisar ninguna. → Tarea 1, paso 6.
2. Sin ninguna variable de entorno, `finalize` no consulta la red ni pide aviso de actualización. → Tarea 1, paso 1.
3. Clon limpio sin dependencias instaladas: el README debe decir el paso de instalación que el importador necesita de verdad, y el importador debe aceptar tanto `.bpmn` como `.bpm`. → Tarea 2, paso 1.
4. Enlaces e imágenes relativas de `README.es.md` se ven en GitHub igual que en `README.md`. → Tarea 2, paso 5.
5. La demo incrustada en la landing a 375 px de ancho: se puede usar o desplazar sin romper el ancho de la página. → Tarea 4, paso 5.

---

### Task 1: Identidad de instalación

**Files:**
- Modify: `archify/SKILL.md` (frontmatter, título, sección «Update awareness»)
- Modify: `archify/scripts/check-update.mjs:57-59` (`updatesDisabled`)
- Modify: `AGENTS.md` (sección «Live Archify installations»)
- Modify: `test/skill-installation.test.mjs`, `test/skill-metadata.test.mjs`, y los tests de actualización que dependan del valor por defecto
- Create: `test/processy-identity.test.mjs`
- Regenerate: `archify.zip` (`scripts/build-zip.sh`)

**Interfaces:**
- Produces: skill con `name: processy`; `updatesDisabled()` devuelve `true` salvo `ARCHIFY_UPDATE_CHECK_DISABLED === '0'`.

- [ ] **Step 1: Escribir el test que falla**, `test/processy-identity.test.mjs`:

```js
test('la skill se llama processy y conserva licencia y autor original', () => {
  const meta = parse(frontmatter(read('archify/SKILL.md')));
  assert.equal(meta.name, 'processy');
  assert.equal(meta.license, 'Apache-2.0');
  assert.match(meta.metadata.author, /tt-a1i/);
  assert.match(meta.metadata.author, /emmanuelbarturen/);
  assert.match(meta.description, /BPMN/);
  assert.match(meta.description, /\.bpmn/);
  assert.ok(meta.description.length <= 1024);
});

test('el aviso de actualizaciones está apagado por defecto', async () => {
  // importa check-update.mjs sin ARCHIFY_UPDATE_CHECK_DISABLED en el entorno
  // y llama a la misma función que usa finalize (la que hoy retorna silent('disabled'))
  assert.deepEqual(result, { status: 'silent', reason: 'disabled' });
});

test('SKILL.md no pide mostrar avisos de actualización', () => {
  assert.doesNotMatch(read('archify/SKILL.md'), /update\.noticeRequired/);
});
```

- [ ] **Step 2: Correrlo y verlo fallar.** `node --test test/processy-identity.test.mjs` → FAIL (`'archify' !== 'processy'`).

- [ ] **Step 3: Implementar.**
  - `archify/SKILL.md`: `name: processy`; `metadata.author: "tt-a1i; emmanuelbarturen (Processy)"`; título `# Processy`; primera línea del cuerpo: `Processy is a modification of Archify focused on business processes.` La descripción empieza por procesos y archivos `.bpmn`/`.bpm` y conserva los demás tipos de diagrama y disparadores existentes (la línea `[archify explainer: …]` no cambia de nombre). La sección «Update awareness» se reduce a una línea: las actualizaciones están apagadas en Processy.
  - `updatesDisabled()`: `return process.env.ARCHIFY_UPDATE_CHECK_DISABLED !== '0';`
  - Tests de actualización existentes que esperan una consulta real: fijar `ARCHIFY_UPDATE_CHECK_DISABLED=0` en el entorno que ya construyen. No se borra ninguno.
  - `test/skill-installation.test.mjs` y `test/skill-metadata.test.mjs`: donde afirman el nombre de la skill principal, `'archify'` → `'processy'` (incluye `--skill archify` → `--skill processy`). `archify-pr` no cambia. Los casos «well-known» que instalan desde `https://archify.si` prueban el sitio de Archify: se retiran y se listan en el commit.
  - `AGENTS.md`: la regla de descubrimiento espera `processy` y `archify-pr`, fuente por defecto `emmanuelbarturen/processy`.

- [ ] **Step 4: Verificar.** `node --test test/processy-identity.test.mjs` → PASS. `pnpm run test:changed` → PASS.

- [ ] **Step 5: Regenerar el zip.** `bash scripts/build-zip.sh`; `unzip -p archify.zip archify/SKILL.md | head -3` muestra `name: processy`.

- [ ] **Step 6: Comprobar convivencia con Archify** en un directorio temporal del scratchpad (instalación de proyecto, no global, no toca instalaciones vivas):

```bash
npx -y skills add tt-a1i/archify --skill archify --agent claude-code --copy -y
npx -y skills add <ruta-al-worktree> --skill processy --agent claude-code --copy -y
ls .claude/skills
```
Expected: `archify` y `processy`, ambas presentes. Y desde el worktree: `npx -y skills add . --list --full-depth` lista exactamente `processy` y `archify-pr`.

- [ ] **Step 7: Commit.** `feat: install the skill as processy and turn update checks off`. El cuerpo lista los tests retirados.

### Task 2: README en inglés y español

**Files:**
- Create: `README.md` (reemplaza el actual), `README.es.md`, `docs/assets/processy-bpmn.png`
- Delete: `README_EN.md`, `README_ZH.md`, `README_JA.md`, `README_KO.md`
- Modify/Delete: tests y scripts que exigen los README de Archify (lista en el paso 4)
- Create: `test/processy-readme.test.mjs`

**Interfaces:**
- Consumes: skill `processy` de la Tarea 1.
- Produces: bloque «uso» verificado (comandos exactos de clonar, instalar dependencias e importar) que la Tarea 4 copia tal cual.

- [ ] **Step 1: Verificar los comandos en un clon limpio.** `git clone <worktree> <scratchpad>/clon`, y sin instalar nada: `node archify/bin/archify.mjs import bpmn <un .bpmn del repo> out/`. Si falla por dependencias, instalar con el mínimo que funcione (`pnpm install` en la raíz) y anotar ese paso. Repetir con un `.bpm` de Bizagi de los fixtures de `test/`. Abrir el HTML resultante y confirmar que se ve el diagrama. El resultado de este paso es el bloque de uso exacto.

- [ ] **Step 2: Escribir el test que falla**, `test/processy-readme.test.mjs`:

```js
for (const [file, title] of [['README.md', 'Based on'], ['README.es.md', 'Basado en']]) {
  test(`${file}: créditos, instalación y sin marca de Archify`, () => {
    const md = read(file);
    assert.match(md, new RegExp(`^## ${title}$`, 'm'));
    assert.ok(md.includes('[Archify](https://github.com/tt-a1i/archify) · [BPMN 2.0](https://www.omg.org/spec/BPMN/2.0/)'));
    assert.ok(md.includes('npx skills add emmanuelbarturen/processy --skill processy'));
    assert.ok(md.includes('archify/bin/archify.mjs import bpmn'));
    assert.match(md, /Apache/);
    assert.doesNotMatch(md, /archify\.si|archify-lockup|trendshift|discord\.gg|img\.shields\.io/i);
    assert.ok(md.split('\n').length <= 120);
  });
}
test('cada README enlaza al otro en su primera línea con contenido', () => { /* README.md → README.es.md y viceversa */ });
test('las imágenes y enlaces relativos de ambos README existen en el repo', () => { /* resuelve cada ruta relativa */ });
test('no quedan README de Archify en otros idiomas', () => { /* README_EN/ZH/JA/KO no existen */ });
```

- [ ] **Step 3: Escribir los README.** Secciones, en este orden, mismo contenido en ambos idiomas: nombre + una frase; imagen `docs/assets/processy-bpmn.png` (captura de `examples/bpmn-all-elements-rendered.html` a 1600 px de ancho) y enlace `https://emmanuelbarturen.com/processy/` (`/processy/en/` en el inglés); uso (bloque del paso 1); instalación como skill; qué añade Processy sobre Archify (solo lo que exista en la rama: tipo `bpmn`, importador de `.bpmn` y `.bpm`); nota de que `PRODUCT.md`, `ROADMAP.md`, `SECURITY.md` y similares vienen del proyecto original; `Based on`/`Basado en`; licencia: una frase — Apache 2.0, trabajo derivado de Archify con cambios, sin afiliación ni respaldo de Archify ni de OMG. Borrar los cuatro README de otros idiomas.

- [ ] **Step 4: Ajustar o retirar lo que vigilaba el README de Archify.** Correr `pnpm run test:full`; de lo que falle, tocar solo lo que falle por el README o por el nombre de la skill. Candidatos conocidos: `scripts/check-release-identity.mjs` (quitar las comprobaciones de README, dejar las demás), `test/readme-showcase.test.mjs`, `test/readme-support.test.mjs`, `test/release-identity.test.mjs`, `test/llms-txt.test.mjs`, `test/cursor-onboarding.test.mjs`, `scripts/build-readme-showcase.mjs`. Regla: no se retira ningún test que ejerza un renderizador, el importador o el visor. Cada archivo retirado o ajustado va en el cuerpo del commit con una línea de por qué.

- [ ] **Step 5: Verificar.** `node --test test/processy-readme.test.mjs` → PASS. `pnpm run test:full` → PASS, o los únicos fallos son los que ya fallaban en la punta de `bpmn-diagram-type` antes de este plan (comparar con una corrida base y decirlo).

- [ ] **Step 6: Commit.** `docs: Processy README in English and Spanish`.

### Task 3: Fusionar a `main` y publicar

**Files:** ninguno nuevo.

**Interfaces:**
- Consumes: rama `processy-identity` con las Tareas 1 y 2.
- Produces: `main` público con Processy; URL del repo usable por la Tarea 4.

- [ ] **Step 1: Fusionar en local.** `git checkout main && git merge --no-ff processy-identity`. Si `main` local tiene cambios sin commitear o diverge de `origin/main`, parar y decirlo.
- [ ] **Step 2: Verificar antes de subir.** `pnpm run test:changed` → PASS; `npx -y skills add . --list --full-depth` → `processy`, `archify-pr`.
- [ ] **Step 3: Pedir el sí de Emmanuel y subir.** `git push origin main`. No se activa GitHub Actions; se le recuerda no activar `release.yml`, `contributors.yml`, `star-history.yml`, `contributor-cards.yml`, `dsh.yml`.
- [ ] **Step 4: Verificar contra el repo público**, en un directorio del scratchpad: `git clone https://github.com/emmanuelbarturen/processy` + el bloque de uso del README → produce el HTML; `npx -y skills add emmanuelbarturen/processy --list` → lista `processy`.
- [ ] **Step 5: Metadatos del repo.** `gh repo edit emmanuelbarturen/processy --description "Interactive BPMN process diagrams as a single HTML file. A modification of Archify focused on processes." --homepage "https://emmanuelbarturen.com/processy/"`.

### Task 4: Landing bilingüe con Hallmark

**Files (repo del sitio, rama `main`):**
- Create: `src/pages/processy/index.astro` (es-PE), `src/pages/processy/en/index.astro` (en)
- Create: `src/components/processy/Landing.astro` (diseño; recibe `lang: 'es' | 'en'`), `src/data/processy.ts` (textos por idioma, URL del repo, comandos)
- Create: `public/processy/demo.html` (copia de `examples/bpmn-all-elements-rendered.html` de `main` de processy)
- Los archivos de tokens y base que genere el scaffold de Hallmark, junto al componente.

**Interfaces:**
- Consumes: bloque de uso verificado de la Tarea 2; repo público de la Tarea 3.
- Produces: rutas `/processy/` y `/processy/en/`.

- [ ] **Step 1: Invocar la skill `hallmark`** con este encargo y seguir su flujo completo (pre-flight, picks, hero primero, sweep). Respuestas ya decididas a su pregunta única:
  - Material: el producto real, `public/processy/demo.html`, vivo en la primera pantalla; capturas con su `capture.mjs` si las necesita. Sin fotos, cifras, citas ni logos.
  - Audiencia: quien tiene procesos en BPMN o Bizagi y quiere verlos o compartirlos; quien usa agentes de código.
  - Acción única: ir a `https://github.com/emmanuelbarturen/processy`.
  - Tono: técnico y austero.
  - Las reglas de Hallmark mandan sobre el aspecto; las de este plan mandan sobre contenido, rutas y `BaseHead`.
  Mostrar a Emmanuel el bloque «Picks» (tema elegido) antes de construir más allá del hero.

- [ ] **Step 2: Estructura.** Molde de `src/layouts/Benefi.astro`: `<html lang>` con clase propia `processy`, `BaseHead` con `siteFonts={false}` si Hallmark trae sus fuentes, tokens redefinidos bajo `html:root.processy`. Ambas páginas renderizan `<Landing lang=… />`. Cada una declara `<link rel="alternate" hreflang="es|en|x-default">` y enlaza visiblemente a la otra. Contenido por idioma en `src/data/processy.ts`: qué es, demo, qué hace, cómo usarlo (bloque de la Tarea 2 + comando de instalación fijo), `Basado en`/`Based on` con la línea de créditos y la frase de licencia y no afiliación.

- [ ] **Step 3: Demo.** `<iframe src="/processy/demo.html" title="…" loading="lazy">` con alto fijo y `max-width: 100%`; un enlace «abrir la demo a pantalla completa» al mismo archivo. `demo.html` es HTML estático en `public/`; comprobar tras el build que el chequeo de analítica del sitio (`astro.config.mjs`, hook `analitica-en-todas`) no lo rechaza; si lo rechaza, servirlo con otra extensión no es aceptable: excluir `processy/demo.html` en ese hook con una línea y un comentario del porqué.

- [ ] **Step 4: Build.** `bun run build` → pasa, y el log dice `analítica presente en las N páginas HTML`. `dist/processy/index.html` contiene `lang="es-PE"` y `dist/processy/en/index.html` contiene `lang="en"`; ambos contienen la línea de créditos.

- [ ] **Step 5: Revisión en navegador.** `astro dev --background`; `node ~/.claude/skills/hallmark/scripts/sloplint.mjs --url http://localhost:4321/processy/ --render` y lo mismo para `/processy/en/` → 0 FAIL. (Requiere `puppeteer-core` global: preguntar a Emmanuel antes de instalarlo; sin él, correr el lint estático y decirlo.) A 375 px: la página no tiene scroll horizontal y la demo responde a un clic en un nodo. `astro dev stop`.

- [ ] **Step 6: Commit** en el repo del sitio: `Landing de Processy en /processy/ (es) y /processy/en/ (en)`. No se despliega: `bun run deploy` lo corre Emmanuel o lo pide.
