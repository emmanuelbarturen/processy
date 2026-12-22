# Processy

[English](README.md)

Processy es como [Archify](https://github.com/tt-a1i/archify), pero para procesos de negocio en BPMN 2.0. Describe un proceso a tu agente y recibe un diagrama BPMN interactivo en un solo archivo HTML que puedes abrir, recorrer y compartir.

[![Un proceso de solicitud de compra dibujado por Processy a partir de una descripción de un párrafo](docs/assets/processy-bpmn.png)](https://emmanuelbarturen.com/processy/)

[Prueba la demo](https://emmanuelbarturen.com/processy/)

Está hecho para modelos de lenguaje y agentes de código: Claude, Claude Code, Codex, Cursor y otros que puedan usar una skill.

## Instálalo

```bash
npx skills add emmanuelbarturen/processy --skill processy
```

Necesitas Node 18 o superior. Se instala como `processy`, así que puede convivir con una instalación de Archify.

## Úsalo

Cuéntale a tu agente qué pasa en el proceso, con tus palabras:

```text
Diagrama este proceso: un solicitante registra una solicitud de compra.
Compras revisa si hay presupuesto. Si hay, emite la orden y se la envía al
proveedor. Si no, notifica el rechazo al solicitante.
```

El agente anota quién hace qué, las decisiones y los mensajes. Processy acomoda cada carril, paso y flecha, y devuelve un archivo HTML. Ábrelo en el navegador: pulsa un paso para leer sobre él, busca, acerca la vista, cambia de tema y exporta una imagen.

La imagen de arriba salió de ese mismo párrafo.

## Qué dibuja

- Participantes y sus carriles, con tareas, eventos, compuertas y subprocesos cerrados.
- Un cliente o un proveedor como participante aparte, con los mensajes que se cruzan.
- Está afinado para procesos de hasta unos 20 pasos. Los más grandes se dibujan, pero las flechas pueden cruzarse, y Processy le avisa al agente cuando una no tiene una ruta limpia.

## También hace

- Importa un archivo `.bpmn`, o un `.bpm` de Bizagi, y conserva la disposición de tu modelo: pídeselo a tu agente, o corre `node archify/bin/archify.mjs import bpmn <archivo> <carpeta-de-salida>` desde un clon de este repositorio.
- Exporta el proceso a un archivo `.bpmn` (beta), para abrirlo y editarlo en otra herramienta BPMN 2.0: usa el menú Exportar de la página, o corre `node archify/bin/archify.mjs export bpmn <proceso.json> <archivo.bpmn>`.
- Todo lo que hace Archify: los demás tipos de diagrama, las páginas explicativas y el análisis de código.

La carpeta y el comando conservan el nombre `archify`. `PRODUCT.md`, `ROADMAP.md`, `SECURITY.md`, `CONTRIBUTING.md` y `CHANGELOG.md` vienen del proyecto original y describen Archify.

## Basado en

[Archify](https://github.com/tt-a1i/archify) · [BPMN 2.0](https://www.omg.org/spec/BPMN/2.0/)

## Licencia

Apache 2.0. Processy es un trabajo derivado de Archify con cambios; consulta [LICENSE](LICENSE) y [NOTICE](NOTICE). No está afiliado a Archify ni a OMG, ni cuenta con su respaldo.
