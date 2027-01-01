/* ======================================================================
   CIRCUIT — System Design Visualizer
   Vanilla JS + SVG. No build step, no dependencies.
   ====================================================================== */

(function () {
  "use strict";

  // ---------------------------------------------------------------------
  // Component stencil definitions
  // ---------------------------------------------------------------------
  const NODE_W = 120, NODE_H = 72;

  const COMPONENT_TYPES = {
    client:       { label: "Client",        abbr: "CLIENT",   color: "#4FD1E8", latency: [2, 6],   shape: "circle" },
    loadbalancer: { label: "Load Balancer", abbr: "LB",       color: "#F5A623", latency: [1, 3],   shape: "hexagon" },
    gateway:      { label: "API Gateway",   abbr: "GATEWAY",  color: "#C792EA", latency: [3, 8],   shape: "diamond" },
    server:       { label: "App Server",    abbr: "SERVER",   color: "#6EE7B7", latency: [10, 40], shape: "rect" },
    cache:        { label: "Cache",         abbr: "CACHE",    color: "#FF8A65", latency: [1, 4],   shape: "dashed" },
    database:     { label: "Database",      abbr: "DATABASE", color: "#82AAFF", latency: [15, 60], shape: "cylinder" },
    queue:        { label: "Message Queue", abbr: "QUEUE",    color: "#F07178", latency: [5, 15],  shape: "queue" },
    cdn:          { label: "CDN",           abbr: "CDN",      color: "#89DDFF", latency: [2, 10],  shape: "cloud" }
  };

  function shapeMarkup(type, color) {
    const fill = color + "26";
    const common = `fill="${fill}" stroke="${color}"`;
    switch (COMPONENT_TYPES[type].shape) {
      case "circle":
        return `<circle class="node-shape" cx="60" cy="36" r="32" ${common}/>`;
      case "hexagon":
        return `<polygon class="node-shape" points="24,4 96,4 116,36 96,68 24,68 4,36" ${common}/>`;
      case "diamond":
        return `<polygon class="node-shape" points="60,4 116,36 60,68 4,36" ${common}/>`;
      case "rect":
        return `<rect class="node-shape" x="4" y="4" width="112" height="64" rx="8" ${common}/>`;
      case "dashed":
        return `<rect class="node-shape" x="4" y="4" width="112" height="64" rx="8" stroke-dasharray="6,4" ${common}/>`;
      case "cylinder":
        return `<g class="node-shape" ${common}>
                  <path d="M4,56 A56,12 0 0 0 116,56 L116,16 A56,12 0 0 0 4,16 Z"/>
                  <ellipse cx="60" cy="16" rx="56" ry="12"/>
                </g>`;
      case "queue":
        return `<g class="node-shape" ${common}>
                  <rect x="4" y="4" width="112" height="64" rx="4"/>
                  <line x1="4" y1="24" x2="116" y2="24" stroke="${color}"/>
                  <line x1="4" y1="40" x2="116" y2="40" stroke="${color}"/>
                  <line x1="4" y1="56" x2="116" y2="56" stroke="${color}"/>
                </g>`;
      case "cloud":
        return `<path class="node-shape" d="M30,54 C16,54 8,44 12,33 C6,22 16,10 30,13
                 C34,4 50,0 60,8 C72,-1 90,4 92,16 C104,16 112,26 108,37
                 C114,46 106,54 94,54 Z" ${common}/>`;
      default:
        return `<rect class="node-shape" x="4" y="4" width="112" height="64" rx="8" ${common}/>`;
    }
  }

  // ---------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------
  let nodes = [];        // {id, type, x, y, label}
  let connections = [];  // {id, from, to}
  let idSeq = 1;

  let selectedNodeId = null;
  let selectedWireId = null;

  let dragState = null;   // node drag
  let wireDraft = null;   // wire creation drag

  let simulating = false;

  // ---------------------------------------------------------------------
  // DOM refs
  // ---------------------------------------------------------------------
  const svg = document.getElementById("board");
  const gNodes = document.getElementById("nodes");
  const gConnections = document.getElementById("connections");
  const gPulses = document.getElementById("pulses");
  const emptyState = document.getElementById("board-emptystate");
  const paletteList = document.getElementById("palette-list");
  const logList = document.getElementById("log-list");
  const editor = document.getElementById("node-editor");
  const editorInput = document.getElementById("node-editor-input");
  const editorDelete = document.getElementById("node-editor-delete");

  // ---------------------------------------------------------------------
  // Palette
  // ---------------------------------------------------------------------
  function buildPalette() {
    Object.keys(COMPONENT_TYPES).forEach((type) => {
      const meta = COMPONENT_TYPES[type];
      const el = document.createElement("div");
      el.className = "stencil";
      el.draggable = true;
      el.dataset.type = type;
      el.innerHTML = `
        <svg viewBox="0 0 120 72">${shapeMarkup(type, meta.color)}</svg>
        <span>
          <span class="stencil-label">${meta.label}</span>
          <span class="stencil-sub">${meta.abbr}</span>
        </span>`;
      el.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/plain", type);
        e.dataTransfer.effectAllowed = "copy";
      });
      paletteList.appendChild(el);
    });
  }
  buildPalette();

  // ---------------------------------------------------------------------
  // Coordinate helpers
  // ---------------------------------------------------------------------
  function svgPoint(clientX, clientY) {
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM().inverse();
    return pt.matrixTransform(ctm);
  }

  function nodeBox(n) {
    return { x: n.x, y: n.y, w: NODE_W, h: NODE_H, cx: n.x + NODE_W / 2, cy: n.y + NODE_H / 2 };
  }

  function pointInNode(px, py, n) {
    return px >= n.x && px <= n.x + NODE_W && py >= n.y && py <= n.y + NODE_H;
  }

  function sidePoint(box, side) {
    switch (side) {
      case "right": return { x: box.x + box.w, y: box.cy };
      case "left": return { x: box.x, y: box.cy };
      case "top": return { x: box.cx, y: box.y };
      case "bottom": return { x: box.cx, y: box.y + box.h };
    }
  }

  function wirePath(from, to) {
    const a = nodeBox(from), b = nodeBox(to);
    const dx = b.cx - a.cx, dy = b.cy - a.cy;
    let sideA, sideB;
    if (Math.abs(dx) >= Math.abs(dy)) {
      sideA = dx >= 0 ? "right" : "left";
      sideB = dx >= 0 ? "left" : "right";
    } else {
      sideA = dy >= 0 ? "bottom" : "top";
      sideB = dy >= 0 ? "top" : "bottom";
    }
    const p1 = sidePoint(a, sideA);
    const p2 = sidePoint(b, sideB);
    const horizontal = sideA === "left" || sideA === "right";
    let mid;
    if (horizontal) {
      const midX = (p1.x + p2.x) / 2;
      mid = [{ x: midX, y: p1.y }, { x: midX, y: p2.y }];
    } else {
      const midY = (p1.y + p2.y) / 2;
      mid = [{ x: p1.x, y: midY }, { x: p2.x, y: midY }];
    }
    const pts = [p1, ...mid, p2];
    return "M" + pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" L ");
  }

  // ---------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------
  function escapeHtml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function render() {
    renderConnections();
    renderNodes();
    updateEmptyState();
    updateMetricTopology();
    persist();
  }

  function updateEmptyState() {
    emptyState.style.display = nodes.length === 0 ? "flex" : "none";
  }

  function renderNodes() {
    gNodes.innerHTML = "";
    nodes.forEach((n) => {
      const meta = COMPONENT_TYPES[n.type];
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("class", "node" + (n.id === selectedNodeId ? " selected" : ""));
      g.setAttribute("transform", `translate(${n.x},${n.y})`);
      g.dataset.id = n.id;
      g.innerHTML = `
        ${shapeMarkup(n.type, meta.color)}
        <text class="node-label" x="60" y="32">${escapeHtml(n.label)}</text>
        <text class="node-sub" x="60" y="48">${meta.abbr}</text>
        <circle class="port" cx="120" cy="36" r="6" data-role="port"></circle>
      `;
      gNodes.appendChild(g);
    });
  }

  function renderConnections() {
    gConnections.innerHTML = "";
    connections.forEach((c) => {
      const from = nodes.find((n) => n.id === c.from);
      const to = nodes.find((n) => n.id === c.to);
      if (!from || !to) return;
      const d = wirePath(from, to);

      const hit = document.createElementNS("http://www.w3.org/2000/svg", "path");
      hit.setAttribute("d", d);
      hit.setAttribute("class", "wire-hit");
      hit.dataset.id = c.id;

      const wire = document.createElementNS("http://www.w3.org/2000/svg", "path");
      wire.setAttribute("d", d);
      wire.setAttribute("id", `wire-path-${c.id}`);
      wire.setAttribute("class", "wire" + (c.id === selectedWireId ? " selected" : ""));
      wire.dataset.id = c.id;

      gConnections.appendChild(hit);
      gConnections.appendChild(wire);
    });
  }

  function updateMetricTopology() {
    document.getElementById("m-topology").textContent = `${nodes.length} / ${connections.length}`;
  }

  // ---------------------------------------------------------------------
  // Persistence
  // ---------------------------------------------------------------------
  function persist() {
    try {
      localStorage.setItem("circuit-design", JSON.stringify({ nodes, connections, idSeq }));
    } catch (e) { /* ignore quota errors */ }
  }

  function loadExample(){
    if(nodes.length || connections.length || simulating) return;
        nodes = ['client','gateway','server','database'].map((type,i)=>({
          type, label: COMPONENT_TYPES[type].label, id:'n'+(i+1),
          x: 36 + Math.min(i,2)*190, y: i===3 ? 220 : 70
        }));
        connections = [1,2,3].map(i=>({id:'c'+(i+4),from:'n'+i,to:'n'+(i+1)}));
        idSeq = 8;
  }
  const exampleButton = document.createElement('button');
  exampleButton.type='button';
  exampleButton.className='btn btn-primary';
  exampleButton.textContent='Load example';
  exampleButton.style.cssText='pointer-events:auto;margin-top:18px';
  exampleButton.onclick=()=>{loadExample();render()};
  emptyState.querySelector('.empty-inner').append(exampleButton);

  function restore() {
    try {
      const raw = localStorage.getItem("circuit-design");
      if (!raw) {
        loadExample();
        return;
      }
      const data = JSON.parse(raw);
      nodes = data.nodes || [];
      connections = data.connections || [];
      idSeq = data.idSeq || 1;
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------------
  // Drop new node from palette
  // ---------------------------------------------------------------------
  svg.addEventListener("dragover", (e) => e.preventDefault());
  svg.addEventListener("drop", (e) => {
    e.preventDefault();
    const type = e.dataTransfer.getData("text/plain");
    if (!COMPONENT_TYPES[type]) return;
    const pt = svgPoint(e.clientX, e.clientY);
    const meta = COMPONENT_TYPES[type];
    const count = nodes.filter((n) => n.type === type).length + 1;
    nodes.push({
      id: "n" + idSeq++,
      type,
      x: pt.x - NODE_W / 2,
      y: pt.y - NODE_H / 2,
      label: count > 1 ? `${meta.label} ${count}` : meta.label
    });
    render();
  });

  // ---------------------------------------------------------------------
  // Node dragging / port wiring / selection
  // ---------------------------------------------------------------------
  svg.addEventListener("mousedown", (e) => {
    const portEl = e.target.closest('[data-role="port"]');
    const nodeEl = e.target.closest(".node");

    if (portEl && nodeEl) {
      const nodeId = nodeEl.dataset.id;
      const start = svgPoint(e.clientX, e.clientY);
      wireDraft = { fromId: nodeId, x: start.x, y: start.y, hoverTarget: null };
      const preview = document.createElementNS("http://www.w3.org/2000/svg", "path");
      preview.setAttribute("class", "wire-preview");
      preview.setAttribute("id", "wire-preview-live");
      gConnections.appendChild(preview);
      e.preventDefault();
      return;
    }

    if (nodeEl) {
      const nodeId = nodeEl.dataset.id;
      const n = nodes.find((nd) => nd.id === nodeId);
      const start = svgPoint(e.clientX, e.clientY);
      dragState = { id: nodeId, offX: start.x - n.x, offY: start.y - n.y, moved: false };
      selectedNodeId = nodeId;
      selectedWireId = null;
      e.preventDefault();
      return;
    }

    const wireHit = e.target.closest(".wire-hit");
    if (wireHit) {
      selectedWireId = wireHit.dataset.id;
      selectedNodeId = null;
      render();
      return;
    }

    // clicked empty board
    selectedNodeId = null;
    selectedWireId = null;
    closeEditor();
    render();
  });

  window.addEventListener("mousemove", (e) => {
    if (dragState) {
      const pt = svgPoint(e.clientX, e.clientY);
      const n = nodes.find((nd) => nd.id === dragState.id);
      if (n) {
        n.x = pt.x - dragState.offX;
        n.y = pt.y - dragState.offY;
        dragState.moved = true;
        renderNodes();
        renderConnections();
      }
      return;
    }
    if (wireDraft) {
      const pt = svgPoint(e.clientX, e.clientY);
      const fromNode = nodes.find((n) => n.id === wireDraft.fromId);
      const preview = document.getElementById("wire-preview-live");
      if (fromNode && preview) {
        const a = nodeBox(fromNode);
        const p1 = sidePoint(a, "right");
        preview.setAttribute("d", `M${p1.x},${p1.y} L${pt.x},${pt.y}`);
      }
      // highlight hover target
      let target = null;
      for (const n of nodes) {
        if (n.id !== wireDraft.fromId && pointInNode(pt.x, pt.y, n)) { target = n.id; break; }
      }
      wireDraft.hoverTarget = target;
      document.querySelectorAll(".node").forEach((g) => {
        g.classList.toggle("selected", g.dataset.id === target);
      });
    }
  });

  window.addEventListener("mouseup", (e) => {
    if (dragState) {
      if (!dragState.moved) {
        openEditorFor(dragState.id, e.clientX, e.clientY);
      } else {
        render();
      }
      dragState = null;
      return;
    }
    if (wireDraft) {
      const preview = document.getElementById("wire-preview-live");
      if (preview) preview.remove();
      if (wireDraft.hoverTarget) {
        const exists = connections.some(
          (c) => c.from === wireDraft.fromId && c.to === wireDraft.hoverTarget
        );
        if (!exists && wireDraft.hoverTarget !== wireDraft.fromId) {
          connections.push({ id: "c" + idSeq++, from: wireDraft.fromId, to: wireDraft.hoverTarget });
        }
      }
      wireDraft = null;
      selectedNodeId = null;
      render();
    }
  });

  // Delete selected wire with keyboard
  window.addEventListener("keydown", (e) => {
    if ((e.key === "Delete" || e.key === "Backspace") && selectedWireId && document.activeElement === document.body) {
      connections = connections.filter((c) => c.id !== selectedWireId);
      selectedWireId = null;
      render();
    }
  });

  // ---------------------------------------------------------------------
  // Node editor popover (rename / delete)
  // ---------------------------------------------------------------------
  function openEditorFor(nodeId, clientX, clientY) {
    const n = nodes.find((nd) => nd.id === nodeId);
    if (!n) return;
    selectedNodeId = nodeId;
    render();
    editor.style.display = "flex";
    editor.style.left = Math.min(clientX + 12, window.innerWidth - 240) + "px";
    editor.style.top = Math.min(clientY + 12, window.innerHeight - 60) + "px";
    editorInput.value = n.label;
    editorInput.dataset.nodeId = nodeId;
    editorInput.focus();
    editorInput.select();
  }

  function closeEditor() {
    editor.style.display = "none";
  }

  editorInput.addEventListener("input", () => {
    const n = nodes.find((nd) => nd.id === editorInput.dataset.nodeId);
    if (n) {
      n.label = editorInput.value || COMPONENT_TYPES[n.type].label;
      renderNodes();
      persist();
    }
  });
  editorInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") closeEditor();
  });
  editorDelete.addEventListener("click", () => {
    const id = editorInput.dataset.nodeId;
    nodes = nodes.filter((n) => n.id !== id);
    connections = connections.filter((c) => c.from !== id && c.to !== id);
    selectedNodeId = null;
    closeEditor();
    render();
  });
  document.addEventListener("mousedown", (e) => {
    if (editor.style.display !== "none" && !editor.contains(e.target) && !e.target.closest(".node")) {
      closeEditor();
    }
  });

  // ---------------------------------------------------------------------
  // Console tabs
  // ---------------------------------------------------------------------
  document.querySelectorAll(".console-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".console-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      const which = tab.dataset.tab;
      document.getElementById("panel-log").style.display = which === "log" ? "block" : "none";
      document.getElementById("panel-metrics").style.display = which === "metrics" ? "block" : "none";
    });
  });

  // ---------------------------------------------------------------------
  // Log helpers
  // ---------------------------------------------------------------------
  function clearLog() {
    logList.innerHTML = "";
  }
  function addLog(text, cls) {
    if (logList.querySelector(".log-empty")) logList.innerHTML = "";
    const el = document.createElement("div");
    el.className = "log-entry " + (cls || "hop");
    const t = new Date();
    const time = `${String(t.getMinutes()).padStart(2, "0")}:${String(t.getSeconds()).padStart(2, "0")}`;
    el.innerHTML = `<span class="log-time">${time}</span>${escapeHtml(text)}`;
    logList.appendChild(el);
    logList.scrollTop = logList.scrollHeight;
  }

  // ---------------------------------------------------------------------
  // Simulation engine
  // ---------------------------------------------------------------------
  function randRange(min, max) {
    return Math.round(min + Math.random() * (max - min));
  }

  function flashNode(nodeId) {
    const g = gNodes.querySelector(`.node[data-id="${nodeId}"]`);
    if (!g) return;
    const shape = g.querySelector(".node-shape");
    if (!shape) return;
    shape.style.filter = "url(#glow)";
    setTimeout(() => { shape.style.filter = ""; }, 420);
  }

  function pulseAlongWire(conn, latency) {
    return new Promise((resolve) => {
      const path = document.getElementById(`wire-path-${conn.id}`);
      if (!path) { resolve(); return; }
      const dur = Math.max(280, Math.min(1100, latency * 22));
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("r", "5");
      circle.setAttribute("fill", "var(--signal)");
      circle.setAttribute("class", "pulse");
      const animateMotion = document.createElementNS("http://www.w3.org/2000/svg", "animateMotion");
      animateMotion.setAttribute("dur", dur + "ms");
      animateMotion.setAttribute("fill", "freeze");
      animateMotion.setAttribute("path", path.getAttribute("d"));
      circle.appendChild(animateMotion);
      gPulses.appendChild(circle);
      path.classList.add("selected");
      if (animateMotion.beginElement) {
        try { animateMotion.beginElement(); } catch (err) { /* Safari fallback not needed here */ }
      }
      setTimeout(() => {
        path.classList.remove("selected");
        circle.remove();
        resolve();
      }, dur);
    });
  }

  let metrics = { requests: 0, totalLatency: 0, hops: 0, cacheHits: 0, cacheChecks: 0, pathLatencies: [] };

  async function traceFrom(node, accumulatedLatency, visited) {
    if (visited.has(node.id)) {
      addLog(`Loop detected at ${node.label} — stopping this branch to avoid an infinite trace.`, "warn");
      return;
    }
    visited = new Set(visited);
    visited.add(node.id);

    const meta = COMPONENT_TYPES[node.type];
    const latency = randRange(meta.latency[0], meta.latency[1]);
    accumulatedLatency += latency;
    metrics.hops++;
    metrics.totalLatency += latency;

    flashNode(node.id);

    if (node.type === "cache") {
      metrics.cacheChecks++;
      const hit = Math.random() < 0.7;
      if (hit) metrics.cacheHits++;
      addLog(`[${meta.abbr}] ${node.label} — ${hit ? "cache HIT" : "cache MISS, falling through"} (${latency}ms)`, hit ? "done" : "warn");
    } else {
      addLog(`[${meta.abbr}] ${node.label} — handled in ${latency}ms`, latency > 30 ? "warn" : "hop");
    }

    const outgoing = connections.filter((c) => c.from === node.id);
    if (outgoing.length === 0) {
      addLog(`Reached ${node.label} (end of path) — total latency ${accumulatedLatency}ms.`, "done");
      metrics.pathLatencies.push(accumulatedLatency);
      return;
    }

    await Promise.all(
      outgoing.map(async (conn) => {
        await pulseAlongWire(conn, latency);
        const target = nodes.find((n) => n.id === conn.to);
        if (target) await traceFrom(target, accumulatedLatency, visited);
      })
    );
  }

  async function runSimulation() {
    if (simulating) return;
    const clients = nodes.filter((n) => n.type === "client");
    if (clients.length === 0) {
      clearLog();
      addLog("No Client node on the board. Drag a Client stencil in to trace a request path.", "err");
      return;
    }
    simulating = true;
    const btn = document.getElementById("btn-simulate");
    btn.classList.add("running");
    btn.innerHTML = '<span class="btn-icon">&#9679;</span> Simulating&hellip;';

    metrics = { requests: 0, totalLatency: 0, hops: 0, cacheHits: 0, cacheChecks: 0, pathLatencies: [] };
    clearLog();
    addLog(`Simulation started — tracing from ${clients.length} client node(s).`, "hop");

    metrics.requests = clients.length;
    await Promise.all(clients.map((c) => traceFrom(c, 0, new Set())));

    addLog("Simulation complete.", "done");
    finalizeMetrics();

    btn.classList.remove("running");
    btn.innerHTML = '<span class="btn-icon">&#9654;</span> Run Simulation';
    simulating = false;
  }

  function finalizeMetrics() {
    document.getElementById("m-requests").textContent = metrics.requests;
    const avg = metrics.pathLatencies.length
      ? Math.round(metrics.pathLatencies.reduce((a, b) => a + b, 0) / metrics.pathLatencies.length)
      : 0;
    document.getElementById("m-latency").textContent = avg + " ms";
    const cacheRatio = metrics.cacheChecks
      ? Math.round((metrics.cacheHits / metrics.cacheChecks) * 100) + "%"
      : "n/a";
    document.getElementById("m-cache").textContent = cacheRatio;

    const bars = document.getElementById("metric-bars");
    bars.innerHTML = "";
    const byType = {};
    nodes.forEach((n) => { byType[n.type] = (byType[n.type] || 0) + 1; });
    const maxCount = Math.max(1, ...Object.values(byType));
    Object.keys(byType).forEach((type) => {
      const meta = COMPONENT_TYPES[type];
      const row = document.createElement("div");
      row.className = "metric-bar-row";
      const pct = Math.round((byType[type] / maxCount) * 100);
      row.innerHTML = `
        <span class="metric-bar-label">${meta.abbr}</span>
        <span class="metric-bar-track"><span class="metric-bar-fill" style="width:${pct}%;background:${meta.color}"></span></span>`;
      bars.appendChild(row);
    });
  }

  // ---------------------------------------------------------------------
  // Toolbar actions
  // ---------------------------------------------------------------------
  document.getElementById("btn-simulate").addEventListener("click", runSimulation);

  document.getElementById("btn-clear").addEventListener("click", () => {
    if (nodes.length === 0 && connections.length === 0) return;
    if (!confirm("Clear the entire board? This can't be undone.")) return;
    nodes = [];
    connections = [];
    selectedNodeId = null;
    selectedWireId = null;
    clearLog();
    render();
  });

  document.getElementById("btn-export").addEventListener("click", () => {
    const data = JSON.stringify({ nodes, connections }, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "system-design.json";
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById("file-import").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        nodes = data.nodes || [];
        connections = data.connections || [];
        idSeq = Math.max(
          1,
          ...nodes.map((n) => parseInt(n.id.slice(1)) || 0),
          ...connections.map((c) => parseInt(c.id.slice(1)) || 0)
        ) + 1;
        selectedNodeId = null;
        selectedWireId = null;
        render();
      } catch (err) {
        alert("That file doesn't look like a valid Circuit design export.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  // ---------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------
  restore();
  render();
})();
