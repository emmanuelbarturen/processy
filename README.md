# Processy

[Español](README.es.md)

Processy is like [Archify](https://github.com/tt-a1i/archify), but for BPMN 2.0 business processes. Describe a process to your agent and get an interactive BPMN diagram in a single HTML file you can open, explore and share.

[![A purchase request process drawn by Processy from a one-paragraph description](docs/assets/processy-bpmn.png)](https://emmanuelbarturen.com/processy/en/)

[Try the live demo](https://emmanuelbarturen.com/processy/en/)

It is built for language models and coding agents: Claude, Claude Code, Codex, Cursor and others that can use a skill.

## Install it

```bash
npx skills add emmanuelbarturen/processy --skill processy
```

You need Node 18 or later. It installs as `processy`, so it can live next to an Archify install.

## Use it

Tell your agent what happens in the process, in your own words:

```text
Diagram this process: a requester registers a purchase request. Purchasing
checks whether there is budget. If there is, it issues the order and sends it
to the supplier. If not, it notifies the requester of the rejection.
```

The agent writes down who does what, the decisions and the messages. Processy places every lane, step and arrow, and returns one HTML file. Open it in a browser: click a step to read about it, search, zoom, switch theme and export an image.

The picture above came from that paragraph, written in Spanish.

## What it draws

- Participants and their lanes, with tasks, events, gateways and collapsed subprocesses.
- A customer or a supplier as a separate participant, with the messages you exchange.
- It is tuned for processes of up to about 20 steps. Larger ones are drawn, but arrows may cross, and Processy tells the agent when one has no clean route.

## It also does

- Imports a `.bpmn` file, or a Bizagi `.bpm` file, and keeps the layout of your model: ask your agent to import it, or run `node archify/bin/archify.mjs import bpmn <file> <out-dir>` from a clone of this repository.
- Exports the process to a `.bpmn` file (beta), to open and edit it in another BPMN 2.0 tool: use the page's Export menu, or run `node archify/bin/archify.mjs export bpmn <process.json> <file.bpmn>`.
- Everything Archify does: the other diagram types, the explainer pages and the code analysis.

The folder and the command keep the `archify` name. `PRODUCT.md`, `ROADMAP.md`, `SECURITY.md`, `CONTRIBUTING.md` and `CHANGELOG.md` come from the original project and describe Archify.

## Based on

[Archify](https://github.com/tt-a1i/archify) · [BPMN 2.0](https://www.omg.org/spec/BPMN/2.0/)

## License

Apache 2.0. Processy is a derivative work of Archify with changes; see [LICENSE](LICENSE) and [NOTICE](NOTICE). It is not affiliated with or endorsed by Archify or by OMG.
