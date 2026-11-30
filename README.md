# Processy

[Español](README.es.md)

Processy turns a BPMN file into one interactive HTML page you can open, explore and share. It is a modification of [Archify](https://github.com/tt-a1i/archify) focused on business processes.

[![A purchase request process rendered by Processy](docs/assets/processy-bpmn.png)](https://emmanuelbarturen.com/processy/en/)

[Try the live demo](https://emmanuelbarturen.com/processy/en/)

## Use it

You need Node 18 or later. There is nothing to install.

```bash
git clone https://github.com/emmanuelbarturen/processy
cd processy
node archify/bin/archify.mjs import bpmn test/fixtures/bpmn/own/camunda-style.bpmn out/
```

Open `out/order-handling.html` in a browser. Then point the same command at your own file:

```bash
node archify/bin/archify.mjs import bpmn my-process.bpmn out/
```

It reads BPMN 2.0 `.bpmn` files and Bizagi `.bpm` files. A Bizagi file with several diagrams gives one HTML page per diagram. The layout of your model is kept: Processy draws the coordinates the file already has.

## Install it as a skill

If you work with a coding agent (Claude Code, Codex, Cursor), install Processy as a skill and ask the agent to import your process:

```bash
npx skills add emmanuelbarturen/processy --skill processy
```

It installs as `processy`, so it can live next to an Archify install.

## What Processy adds to Archify

- A `bpmn` diagram type: pools, lanes, tasks, events, gateways, data objects and message flows, drawn where your model puts them.
- An importer for `.bpmn` and Bizagi `.bpm` files.
- The Archify viewer on top: click a step to read about it, search, zoom, switch theme, and export an image.

Everything else Archify does is still here: the other diagram types, the explainer pages and the code analysis. The folder and the command keep the `archify` name. `PRODUCT.md`, `ROADMAP.md`, `SECURITY.md`, `CONTRIBUTING.md` and `CHANGELOG.md` come from the original project and describe Archify.

## Based on

[Archify](https://github.com/tt-a1i/archify) · [BPMN 2.0](https://www.omg.org/spec/BPMN/2.0/)

## License

Apache 2.0. Processy is a derivative work of Archify with changes; see [LICENSE](LICENSE) and [NOTICE](NOTICE). It is not affiliated with or endorsed by Archify or by OMG.
