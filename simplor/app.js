(function () {
  "use strict";
  const D = window.SITE_DATA;

  // ── Video: embed YouTube once an id is set in index.html ──────────────────
  const video = document.querySelector(".video");
  const yt = video && video.dataset.youtubeId;
  if (yt) {
    const iframe = document.createElement("iframe");
    iframe.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(yt) + "?rel=0";
    iframe.title = "Demo video";
    iframe.allow = "accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen";
    iframe.allowFullscreen = true;
    video.replaceChildren(iframe);
  }
  if (!D) return;

  const fmt = (n, d = 0) => Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const S = D.stats;

  // ── Dataset statistics and route table ────────────────────────────────────
  document.querySelector("#dataset-table tbody").innerHTML =
    `<tr><td>${S.building}</td><td>${S.floors.length}</td>` +
    `<td>${S.walks}</td><td>${S.phones}</td><td>${fmt(S.checkpointsMarked)}</td>` +
    `<td>${fmt(S.floorChanges)}</td><td>${fmt(S.totalHours, 2)}</td><td>${fmt(S.totalRouteKm, 1)}</td></tr>`;

  const tbody = document.querySelector("#route-table tbody");
  tbody.innerHTML = Object.entries(S.routes).map(([id, r]) =>
    `<tr><th scope="row">${id}</th><td>${r.walks}</td><td>${r.checkpoints}</td>` +
    `<td>${r.floorsVisited}${r.outdoorCheckpoints ? " + outdoors" : ""}</td><td>${r.floorChanges}</td>` +
    `<td>${fmt(r.routeHorizontalM)} m</td><td>${fmt(r.medianDurationMin, 1)} min</td></tr>`).join("");

  // ── Route explorer: checkpoints on a metre grid ──
  if (!D.routes) return;  // route coordinates are left out until the dataset is released
  document.getElementById("explorer").hidden = false;
  const routeTabs = document.getElementById("route-tabs");
  const floorTabs = document.getElementById("floor-tabs");
  const svg = document.getElementById("plan-svg");
  const tip = document.getElementById("plan-tip");
  const box = document.getElementById("plan-box");
  const meta = document.getElementById("route-meta");
  const NS = "http://www.w3.org/2000/svg";
  const KIND = { walk: "walk", stair: "stair", elevator: "elevator", outdoor: "outdoor", indoor_start: "door", indoor_end: "door" };
  const KIND_TEXT = { walk: "walk", stair: "stairs", elevator: "elevator", outdoor: "outdoors", door: "entrance" };
  const K = 8;  // drawing units per metre
  const E = D.extent;
  const W = (E.x1 - E.x0) * K, H = (E.y1 - E.y0) * K;
  const X = x => (x - E.x0) * K, Y = y => (E.y1 - y) * K;
  let route = Object.keys(D.routes)[0];
  let floor = null;

  function tabButtons(el, items, current, onPick) {
    el.innerHTML = "";
    for (const [value, label] of items) {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(value === current));
      b.textContent = label;
      b.addEventListener("click", () => onPick(value));
      el.appendChild(b);
    }
  }

  function el(name, attrs) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }

  function marker(kind, x, y) {
    if (kind === "stair") return el("rect", { x: x - 5.5, y: y - 5.5, width: 11, height: 11, rx: 2, class: "cp" });
    if (kind === "elevator") return el("rect", { x: x - 5, y: y - 5, width: 10, height: 10, transform: `rotate(45 ${x} ${y})`, class: "cp" });
    if (kind === "door") return el("path", { d: `M${x} ${y - 7}L${x + 7} ${y + 5}L${x - 7} ${y + 5}Z`, class: "cp" });
    if (kind === "outdoor") return el("circle", { cx: x, cy: y, r: 5.5, class: "cp outdoor" });
    return el("circle", { cx: x, cy: y, r: 4.5, class: "cp" });
  }

  function grid() {
    const step = 10;
    for (let x = Math.ceil(E.x0 / step) * step; x <= E.x1; x += step)
      svg.appendChild(el("line", { x1: X(x), y1: 0, x2: X(x), y2: H, class: x % 50 === 0 ? "grid major" : "grid" }));
    for (let y = Math.ceil(E.y0 / step) * step; y <= E.y1; y += step)
      svg.appendChild(el("line", { x1: 0, y1: Y(y), x2: W, y2: Y(y), class: y % 50 === 0 ? "grid major" : "grid" }));
    const bar = el("g", { class: "scale" });
    bar.appendChild(el("line", { x1: 12, y1: H - 14, x2: 12 + 20 * K, y2: H - 14 }));
    const t = el("text", { x: 12, y: H - 20 });
    t.textContent = "20 m";
    bar.appendChild(t);
    svg.appendChild(bar);
  }

  function render() {
    const r = D.routes[route];
    const floors = [...new Set(r.points.map(p => p[0]))].sort((a, b) => a - b);
    if (!floors.includes(floor)) floor = r.points[0][0];
    const st = S.routes[route];
    tabButtons(routeTabs, Object.keys(D.routes).map(id => [id, id.replace("N1_", "")]), route, v => { route = v; floor = null; render(); });
    tabButtons(floorTabs, floors.map(f => [f, "F" + f]), floor, v => { floor = v; render(); });
    meta.textContent = `${st.checkpoints} checkpoints · ${floors.length} floor${floors.length > 1 ? "s" : ""}` +
      (st.outdoorCheckpoints ? ` + ${st.outdoorCheckpoints} outdoor checkpoints` : "") +
      ` · ${st.floorChanges} floor changes · ${fmt(st.routeHorizontalM)} m · ${st.walks} walks`;

    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.replaceChildren();
    grid();
    const pts = r.points.filter(p => p[0] === floor).map(p => ({ x: X(p[1]), y: Y(p[2]), kind: KIND[p[3]] || "walk", cp: p[5], note: p[4] }));

    // Consecutive same-floor runs form the drawn path (a floor change breaks it).
    const runs = [];
    let run = [];
    r.points.forEach((p, i) => {
      if (p[0] === floor) run.push(p);
      if (p[0] !== floor || i === r.points.length - 1) { if (run.length) runs.push(run); run = []; }
    });
    for (const rn of runs) {
      const d = rn.map((p, i) => `${i ? "L" : "M"}${X(p[1]).toFixed(1)} ${Y(p[2]).toFixed(1)}`).join("");
      svg.appendChild(el("path", { d, class: "path-halo" }));
      svg.appendChild(el("path", { d, class: "path" }));
    }
    for (const p of pts) svg.appendChild(marker(p.kind, p.x, p.y));
    if (pts.length) {
      for (const p of [pts[0], pts[pts.length - 1]]) {
        const t = el("text", { x: p.x + 9, y: p.y - 8, class: "cp-label" });
        t.textContent = p.cp;
        svg.appendChild(t);
      }
    }
    for (const p of pts) {
      const h = el("circle", { cx: p.x, cy: p.y, r: 12, class: "hit" });
      h.addEventListener("pointerenter", () => showTip(p));
      h.addEventListener("pointerleave", () => { tip.hidden = true; });
      svg.appendChild(h);
    }
  }

  function showTip(p) {
    const scale = box.clientWidth / W;
    tip.textContent = `${p.cp} · ${KIND_TEXT[p.kind]}${p.note ? " · " + p.note : ""}`;
    tip.style.left = (p.x * scale) + "px";
    tip.style.top = (p.y * scale) + "px";
    tip.hidden = false;
  }

  render();
})();
