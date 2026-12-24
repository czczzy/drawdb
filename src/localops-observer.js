const MODULE_ID = "fe-drawdb";

const ROUTES = ["home", "editor", "template"];
const PANELS = ["home", "tables", "links", "areas", "notes", "types", "enums", "code", "closed"];
const TOOLS = ["select", "link", "pan"];
const DATABASES = ["mysql", "postgresql", "transactsql", "sqlite", "mariadb", "oraclesql", "generic"];
const DISPLAY = ["showGrid", "showDataTypes", "showFieldSummary", "showCardinality", "showRelationshipLabels", "showComments"];
const MODES = ["light", "dark"];
const ROLES = ["edit", "view"];
const SOURCES = ["empty", "session", "template", "saved"];

const TOKEN = /^[A-Za-z0-9_.:-]{1,80}$/;
const LINK = /^o[0-9a-f]{8}:o[0-9a-f]{8}:r[0-9a-f]{8}$/;

let shellRecord = null;
let editorRecord = null;

export function anonToken(prefix, value) {
  return `${prefix}${fnv1a(String(value))}`;
}

export function linkCode(startId, endId, relId) {
  return `${anonToken("o", startId)}:${anonToken("o", endId)}:${anonToken("r", relId)}`;
}

export function routeFromPathname(pathname) {
  const path = pathname || "/";
  if (path === "/templates" || path.startsWith("/templates/")) return "template";
  if (path.startsWith("/editor/templates")) return "template";
  if (path === "/editor" || path.startsWith("/editor/")) return "editor";
  return "home";
}

export function isEditorSurface(pathname) {
  const path = pathname || "/";
  return path === "/editor" || path.startsWith("/editor/");
}

export function shellForPathname(pathname) {
  const path = pathname || "/";
  const route = routeFromPathname(path);
  const home = path === "/";
  return {
    route,
    pending: !home,
    persisted: false,
    config: {
      dirty: false,
      readOnly: true,
      role: "view",
      source: "empty",
      mode: "light",
    },
    expected: blankView({ panel: home ? "home" : "closed" }),
  };
}

export function publishShell(record) {
  shellRecord = record;
}

export function publishEditor(record) {
  editorRecord = record;
}

export function clearEditor() {
  editorRecord = null;
}

export function revisionOf(record) {
  return fnv1a(
    stable({
      route: record.route,
      expected: sanitizeView(record.expected),
      config: sanitizeConfig(record.config),
    }),
  );
}

export function createEditorRecord(input) {
  const route = ROUTES.includes(input.route) ? input.route : "editor";
  const view = measurableBox(input.viewBox) ? input.viewBox : null;
  const visible = (input.tables || []).filter((table) => table && !table.hidden);
  const visibleIds = new Set(visible.map((table) => table.id));
  const objects = uniqueTokens(visible.map((table) => anonToken("o", table.id)));
  const links = uniqueTokens(
    (input.links || [])
      .filter((link) => link && visibleIds.has(link.startId) && visibleIds.has(link.endId))
      .map((link) => linkCode(link.startId, link.endId, link.id)),
  );
  const selected = uniqueTokens(
    (input.selected || [])
      .filter((item) => item && item.id !== null && item.id !== undefined && item.id !== -1)
      .map((item) => anonToken(item.kind === "r" ? "r" : "o", item.id)),
  );
  const outside = view
    ? uniqueTokens(
        visible
          .filter((table) => !intersects(table, view))
          .map((table) => anonToken("o", table.id)),
      )
    : [];
  const zoom = finite(input.zoom);
  const panX = finite(input.panX);
  const panY = finite(input.panY);
  const panel = PANELS.includes(input.panel) ? input.panel : "closed";
  const tool = TOOLS.includes(input.tool) ? input.tool : "select";
  const pending = Boolean(input.pending) || !view;
  const expected = blankView({ objects, links, selected, outside, panel, tool });
  if (zoom !== null) expected.zoom = zoom;
  if (panX !== null) expected.panX = panX;
  if (panY !== null) expected.panY = panY;
  const config = {
    dirty: Boolean(input.dirty) && !input.persisted,
    readOnly: Boolean(input.readOnly),
    role: input.readOnly ? "view" : "edit",
    source: SOURCES.includes(input.source) ? input.source : "session",
  };
  if (DATABASES.includes(input.database)) config.database = input.database;
  for (const key of DISPLAY) {
    if (typeof input.display?.[key] === "boolean") config[key] = input.display[key];
  }
  if (MODES.includes(input.mode)) config.mode = input.mode;
  if (zoom !== null) config.zoom = zoom;
  if (panX !== null) config.panX = panX;
  if (panY !== null) config.panY = panY;
  return { route, pending, persisted: Boolean(input.persisted) && !config.dirty, config, expected };
}

export function readSnapshot() {
  const model = editorRecord || shellRecord || shellForPathname("/");
  const actual = collectActual();
  let pending = Boolean(model.pending);
  if (editorRecord && actual.unmeasured) pending = true;
  if (actual.page && actual.page !== model.route) pending = true;
  const revision = revisionOf(model);
  const config = sanitizeConfig(model.config);
  if (model.persisted && config.dirty !== true) config.savedRevision = revision;
  return {
    route: ROUTES.includes(model.route) ? model.route : "home",
    revision,
    drawnRevision: actual.drawn,
    pending,
    config,
    expected: sanitizeView(model.expected),
    actual: sanitizeView(actual.view),
  };
}

export function bindLocalOps() {
  if (typeof window === "undefined") return () => {};
  let stopped = false;
  let frames = 0;
  let release = () => {};
  const tick = () => {
    if (stopped) return;
    const next = tryObserve(readSnapshot);
    if (next) {
      release = next;
      return;
    }
    frames += 1;
    if (frames >= 180) return;
    window.requestAnimationFrame(tick);
  };
  tick();
  return () => {
    stopped = true;
    release();
    release = () => {};
  };
}

function tryObserve(read) {
  const marker = window.__LOCALOPS_EDITOR__;
  if (marker && marker.id !== MODULE_ID) return null;
  const api = window.LocalOpsEditor;
  if (!api || typeof api.observe !== "function") return null;
  const result = api.observe(MODULE_ID, read);
  return typeof result === "function" ? result : () => {};
}

function collectActual() {
  const emptyView = blankView({ panel: "closed" });
  if (typeof document === "undefined") {
    return { unmeasured: true, page: "", drawn: "", view: emptyView };
  }
  const page = document.documentElement.getAttribute("data-lo-page") || "";
  const panelValue = document.querySelector("[data-lo-panel]")?.getAttribute("data-lo-panel") || "closed";
  const panel = PANELS.includes(panelValue) ? panelValue : "closed";
  const svg = document.getElementById("diagram");
  const drawn =
    (svg && svg.getAttribute("data-lo-drawn")) ||
    document.documentElement.getAttribute("data-lo-drawn") ||
    "";
  if (!svg) {
    return { unmeasured: true, page, drawn, view: blankView({ panel }) };
  }
  const box = parsedViewBox(svg.getAttribute("viewBox"));
  const rect = svg.getBoundingClientRect();
  const unmeasured = !(box && rect.width > 1 && rect.height > 1);
  const objects = [];
  const outside = [];
  for (const node of document.querySelectorAll("[data-lo-object]")) {
    const token = node.getAttribute("data-lo-object");
    if (!TOKEN.test(token || "")) continue;
    objects.push(token);
    if (!unmeasured && !screenHits(node.getBoundingClientRect(), rect)) outside.push(token);
  }
  const links = [];
  for (const node of document.querySelectorAll("[data-lo-link]")) {
    const code = node.getAttribute("data-lo-link");
    const path = node.querySelector("path.relationship-path")?.getAttribute("d") || "";
    if (!LINK.test(code || "") || path.length === 0) continue;
    links.push(code);
  }
  const selected = [];
  for (const node of document.querySelectorAll("[data-lo-selected]")) {
    const token = node.getAttribute("data-lo-selected");
    if (TOKEN.test(token || "")) selected.push(token);
  }
  const toolValue = svg.getAttribute("data-lo-tool") || "";
  const view = blankView({
    objects: uniqueTokens(objects),
    links: uniqueTokens(links),
    selected: uniqueTokens(selected),
    outside: uniqueTokens(outside),
    panel,
  });
  if (TOOLS.includes(toolValue)) view.tool = toolValue;
  if (!unmeasured) {
    const zoom = adopt(attrNumber(svg, "data-lo-zoom"), rect.width / box.width, 0.02);
    const panX = adopt(attrNumber(svg, "data-lo-panx"), box.x + box.width / 2, 1);
    const panY = adopt(attrNumber(svg, "data-lo-pany"), box.y + box.height / 2, 1);
    if (zoom !== null) view.zoom = zoom;
    if (panX !== null) view.panX = panX;
    if (panY !== null) view.panY = panY;
  }
  return { unmeasured, page, drawn, view };
}

function adopt(rendered, measured, epsilon) {
  if (!Number.isFinite(measured)) return null;
  if (Number.isFinite(rendered) && Math.abs(rendered - measured) <= epsilon) return rendered;
  return measured;
}

function sanitizeConfig(input) {
  const source = input || {};
  const config = {};
  for (const key of ["zoom", "panX", "panY"]) {
    if (Number.isFinite(source[key])) config[key] = source[key];
  }
  if (MODES.includes(source.mode)) config.mode = source.mode;
  if (DATABASES.includes(source.database)) config.database = source.database;
  for (const key of DISPLAY) {
    if (typeof source[key] === "boolean") config[key] = source[key];
  }
  if (ROLES.includes(source.role)) config.role = source.role;
  if (SOURCES.includes(source.source)) config.source = source.source;
  if (typeof source.dirty === "boolean") config.dirty = source.dirty;
  if (typeof source.readOnly === "boolean") config.readOnly = source.readOnly;
  if (typeof source.savedRevision === "string" && TOKEN.test(source.savedRevision)) {
    config.savedRevision = source.savedRevision;
  }
  return config;
}

function sanitizeView(input) {
  const source = input || {};
  const view = {
    objects: tokenList(source.objects, TOKEN),
    links: tokenList(source.links, LINK),
    selected: tokenList(source.selected, TOKEN),
    outside: tokenList(source.outside, TOKEN),
  };
  if (PANELS.includes(source.panel)) view.panel = source.panel;
  if (TOOLS.includes(source.tool)) view.tool = source.tool;
  for (const key of ["zoom", "panX", "panY"]) {
    if (Number.isFinite(source[key])) view[key] = source[key];
  }
  return view;
}

function blankView(extra) {
  return { objects: [], links: [], selected: [], outside: [], ...(extra || {}) };
}

function tokenList(list, pattern) {
  if (!Array.isArray(list)) return [];
  return uniqueTokens(list.filter((item) => typeof item === "string" && pattern.test(item)));
}

function uniqueTokens(list) {
  return [...new Set(list)].sort((a, b) => a.localeCompare(b));
}

function measurableBox(box) {
  return Boolean(box) && Number.isFinite(box.width) && box.width > 1 && Number.isFinite(box.height) && box.height > 1;
}

function intersects(table, view) {
  const width = Number(table.width);
  const height = Number(table.height);
  if (!Number.isFinite(table.x) || !Number.isFinite(table.y) || !(width > 0) || !(height > 0)) return false;
  return table.x < view.x + view.width && table.x + width > view.x && table.y < view.y + view.height && table.y + height > view.y;
}

function screenHits(objectRect, viewRect) {
  if (!(objectRect.width > 0) || !(objectRect.height > 0)) return false;
  return !(
    objectRect.right < viewRect.left - 1 ||
    objectRect.left > viewRect.right + 1 ||
    objectRect.bottom < viewRect.top - 1 ||
    objectRect.top > viewRect.bottom + 1
  );
}

function parsedViewBox(value) {
  const parts = String(value || "").trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part)) || !(parts[2] > 0) || !(parts[3] > 0)) return null;
  return { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
}

function attrNumber(node, name) {
  const value = Number(node.getAttribute(name));
  return Number.isFinite(value) ? value : null;
}

function finite(value) {
  return Number.isFinite(value) ? value : null;
}

function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function stable(value) {
  if (Array.isArray(value)) return `[${value.map((item) => stable(item)).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
