# Processy

[English](README.md)

Processy convierte un archivo BPMN en una sola página HTML interactiva que puedes abrir, recorrer y compartir. Es una modificación de [Archify](https://github.com/tt-a1i/archify) enfocada en procesos de negocio.

[![Un proceso de solicitud de compra dibujado por Processy](docs/assets/processy-bpmn.png)](https://emmanuelbarturen.com/processy/)

[Prueba la demo](https://emmanuelbarturen.com/processy/)

## Úsalo

Necesitas Node 18 o superior. No hay nada que instalar.

```bash
git clone https://github.com/emmanuelbarturen/processy
cd processy
node archify/bin/archify.mjs import bpmn test/fixtures/bpmn/own/camunda-style.bpmn out/
```

Abre `out/order-handling.html` en el navegador. Después usa el mismo comando con tu archivo:

```bash
node archify/bin/archify.mjs import bpmn mi-proceso.bpmn out/
```

Lee archivos `.bpmn` de BPMN 2.0 y archivos `.bpm` de Bizagi. Un archivo de Bizagi con varios diagramas da una página HTML por diagrama. El modelo conserva su disposición: Processy dibuja las coordenadas que el archivo ya trae.

## Instálalo como skill

Si trabajas con un agente de código (Claude Code, Codex, Cursor), instala Processy como skill y pídele al agente que importe tu proceso:

```bash
npx skills add emmanuelbarturen/processy --skill processy
```

Se instala como `processy`, así que puede convivir con una instalación de Archify.

## Qué añade Processy a Archify

- Un tipo de diagrama `bpmn`: pools, carriles, tareas, eventos, compuertas, objetos de datos y flujos de mensaje, dibujados donde tu modelo los pone.
- Un importador de archivos `.bpmn` y `.bpm` de Bizagi.
- El visor de Archify encima: pulsa un paso para leer de qué trata, busca, haz zoom, cambia el tema y exporta una imagen.

Todo lo demás que hace Archify sigue aquí: los otros tipos de diagrama, las páginas explicativas y el análisis de código. La carpeta y el comando conservan el nombre `archify`. `PRODUCT.md`, `ROADMAP.md`, `SECURITY.md`, `CONTRIBUTING.md` y `CHANGELOG.md` vienen del proyecto original y describen Archify.

## Basado en

[Archify](https://github.com/tt-a1i/archify) · [BPMN 2.0](https://www.omg.org/spec/BPMN/2.0/)

## Licencia

Apache 2.0. Processy es un trabajo derivado de Archify con cambios; ver [LICENSE](LICENSE) y [NOTICE](NOTICE). No está afiliado a Archify ni a OMG, ni cuenta con su respaldo.
