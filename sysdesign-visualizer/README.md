# Circuit — System Design Visualizer

[**Build and simulate a system diagram ↗**](https://akhil-joshi-analytics-lab.swiftblock4.chatgpt.site/circuit/)


A browser-based tool for sketching system architecture diagrams and watching a **simulated request actually flow through them** — hop by hop, with real animated pulses and a live trace log. No build step, no dependencies, no backend. Pure HTML/CSS/JS.

![type](https://img.shields.io/badge/stack-vanilla%20JS%20%2B%20SVG-4FD1E8) ![deps](https://img.shields.io/badge/dependencies-0-6EE7B7)

## Why

Most "system design" tools let you draw boxes and arrows. Circuit adds the missing piece: press **Run Simulation** and a request actually traces a path from your Client node, through Load Balancers, Gateways, Caches, Servers, Queues, and Databases — with per-hop latency, cache hit/miss outcomes, and a running trace log, like a lightweight request tracer for a diagram you drew yourself.

## Features

- **8 component stencils** — Client, Load Balancer, API Gateway, App Server, Cache, Database, Message Queue, CDN — each drawn as a distinct schematic shape (circuit-board style).
- **Drag-and-drop board** — drag stencils from the sidebar onto an SVG canvas; drag nodes to reposition them.
- **Wire it up** — drag from a node's port (right edge) to another node to connect them with an orthogonal, PCB-trace-style wire.
- **Rename / delete** — click a node to open a small inline editor.
- **Working simulation model** — click **Run Simulation** to:
  - trace every path outward from each Client node (parallel fan-out supported),
  - animate a glowing pulse traveling along each wire in real time,
  - roll a random, type-appropriate latency for every hop (a Database hop is slower than a Cache hop),
  - simulate cache hit/miss outcomes,
  - stream a timestamped trace log,
  - and summarize results in a **Metrics** tab (avg end-to-end latency, cache hit ratio, node/connection counts, a component breakdown chart).
- **Save your work** — the board auto-saves to `localStorage`, and you can **Export** the design to a `.json` file or **Import** one back in.
- **Zero dependencies** — three files (`index.html`, `style.css`, `script.js`). Works as a static site (GitHub Pages, Netlify, or just opening the file).

## Getting started

Clone or unzip this repo, then either:

```bash
# option 1: just open it
open index.html          # macOS
start index.html         # Windows
xdg-open index.html      # Linux

# option 2: serve it locally (recommended, avoids browser file:// quirks)
python3 -m http.server 8000
# then visit http://localhost:8000
```

### Deploy to GitHub Pages

1. Push this repo to GitHub.
2. Go to **Settings → Pages**.
3. Set **Source** to `main` branch, `/ (root)`.
4. Your visualizer will be live at `https://<your-username>.github.io/<repo-name>/`.

## How to use it

1. Drag a **Client** stencil onto the board — every simulation starts from a Client node.
2. Drag more stencils in: a Load Balancer, a couple of App Servers, a Cache, a Database.
3. Hover a node's right edge, drag from the small port dot to another node to wire them together.
4. Click **Run Simulation** and watch the trace log and animated pulses on the right.
5. Switch to the **Metrics** tab for a summary (average latency, cache hit ratio, topology size).
6. Click **Export .json** to save your diagram, or **Import .json** to reload one later.

## How the simulation works

- On **Run Simulation**, the app finds every node of type `client` and starts an independent trace from each.
- Each trace walks the directed graph you built (depth-first), following every outgoing wire from a node — so a Load Balancer with two wires to two servers will fan out into two parallel traces.
- Every node type has a latency range (e.g. Cache: 1–4ms, Database: 15–60ms); each hop rolls a random value in that range.
- Cache nodes roll a 70% hit rate; a miss is logged as a warning (falling through) but the trace continues rather than dead-ending, mirroring how a real cache-aside pattern behaves.
- A visited-set per branch prevents infinite loops if your diagram is cyclic.
- A dead end (a node with no outgoing wire) closes out that branch and its accumulated latency is recorded into the final metrics.

## Project structure

```
sysdesign-visualizer/
├── index.html      # layout: toolbar, stencil palette, SVG board, trace console
├── style.css       # blueprint / schematic visual theme
├── script.js       # node & wire model, drag interactions, simulation engine
└── README.md
```

## Customizing

All component types live in one place — the `COMPONENT_TYPES` object at the top of `script.js`. To add a new stencil (say, a "Search Index" node), add an entry with a `label`, `abbr`, `color`, a `latency` range, and a `shape` key, then add a matching case in `shapeMarkup()`. It will automatically appear in the sidebar palette.

## License

MIT — do whatever you'd like with it.
