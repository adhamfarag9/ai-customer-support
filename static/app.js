/* ============================================================
   Nova Desk — frontend
   ============================================================ */
"use strict";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const state = {
  page: "overview",
  theme: localStorage.getItem("nova-theme") || "light",
  sessionId: sessionStorage.getItem("nova-session") || uuid(),
  chatMessages: [],
  chatConfidences: [],
  chatStartedAt: null,
  busy: false,
  overviewDays: 14,
  analyticsDays: 14,
  conversationStatus: "",
  ticketStatus: "",
  tickets: [],
  knowledge: null,
  health: null,
  modalOnClose: null,
  chartSeq: 0,
};

const EXAMPLES = [
  { icon: "ticket", title: "Start a return", text: "How long do I have to return an item?" },
  { icon: "clock", title: "Track an order", text: "How do I track my package?" },
  { icon: "shield", title: "Reset password", text: "How do I reset my password?" },
  { icon: "bolt", title: "Compare plans", text: "How much is the Pro plan?" },
];

const PAGES = {
  overview: { title: "Overview", crumb: "Workspace", load: loadOverview },
  chat: { title: "Live chat", crumb: "Workspace", load: ensureChat },
  conversations: { title: "Conversations", crumb: "Manage", load: loadConversations },
  tickets: { title: "Tickets", crumb: "Manage", load: loadTickets },
  knowledge: { title: "Knowledge", crumb: "Manage", load: loadKnowledge },
  analytics: { title: "Analytics", crumb: "Insights", load: loadAnalytics },
  settings: { title: "Settings", crumb: "Workspace", load: loadSettings },
};

/* ------------------------------------------------------------
   Utilities
   ------------------------------------------------------------ */
function uuid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return "s-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}

function icon(name, cls = "") {
  return `<svg${cls ? ` class="${cls}"` : ""} aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function fmtInt(value) {
  return new Intl.NumberFormat("en-US").format(Number(value) || 0);
}

function fmtPct(value) {
  const number = Number(value) || 0;
  return Number.isInteger(number) ? `${number}%` : `${number.toFixed(1)}%`;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function shortId(value, length = 8) {
  if (!value) return "—";
  return String(value).slice(0, length);
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("en-US", {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  });
}

function timeAgo(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(value);
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function initials(text) {
  const parts = String(text || "").trim().split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] || "N").toUpperCase() + (parts[1]?.[0] || "").toUpperCase();
}

function debounce(fn, wait = 260) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

let toastTimer;
function toast(message, type = "") {
  const node = $("#toast");
  node.textContent = message;
  node.className = `toast show${type === "error" ? " error" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.className = "toast"; }, 2800);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (body && body.detail) detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch { /* keep default */ }
    throw new Error(detail);
  }
  return response.json();
}

function renderMarkdown(text) {
  const lines = esc(text).split(/\r?\n/);
  let html = "";
  let list = null;
  const closeList = () => { if (list) { html += `</${list}>`; list = null; } };
  const inline = (value) => value
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { closeList(); continue; }
    const bullet = line.match(/^[-*]\s+(.*)$/);
    const numbered = line.match(/^\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      const type = bullet ? "ul" : "ol";
      if (list !== type) { closeList(); html += `<${type}>`; list = type; }
      html += `<li>${inline(bullet ? bullet[1] : numbered[1])}</li>`;
      continue;
    }
    closeList();
    html += `<p>${inline(line)}</p>`;
  }
  closeList();
  return html || "<p></p>";
}

function scoreBar(value, { showNumber = true } = {}) {
  const pct = Math.round(clamp(Number(value) || 0, 0, 1) * 100);
  const tone = pct >= 60 ? "" : pct >= 40 ? " mid" : " low";
  return `<div class="score"><div class="score-track"><div class="score-fill${tone}" style="width:${pct}%"></div></div>${showNumber ? `<span class="score-num">${pct}%</span>` : ""}</div>`;
}

function statusPill(status) {
  const labels = {
    open: "Open", in_progress: "In progress", resolved: "Resolved",
    handoff: "Handoff", answered: "Answered", closed: "Closed",
  };
  const cls = status === "answered" ? "answered" : status;
  return `<span class="status-pill ${esc(cls)}">${esc(labels[status] || status)}</span>`;
}

function emptyState({ iconName = "inbox", title, text, action = "" }) {
  return `<div class="empty-state">
    <div class="empty-icon">${icon(iconName)}</div>
    <strong>${esc(title)}</strong>
    <p>${esc(text)}</p>
    ${action}
  </div>`;
}

/* ------------------------------------------------------------
   Theme + navigation
   ------------------------------------------------------------ */
function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("nova-theme", theme);
  const use = $("#theme-toggle use");
  if (use) use.setAttribute("href", theme === "dark" ? "#i-sun" : "#i-moon");
}

function go(page, { push = true } = {}) {
  if (!PAGES[page]) page = "overview";
  state.page = page;
  $$(".nav-item[data-page]").forEach((item) => {
    item.classList.toggle("active", item.dataset.page === page);
  });
  $$(".page").forEach((section) => section.classList.remove("active"));
  $(`#page-${page}`)?.classList.add("active");
  $("#page-title").textContent = PAGES[page].title;
  $("#page-crumb").textContent = PAGES[page].crumb;
  $("#sidebar")?.classList.remove("open");
  syncMenuButton();
  if (push && location.hash !== `#${page}`) {
    history.replaceState(null, "", `#${page}`);
  }
  window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
  if (PAGES[page].load) PAGES[page].load();
}

/* Sidebar: mobile drawer + desktop collapse. */
const mobileNav = window.matchMedia("(max-width: 900px)");

function sidebarCollapsed() {
  return $(".app-shell")?.classList.contains("sidebar-collapsed") || false;
}

function syncMenuButton() {
  const button = $("#menu-btn");
  if (!button) return;
  if (mobileNav.matches) {
    const open = $("#sidebar")?.classList.contains("open") || false;
    button.setAttribute("aria-expanded", String(open));
    button.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  } else {
    const collapsed = sidebarCollapsed();
    button.setAttribute("aria-expanded", String(!collapsed));
    button.setAttribute("aria-label", collapsed ? "Expand navigation" : "Collapse navigation");
  }
  button.title = button.getAttribute("aria-label");
}

function setSidebarCollapsed(collapsed, { persist = true } = {}) {
  $(".app-shell")?.classList.toggle("sidebar-collapsed", collapsed);
  if (persist) localStorage.setItem("nova-sidebar", collapsed ? "collapsed" : "expanded");
  syncMenuButton();
}

function toggleSidebar() {
  if (mobileNav.matches) {
    $("#sidebar")?.classList.toggle("open");
  } else {
    setSidebarCollapsed(!sidebarCollapsed());
  }
  syncMenuButton();
}

function closeSidebar() {
  if (mobileNav.matches) {
    $("#sidebar")?.classList.remove("open");
    syncMenuButton();
  } else {
    setSidebarCollapsed(true);
  }
}

function setDemoBadge(health) {
  const badge = $("#topbar-demo");
  if (!badge) return;
  badge.hidden = !health || !health.demo_mode;
  badge.title = "This workspace is seeded with synthetic sample data.";
}

function updateHealth(health) {
  state.health = health;
  const dot = $("#status-dot");
  dot.classList.remove("on", "off");
  dot.classList.add("on");
  $("#status-label").textContent = "System online";
  $("#status-detail").textContent = `${health.documents} articles · ${health.chunks} chunks · ${
    health.llm_mode === "enabled" ? "LLM connected" : "offline demo mode"
  }`;
  $("#chat-mode-badge").textContent = health.llm_mode === "enabled" ? "LLM connected" : "Demo mode";
  $("#chat-mode-badge").className = `badge ${health.llm_mode === "enabled" ? "badge-ok" : "badge-info"}`;
  setDemoBadge(health);
  setNavTickets(health.open_tickets);
}

function healthOffline() {
  const dot = $("#status-dot");
  dot.classList.remove("on");
  dot.classList.add("off");
  $("#status-label").textContent = "Server offline";
  $("#status-detail").textContent = "Start the local server and refresh the page.";
  $("#chat-mode-badge").textContent = "Offline";
  $("#chat-mode-badge").className = "badge badge-danger";
}

function setNavTickets(count) {
  const badge = $("#nav-ticket-count");
  if (!badge) return;
  const value = Number(count) || 0;
  badge.textContent = String(value);
  badge.hidden = value <= 0;
}

async function loadHealth() {
  try {
    updateHealth(await api("/api/health"));
  } catch {
    healthOffline();
  }
}

/* ------------------------------------------------------------
   Overview
   ------------------------------------------------------------ */
function kpiCard({ label, value, sub, iconName = "chart", tone = "", tip = "", tipSub = "" }) {
  const tipAttrs = tip ? ` data-tip="${esc(tip)}" data-tip-sub="${esc(tipSub)}"` : "";
  return `<div class="kpi"${tipAttrs}>
    <div class="kpi-top"><span class="kpi-label">${esc(label)}</span><span class="kpi-icon ${tone}">${icon(iconName)}</span></div>
    <div class="kpi-value">${value}</div>
    <div class="kpi-sub">${sub}</div>
  </div>`;
}

async function loadOverview() {
  const sub = $("#overview-sub");
  $("#overview-greeting").textContent = `${greeting()}, Adham`;
  try {
    const [analytics, conversations, health] = await Promise.all([
      api(`/api/analytics?days=${state.overviewDays}`),
      api("/api/conversations?limit=6"),
      api("/api/health"),
    ]);
    updateHealth(health);
    sub.textContent = `${fmtInt(analytics.total_conversations)} conversations from ${formatDate(analytics.period.start)} to ${formatDate(analytics.period.end)}.`;

    $("#overview-kpis").innerHTML = [
      kpiCard({
        label: "Conversations", value: fmtInt(analytics.total_conversations),
        sub: `${fmtInt(analytics.total_messages)} messages handled`, iconName: "inbox", tone: "teal",
        tip: "Conversations", tipSub: `${fmtInt(analytics.total_conversations)} sessions · ${fmtInt(analytics.total_messages)} messages in the last ${analytics.period.days} days`,
      }),
      kpiCard({
        label: "Resolution rate", value: fmtPct(analytics.resolution_rate),
        sub: `<strong>${fmtInt(analytics.answered)}</strong> answered without a human`, iconName: "check", tone: "green",
        tip: "Resolution rate", tipSub: `${fmtInt(analytics.answered)} of ${fmtInt(analytics.answered + analytics.escalated)} messages answered automatically`,
      }),
      kpiCard({
        label: "Human handoffs", value: fmtPct(analytics.escalation_rate),
        sub: `${fmtInt(analytics.escalated)} routed to a team`, iconName: "ticket", tone: "amber",
        tip: "Human handoffs", tipSub: `${fmtInt(analytics.escalated)} messages routed to a team · ${fmtPct(analytics.escalation_rate)} of all messages`,
      }),
      kpiCard({
        label: "Customer satisfaction", value: analytics.feedback_count ? fmtPct(analytics.csat) : "—",
        sub: analytics.feedback_count ? `${analytics.feedback_count} ratings · ${analytics.avg_rating}/5 avg` : "No ratings yet", iconName: "spark", tone: "red",
        tip: "Customer satisfaction", tipSub: analytics.feedback_count ? `${fmtInt(analytics.feedback_count)} ratings · ${analytics.avg_rating}/5 average` : "No ratings collected in this window",
      }),
    ].join("");

    renderVolumeChart($("#overview-chart"), analytics.daily);
    renderResolutionDonut($("#overview-donut"), analytics);
    renderRankList($("#overview-questions"), analytics.top_questions, { emptyText: "No questions in this window yet." });
    renderDepartments($("#overview-departments"), analytics.departments);
    renderRecentConversations(conversations);
  } catch (error) {
    sub.textContent = "Could not load workspace analytics.";
    $("#overview-kpis").innerHTML = "";
    $("#overview-chart").innerHTML = emptyState({
      iconName: "chart", title: "Analytics unavailable",
      text: error.message,
      action: `<button class="btn btn-ghost" id="retry-overview">${icon("refresh")} Retry</button>`,
    });
    $("#retry-overview")?.addEventListener("click", loadOverview);
  }
}

function renderRecentConversations(items) {
  const container = $("#overview-recent");
  if (!items.length) {
    container.innerHTML = emptyState({
      iconName: "chat", title: "No conversations yet",
      text: "Start a conversation with the assistant or load synthetic demo data.",
      action: `<button class="btn btn-primary" data-goto="chat">${icon("plus")} Start a conversation</button>`,
    });
    return;
  }
  container.innerHTML = `<div class="table-wrap"><table class="data-table">
    <thead><tr><th scope="col">Conversation</th><th scope="col">Status</th><th scope="col">Messages</th><th scope="col">Confidence</th><th scope="col">Last activity</th><th scope="col" aria-label="Actions"></th></tr></thead>
    <tbody>${items.map((item) => `<tr class="clickable" data-session="${esc(item.session_id)}" data-tip="${esc(item.title)}" data-tip-sub="${esc(`${fmtInt(item.message_count)} messages · ${Math.round((item.avg_confidence || 0) * 100)}% avg confidence · ${timeAgo(item.last_at)}`)}">
      <td><div class="cell-main"><div class="cell-avatar">${icon("user")}</div><div class="cell-copy"><strong>${esc(item.title)}</strong><span>${esc(item.preview || "No reply recorded")}</span></div></div></td>
      <td>${statusPill(item.status)}</td>
      <td class="cell-muted">${item.message_count}</td>
      <td>${scoreBar(item.avg_confidence)}</td>
      <td class="cell-muted cell-nowrap">${esc(timeAgo(item.last_at))}</td>
      <td class="cell-actions"><button class="link-btn" data-session="${esc(item.session_id)}">View ${icon("arrow")}</button></td>
    </tr>`).join("")}</tbody></table></div>`;
  $$("[data-session]", container).forEach((node) => {
    node.addEventListener("click", (event) => {
      event.stopPropagation();
      openConversation(node.dataset.session);
    });
  });
}

function renderRankList(container, items, { limit = 6, emptyText = "Nothing here yet." } = {}) {
  if (!items || !items.length) {
    container.innerHTML = `<p class="cell-muted">${esc(emptyText)}</p>`;
    return;
  }
  container.innerHTML = items.slice(0, limit).map((item, index) => `<button class="rank-item" data-question="${esc(item.question)}" data-tip="${esc(item.question)}" data-tip-sub="${esc(`${fmtInt(item.count)} conversations · ${item.action === "escalate" ? "handoff" : "answered"} · ${Math.round((item.confidence || 0) * 100)}% avg confidence`)}">
    <span class="rank-index">${index + 1}</span>
    <span class="rank-copy"><strong>${esc(item.question)}</strong><span>${item.action === "escalate" ? "Handoff" : "Answered"} · ${Math.round((item.confidence || 0) * 100)}% confidence</span></span>
    <span class="rank-count">${fmtInt(item.count)}</span>
  </button>`).join("");
  $$("[data-question]", container).forEach((node) => {
    node.addEventListener("click", () => {
      go("chat");
      sendMessage(node.dataset.question);
    });
  });
}

function renderDepartments(container, departments) {
  if (!departments || !departments.length) {
    container.innerHTML = `<p class="cell-muted">No routing data yet.</p>`;
    return;
  }
  const max = Math.max(1, ...departments.map((d) => d.count));
  const total = departments.reduce((sum, item) => sum + item.count, 0);
  const tones = ["", "teal", "amber"];
  container.innerHTML = `<div class="bar-list">${departments.slice(0, 6).map((item, index) => `<div class="bar-item" data-tip="${esc(item.name)}" data-tip-sub="${esc(`${fmtInt(item.count)} handoffs · ${total ? Math.round((item.count / total) * 100) : 0}% of total`)}">
    <span class="bar-label">${esc(item.name)}</span>
    <div class="bar-track"><div class="bar-fill ${tones[index % tones.length]}" style="width:${Math.max(4, (item.count / max) * 100)}%"></div></div>
    <span class="bar-value">${fmtInt(item.count)}</span>
  </div>`).join("")}</div>`;
}

/* Instant chart tooltip (no native title delay). */
function ensureTip() {
  let tip = document.getElementById("chart-tip");
  if (!tip) {
    tip = document.createElement("div");
    tip.id = "chart-tip";
    tip.className = "chart-tip";
    tip.setAttribute("role", "tooltip");
    tip.hidden = true;
    document.body.appendChild(tip);
  }
  return tip;
}

function placeTip(tip, x, y) {
  const margin = 12;
  const rect = tip.getBoundingClientRect();
  let left = x + margin;
  let top = y - rect.height - margin;
  if (left + rect.width > window.innerWidth - 8) left = x - rect.width - margin;
  if (left < 8) left = Math.max(8, window.innerWidth - rect.width - 8);
  if (top < 8) top = y + margin + 6;
  tip.style.left = `${Math.round(Math.max(8, left))}px`;
  tip.style.top = `${Math.round(Math.max(8, top))}px`;
}

function showTip(main, sub, x, y) {
  const tip = ensureTip();
  tip.innerHTML = `<strong>${esc(main)}</strong>${sub ? `<span>${esc(sub)}</span>` : ""}`;
  tip.hidden = false;
  placeTip(tip, x, y);
}

function hideTip() {
  const tip = document.getElementById("chart-tip");
  if (tip) tip.hidden = true;
}

/* Volume chart: nearest-point hover with a guide line, no native tooltip delay. */
function volumePointAt(container, event) {
  const geom = container._volumeGeom;
  if (!geom || !geom.daily.length) return null;
  const svg = container.querySelector("svg");
  if (!svg) return null;
  const rect = svg.getBoundingClientRect();
  if (!rect.width) return null;
  const renderedX = ((event.clientX - rect.left) / rect.width) * geom.W;
  const rawIndex = geom.stepX ? (renderedX - geom.pad.left) / geom.stepX : 0;
  const index = clamp(Math.round(rawIndex), 0, geom.daily.length - 1);
  return { index, day: geom.daily[index], cx: geom.x(index), cy: geom.y(geom.daily[index].total) };
}

function moveVolumeHover(container, event) {
  const point = volumePointAt(container, event);
  if (!point) return;
  const guide = container.querySelector(".chart-guide");
  const focus = container.querySelector(".chart-focus.main");
  const focusHandoff = container.querySelector(".chart-focus.handoff");
  const handoffY = container._volumeGeom.y(point.day.escalated || 0);
  if (guide) {
    guide.setAttribute("x1", point.cx);
    guide.setAttribute("x2", point.cx);
    guide.style.opacity = "1";
  }
  if (focus) {
    focus.setAttribute("cx", point.cx);
    focus.setAttribute("cy", point.cy);
    focus.style.opacity = "1";
  }
  if (focusHandoff) {
    focusHandoff.setAttribute("cx", point.cx);
    focusHandoff.setAttribute("cy", handoffY);
    focusHandoff.style.opacity = "1";
  }
  const total = point.day.total || 0;
  const handoffs = point.day.escalated || 0;
  showTip(
    `${point.day.label} · ${fmtInt(total)} messages`,
    `${fmtInt(handoffs)} handoffs · ${fmtInt(Math.max(0, total - handoffs))} answered automatically`,
    event.clientX,
    event.clientY,
  );
}

function leaveVolumeHover(container) {
  container.querySelectorAll(".chart-guide, .chart-focus").forEach((node) => {
    node.style.opacity = "0";
  });
  hideTip();
}

function renderVolumeChart(container, daily, height = 250) {
  if (!daily || !daily.length || daily.every((day) => !day.total)) {
    container._volumeData = null;
    container._volumeGeom = null;
    hideTip();
    container.innerHTML = `<div class="chart-empty">No message activity in this period.</div>`;
    return;
  }

  const W = Math.max(300, Math.round(container.clientWidth || 680));
  const H = height;
  container._volumeData = { daily, height };
  container._lastChartW = W;

  const pad = { left: 44, right: 16, top: 18, bottom: 30 };
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;
  const rawMax = Math.max(1, ...daily.map((day) => day.total));
  const stepValue = Math.max(1, Math.ceil(rawMax / 4));
  const max = stepValue * 4;
  const stepX = daily.length > 1 ? innerW / (daily.length - 1) : 0;
  const x = (index) => pad.left + (daily.length > 1 ? index * stepX : innerW / 2);
  const y = (value) => pad.top + innerH - (value / max) * innerH;
  const points = daily.map((day, index) => [x(index), y(day.total)]);
  const handoffPoints = daily.map((day, index) => [x(index), y(day.escalated)]);
  const line = smoothPath(points);
  const handoffLine = smoothPath(handoffPoints);
  const area = `${line} L ${x(daily.length - 1)},${pad.top + innerH} L ${pad.left},${pad.top + innerH} Z`;
  const seq = ++state.chartSeq;

  let grid = "";
  for (let i = 0; i <= 4; i += 1) {
    const value = stepValue * i;
    const yPos = y(value);
    grid += `<line class="chart-grid-line" x1="${pad.left}" y1="${yPos}" x2="${W - pad.right}" y2="${yPos}"/>`;
    grid += `<text class="chart-axis-label" x="${pad.left - 9}" y="${yPos + 4}" text-anchor="end">${value}</text>`;
  }

  // Keep date labels readable: space them by rendered width and avoid the last one colliding.
  const labelGap = 56;
  const labelIndices = new Set();
  let lastLabelX = -Infinity;
  for (let index = 0; index < daily.length; index += 1) {
    const pos = x(index);
    if (pos - lastLabelX >= labelGap) {
      labelIndices.add(index);
      lastLabelX = pos;
    }
  }
  const lastIndex = daily.length - 1;
  if (!labelIndices.has(lastIndex)) {
    const previous = [...labelIndices].pop();
    if (previous !== undefined && x(lastIndex) - x(previous) < labelGap) {
      labelIndices.delete(previous);
    }
    labelIndices.add(lastIndex);
  }
  const xLabels = daily.map((day, index) => {
    if (!labelIndices.has(index)) return "";
    const anchor = index === 0 ? "start" : index === lastIndex ? "end" : "middle";
    return `<text class="chart-axis-label" x="${x(index)}" y="${H - 9}" text-anchor="${anchor}">${esc(day.label)}</text>`;
  }).join("");

  const dots = daily.map((day, index) => `<circle class="chart-dot" cx="${x(index)}" cy="${y(day.total)}" r="3.2"/>`).join("");
  const totalMessages = daily.reduce((sum, day) => sum + day.total, 0);
  const peak = daily.reduce((best, day) => (day.total > best.total ? day : best), daily[0]);
  const average = Math.round(totalMessages / daily.length);

  container._volumeGeom = { daily, W, pad, stepX, innerH, x, y };
  if (!container._volumeBound) {
    container._volumeBound = true;
    container.addEventListener("pointermove", (event) => moveVolumeHover(container, event));
    container.addEventListener("pointerleave", () => leaveVolumeHover(container));
  }

  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily message volume chart">
    <defs>
      <linearGradient id="chartFill${seq}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--primary)" stop-opacity="0.26"/>
        <stop offset="100%" stop-color="var(--primary)" stop-opacity="0.02"/>
      </linearGradient>
    </defs>
    ${grid}
    <path d="${area}" fill="url(#chartFill${seq})"/>
    <path d="${line}" fill="none" stroke="var(--primary)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${handoffLine}" fill="none" stroke="var(--amber)" stroke-width="1.8" stroke-dasharray="5 4" stroke-linecap="round"/>
    <line class="chart-guide" x1="${pad.left}" y1="${pad.top}" x2="${pad.left}" y2="${pad.top + innerH}" style="opacity:0"/>
    ${dots}
    <circle class="chart-focus main" cx="0" cy="0" r="5" style="opacity:0"/>
    <circle class="chart-focus handoff" cx="0" cy="0" r="3.6" style="opacity:0"/>
    ${xLabels}
  </svg>
  <div class="chart-foot">
    <div><span>Total messages</span><strong>${fmtInt(totalMessages)}</strong></div>
    <div><span>Daily average</span><strong>${fmtInt(average)}</strong></div>
    <div><span>Busiest day</span><strong>${esc(peak.label)} · ${fmtInt(peak.total)}</strong></div>
  </div>`;
}

function smoothPath(points) {
  if (!points.length) return "";
  if (points.length === 1) return `M ${points[0][0]},${points[0][1]}`;
  let path = `M ${points[0][0]},${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const mid = (x0 + x1) / 2;
    path += ` C ${mid},${y0} ${mid},${y1} ${x1},${y1}`;
  }
  return path;
}

function donutSvg(segments, centerValue, centerLabel) {
  const total = segments.reduce((sum, item) => sum + item.value, 0);
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const rings = segments.filter((item) => item.value > 0).map((item) => {
    const length = total ? (item.value / total) * circumference : 0;
    const share = total ? Math.round((item.value / total) * 100) : 0;
    const ring = `<circle cx="60" cy="60" r="${radius}" fill="none" stroke="${item.color}" stroke-width="13"
      stroke-dasharray="${length} ${circumference - length}" stroke-dashoffset="${-offset}"
      transform="rotate(-90 60 60)" stroke-linecap="${segments.filter((s) => s.value > 0).length > 1 ? "butt" : "round"}"
      data-tip="${esc(item.tip || item.label)}"
      data-tip-sub="${esc(`${fmtInt(item.value)} messages · ${share}% of total`)}"/>`;
    offset += length;
    return ring;
  }).join("");
  return `<svg class="donut-svg" viewBox="0 0 120 120" role="img" aria-label="Distribution chart">
    <circle cx="60" cy="60" r="${radius}" fill="none" stroke="var(--surface-3)" stroke-width="13"/>
    ${rings}
    <text class="donut-center-value" x="60" y="59" text-anchor="middle">${esc(centerValue)}</text>
    <text class="donut-center-label" x="60" y="73" text-anchor="middle">${esc(centerLabel)}</text>
  </svg>`;
}

function renderResolutionDonut(container, analytics) {
  const total = analytics.answered + analytics.escalated;
  const contained = total ? (analytics.answered / total) * 100 : 0;
  const pct = (value) => (total ? Math.round((value / total) * 100) : 0);
  const answeredShare = pct(analytics.answered);
  const escalatedShare = pct(analytics.escalated);
  container.innerHTML = `<div class="resolution">
    <div class="resolution-donut" data-tip="Containment rate" data-tip-sub="${esc(`${fmtInt(analytics.answered)} of ${fmtInt(total)} messages answered without a human`)}">
      ${donutSvg([
        { label: "Answered automatically", tip: "Answered automatically", value: analytics.answered, color: "var(--green)" },
        { label: "Routed to a human", tip: "Routed to a human", value: analytics.escalated, color: "var(--amber)" },
      ], total ? `${Math.round(contained)}%` : "—", "contained")}
      <p class="resolution-note">of messages answered automatically</p>
    </div>
    <div class="resolution-legend">
      <div class="resolution-row" data-tip="Answered automatically" data-tip-sub="${esc(`${fmtInt(analytics.answered)} messages · ${answeredShare}% of all messages`)}">
        <i class="dot green"></i>
        <div class="resolution-row-copy"><strong>${fmtInt(analytics.answered)}</strong><span>Answered automatically</span></div>
        <b>${answeredShare}%</b>
      </div>
      <div class="resolution-row" data-tip="Routed to a human" data-tip-sub="${esc(`${fmtInt(analytics.escalated)} messages · ${escalatedShare}% of all messages`)}">
        <i class="dot amber"></i>
        <div class="resolution-row-copy"><strong>${fmtInt(analytics.escalated)}</strong><span>Routed to a human</span></div>
        <b>${escalatedShare}%</b>
      </div>
    </div>
    <div class="resolution-foot" data-tip="Total messages" data-tip-sub="${esc(`${fmtInt(analytics.total_messages)} messages in this window`)}"><span>Total messages</span><strong>${fmtInt(analytics.total_messages)}</strong></div>
  </div>`;
}

/* ------------------------------------------------------------
   Chat
   ------------------------------------------------------------ */
function ensureChat() {
  if (!state.chatMessages.length && !$("#messages .welcome") && !$("#messages .row")) {
    renderWelcome();
  }
}

function renderWelcome() {
  const messages = $("#messages");
  messages.innerHTML = `<div class="welcome">
    <span class="welcome-kicker">${icon("spark")} Nova assistant</span>
    <h2>How can I help your customer today?</h2>
    <p>I answer only from Nova Store's official articles, show the source behind every reply, and route anything uncertain to a human team.</p>
    <div class="suggestion-grid">
      ${EXAMPLES.map((item) => `<button class="suggestion" data-suggest="${esc(item.text)}">
        ${icon(item.icon)}<div><strong>${esc(item.title)}</strong><span>${esc(item.text)}</span></div>
      </button>`).join("")}
    </div>
  </div>`;
  $$("[data-suggest]", messages).forEach((button) => {
    button.addEventListener("click", () => sendMessage(button.dataset.suggest));
  });
  setChips(EXAMPLES.map((item) => item.text));
}

function clearWelcome() {
  $("#messages .welcome")?.remove();
}

function setChips(questions) {
  const chips = $("#chips");
  chips.innerHTML = "";
  (questions || []).slice(0, 6).forEach((question) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.textContent = question;
    button.addEventListener("click", () => sendMessage(question));
    chips.append(button);
  });
}

function appendUser(text) {
  clearWelcome();
  const row = document.createElement("div");
  row.className = "row user";
  row.innerHTML = `<div class="row-avatar">${icon("user")}</div>
    <div class="stack"><div class="bubble">${renderMarkdown(text)}</div></div>`;
  $("#messages").append(row);
  state.chatMessages.push({ role: "user", text });
  scrollMessages();
}

function appendAssistant(data, { rating = null, restored = false } = {}) {
  clearWelcome();
  const answered = data.action === "answer";
  const percent = Math.round((Number(data.confidence) || 0) * 100);
  const confidenceTone = percent >= 60 ? "ok" : percent >= 40 ? "warn" : "danger";
  const modeLabel = data.mode === "routing"
    ? "Human handoff"
    : data.mode === "llm" ? "LLM grounded" : "Extractive demo";

  const sources = Array.isArray(data.sources) ? data.sources.filter((source) => source && source.doc) : [];
  const sourceHtml = sources.length ? `<details class="sources">
    <summary>${icon("book")} ${sources.length} source${sources.length === 1 ? "" : "s"} used ${icon("arrow")}</summary>
    ${sources.map((source) => `<div class="source-item">
      <div class="source-title">${esc(source.title || source.doc)}</div>
      <div class="source-section">${esc(source.section || "")}</div>
      ${source.excerpt ? `<div class="source-excerpt">${esc(source.excerpt)}</div>` : ""}
    </div>`).join("")}
  </details>` : "";

  const ticketHtml = data.ticket_id ? `<div class="ticket-card">
    ${icon("ticket")}
    <div><strong>Ticket ${esc(data.ticket_id)}</strong><span>Routed to ${esc(data.department || "General Support")}</span></div>
    <button type="button" data-open-tickets>Open ${icon("arrow")}</button>
  </div>` : "";

  const ratingLabel = rating ? `<span>You rated this ${rating}/5</span>` : "";
  const feedback = rating
    ? `<div class="feedback">${ratingLabel}</div>`
    : `<div class="feedback"><span>Was this helpful?</span>
        <button type="button" data-rating="5" title="Helpful">${icon("up")} Yes</button>
        <button type="button" data-rating="2" title="Not helpful">${icon("down")} No</button>
      </div>`;

  const stack = document.createElement("div");
  stack.className = "stack";
  stack.innerHTML = `<div class="meta">
      <span class="badge ${answered ? "badge-ok" : "badge-warn"}">${answered ? "Direct answer" : "Human handoff"}</span>
      <span class="badge badge-${confidenceTone}">Confidence ${percent}%</span>
      <span>${esc(modeLabel)}</span>
      <span>${fmtInt(data.latency_ms)} ms</span>
      <button type="button" class="link-btn" data-copy title="Copy answer">${icon("copy")} Copy</button>
    </div>
    <div class="bubble">${renderMarkdown(data.answer || "")}</div>
    ${sourceHtml}
    ${ticketHtml}
    ${feedback}`;

  const row = document.createElement("div");
  row.className = "row assistant";
  row.innerHTML = `<div class="row-avatar">${icon("spark")}</div>`;
  row.append(stack);
  $("#messages").append(row);

  const copy = $("[data-copy]", stack);
  copy?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(data.answer || "");
      toast("Answer copied");
    } catch {
      toast("Could not copy the answer", "error");
    }
  });

  $("[data-open-tickets]", stack)?.addEventListener("click", () => go("tickets"));

  $$("[data-rating]", stack).forEach((button) => {
    button.addEventListener("click", async () => {
      $$("[data-rating]", stack).forEach((other) => { other.disabled = true; });
      try {
        await api("/api/feedback", {
          method: "POST",
          body: JSON.stringify({ message_id: data.message_id, rating: Number(button.dataset.rating) }),
        });
        $(".feedback", stack).innerHTML = `<span>Thanks for the feedback ${icon("check")}</span>`;
        toast("Feedback saved");
      } catch (error) {
        $$("[data-rating]", stack).forEach((other) => { other.disabled = false; });
        toast(error.message, "error");
      }
    });
  });

  if (!restored) {
    state.chatMessages.push({ role: "assistant", data });
  }
  scrollMessages();
}

function appendTyping() {
  clearWelcome();
  const row = document.createElement("div");
  row.className = "row assistant typing";
  row.innerHTML = `<div class="row-avatar">${icon("spark")}</div>
    <div class="bubble"><span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span></div>`;
  $("#messages").append(row);
  scrollMessages();
  return row;
}

function appendError(message) {
  clearWelcome();
  const row = document.createElement("div");
  row.className = "row assistant";
  row.innerHTML = `<div class="row-avatar">${icon("alert")}</div>
    <div class="stack"><div class="bubble"><strong>I couldn't reach the assistant.</strong><br>${esc(message)}<br><br>Check that the local server is running, then try again.</div></div>`;
  $("#messages").append(row);
  scrollMessages();
}

function scrollMessages() {
  const box = $("#messages");
  box.scrollTop = box.scrollHeight;
}

function updateSessionPanel(data) {
  if (!state.chatStartedAt) state.chatStartedAt = new Date().toISOString();
  if (data && data.action === "escalate") {
    $("#session-status").textContent = "Handoff";
    $("#session-status").className = "badge badge-warn";
  } else if (data) {
    $("#session-status").textContent = "Answered";
    $("#session-status").className = "badge badge-ok";
  }
  $("#session-id").textContent = shortId(state.sessionId);
  $("#session-count").textContent = String(state.chatMessages.filter((m) => m.role === "user").length);
  const avg = state.chatConfidences.length
    ? state.chatConfidences.reduce((a, b) => a + b, 0) / state.chatConfidences.length
    : 0;
  $("#session-confidence").textContent = state.chatConfidences.length ? `${Math.round(avg * 100)}%` : "—";
  $("#session-started").textContent = state.chatStartedAt ? formatDateTime(state.chatStartedAt) : "—";

  const dot = $("#nav-chat-dot");
  if (dot) {
    dot.hidden = !state.chatMessages.length;
    dot.title = "A conversation is active in this browser tab";
  }
}

async function sendMessage(text) {
  const message = String(text || "").trim();
  if (!message || state.busy) return;
  state.busy = true;
  $("#send").disabled = true;
  appendUser(message);
  setChips([]);
  const typing = appendTyping();

  try {
    const data = await api("/api/chat", {
      method: "POST",
      body: JSON.stringify({ message, session_id: state.sessionId }),
    });
    typing.remove();
    state.chatConfidences.push(Number(data.confidence) || 0);
    sessionStorage.setItem("nova-session", state.sessionId);
    appendAssistant(data);
    updateSessionPanel(data);
    setChips(data.suggestions || []);
  } catch (error) {
    typing.remove();
    appendError(error.message);
    toast("The assistant could not answer", "error");
  } finally {
    state.busy = false;
    $("#send").disabled = false;
    updateSessionPanel(null);
    $("#input").focus();
  }
}

function newChat() {
  state.sessionId = uuid();
  state.chatMessages = [];
  state.chatConfidences = [];
  state.chatStartedAt = null;
  sessionStorage.removeItem("nova-session");
  sessionStorage.setItem("nova-session", state.sessionId);
  $("#messages").innerHTML = "";
  setChips([]);
  $("#session-status").textContent = "New";
  $("#session-status").className = "badge badge-neutral";
  $("#session-id").textContent = "—";
  $("#session-count").textContent = "0";
  $("#session-confidence").textContent = "—";
  $("#session-started").textContent = "—";
  const dot = $("#nav-chat-dot");
  if (dot) dot.hidden = true;
  renderWelcome();
  go("chat");
  $("#input").focus();
}

async function restoreSession(hasStoredSession = true) {
  if (!hasStoredSession) return;
  const stored = sessionStorage.getItem("nova-session");
  if (!stored) return;
  try {
    const conversation = await api(`/api/conversations/${encodeURIComponent(stored)}`);
    if (!conversation.messages?.length) return;
    state.sessionId = stored;
    state.chatStartedAt = conversation.started_at;
    $("#messages").innerHTML = "";
    conversation.messages.forEach((entry) => {
      appendUser(entry.message || "");
      const rating = entry.feedback ? entry.feedback.rating : null;
      appendAssistant({
        message_id: entry.message_id,
        answer: entry.answer || "This message has no stored answer.",
        sources: entry.sources || [],
        confidence: entry.confidence,
        action: entry.action,
        mode: entry.mode,
        latency_ms: entry.latency_ms,
        ticket_id: entry.ticket_id,
        department: entry.department,
      }, { rating, restored: true });
      state.chatConfidences.push(Number(entry.confidence) || 0);
    });
    updateSessionPanel(conversation.messages[conversation.messages.length - 1]);
    setChips(EXAMPLES.map((item) => item.text));
  } catch {
    sessionStorage.removeItem("nova-session");
  }
}

/* ------------------------------------------------------------
   Conversations
   ------------------------------------------------------------ */
async function loadConversations() {
  const container = $("#conversations-table");
  const params = new URLSearchParams({ limit: "200" });
  if (state.conversationStatus) params.set("status", state.conversationStatus);
  const query = $("#conversation-search")?.value.trim();
  if (query) params.set("q", query);

  try {
    const items = await api(`/api/conversations?${params.toString()}`);
    if (!items.length) {
      container.innerHTML = emptyState({
        iconName: "inbox", title: "No conversations found",
        text: query ? "Try a different search term or clear the filters." : "Start a conversation in Live chat and it will appear here.",
        action: `<button class="btn btn-primary" data-goto="chat">${icon("plus")} Open Live chat</button>`,
      });
      return;
    }
    container.innerHTML = `<div class="table-wrap"><table class="data-table">
      <thead><tr><th scope="col">Conversation</th><th scope="col">Status</th><th scope="col">Messages</th><th scope="col">Confidence</th><th scope="col">Department</th><th scope="col">Last activity</th><th scope="col" aria-label="Actions"></th></tr></thead>
      <tbody>${items.map((item) => `<tr class="clickable" data-session="${esc(item.session_id)}">
        <td><div class="cell-main"><div class="cell-avatar">${icon("user")}</div><div class="cell-copy"><strong>${esc(item.title)}</strong><span>${esc(item.preview || "No reply recorded")}</span></div></div></td>
        <td>${statusPill(item.status)}</td>
        <td class="cell-muted">${item.message_count}</td>
        <td>${scoreBar(item.avg_confidence)}</td>
        <td class="cell-muted">${esc(item.department)}</td>
        <td class="cell-muted cell-nowrap">${esc(timeAgo(item.last_at))}</td>
        <td class="cell-actions"><button class="link-btn" data-session="${esc(item.session_id)}">View ${icon("arrow")}</button></td>
      </tr>`).join("")}</tbody></table></div>`;
    $$("[data-session]", container).forEach((node) => {
      node.addEventListener("click", (event) => {
        event.stopPropagation();
        openConversation(node.dataset.session);
      });
    });
  } catch (error) {
    container.innerHTML = emptyState({
      iconName: "alert", title: "Could not load conversations", text: error.message,
      action: `<button class="btn btn-ghost" id="retry-conversations">${icon("refresh")} Retry</button>`,
    });
    $("#retry-conversations")?.addEventListener("click", loadConversations);
  }
}

async function openConversation(sessionId) {
  try {
    const conversation = await api(`/api/conversations/${encodeURIComponent(sessionId)}`);
    const body = document.createElement("div");
    body.className = "transcript";
    body.innerHTML = conversation.messages.map((entry) => `<div class="transcript-turn">
      <div class="transcript-q"><span class="q-mark">${icon("user")}</span><strong>${esc(entry.message)}</strong></div>
      <div class="transcript-a">
        <p>${renderMarkdown(entry.answer || "No answer recorded.")}</p>
        <div class="transcript-meta">
          <span class="badge ${entry.action === "answer" ? "badge-ok" : "badge-warn"}">${entry.action === "answer" ? "Answered" : "Handoff"}</span>
          <span class="badge badge-neutral">${Math.round((entry.confidence || 0) * 100)}% confidence</span>
          <span class="badge badge-info">${esc(entry.mode || "offline")}</span>
          ${entry.feedback ? `<span class="badge badge-ok">Rated ${entry.feedback.rating}/5</span>` : ""}
          <span class="cell-muted">${esc(formatDateTime(entry.at))}</span>
        </div>
        ${entry.sources?.length ? `<div class="transcript-sources">${entry.sources.map((source) => `<span class="source-chip">${esc(source.title || source.doc || "Source")}</span>`).join("")}</div>` : ""}
      </div>
    </div>`).join("");

    const footer = document.createElement("div");
    const close = document.createElement("button");
    close.className = "btn btn-ghost";
    close.textContent = "Close";
    close.addEventListener("click", closeModal);
    footer.append(close);
    if (conversation.tickets?.length) {
      const ticketButton = document.createElement("button");
      ticketButton.className = "btn btn-primary";
      ticketButton.innerHTML = `${icon("ticket")} View tickets`;
      ticketButton.addEventListener("click", () => { closeModal(); go("tickets"); });
      footer.append(ticketButton);
    }

    openModal({
      title: conversation.title,
      subtitle: `${conversation.messages.length} messages · started ${formatDateTime(conversation.started_at)} · ${conversation.status === "handoff" ? "has a handoff" : "fully answered"}`,
      body,
      footer,
      wide: true,
    });
  } catch (error) {
    toast(error.message, "error");
  }
}

/* ------------------------------------------------------------
   Tickets
   ------------------------------------------------------------ */
async function loadTickets() {
  const container = $("#tickets-table");
  try {
    state.tickets = await api("/api/tickets");
    hydrateDepartments();
    renderTicketKpis();
    renderTickets();
    setNavTickets(state.tickets.filter((ticket) => ticket.status === "open").length);
  } catch (error) {
    container.innerHTML = emptyState({
      iconName: "alert", title: "Could not load tickets", text: error.message,
      action: `<button class="btn btn-ghost" id="retry-tickets">${icon("refresh")} Retry</button>`,
    });
    $("#retry-tickets")?.addEventListener("click", loadTickets);
  }
}

function hydrateDepartments() {
  const select = $("#ticket-department");
  if (!select) return;
  const current = select.value;
  const departments = [...new Set(state.tickets.map((ticket) => ticket.department).filter(Boolean))].sort();
  select.innerHTML = `<option value="">All departments</option>${departments.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join("")}`;
  select.value = current;
}

function filteredTickets() {
  const query = ($("#ticket-search")?.value || "").trim().toLowerCase();
  const department = $("#ticket-department")?.value || "";
  return state.tickets.filter((ticket) => {
    if (state.ticketStatus && ticket.status !== state.ticketStatus) return false;
    if (department && ticket.department !== department) return false;
    if (query) {
      const haystack = `${ticket.id} ${ticket.message} ${ticket.department}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

function renderTicketKpis() {
  const counts = { open: 0, in_progress: 0, resolved: 0 };
  state.tickets.forEach((ticket) => { counts[ticket.status] = (counts[ticket.status] || 0) + 1; });
  const avg = state.tickets.length
    ? state.tickets.reduce((sum, ticket) => sum + (Number(ticket.confidence) || 0), 0) / state.tickets.length
    : 0;
  $("#ticket-kpis").innerHTML = [
    kpiCard({ label: "Open", value: fmtInt(counts.open), sub: "Waiting for a first reply", iconName: "ticket", tone: "amber" }),
    kpiCard({ label: "In progress", value: fmtInt(counts.in_progress), sub: "Being handled by a team", iconName: "clock", tone: "" }),
    kpiCard({ label: "Resolved", value: fmtInt(counts.resolved), sub: "Closed by an agent", iconName: "check", tone: "green" }),
    kpiCard({ label: "Avg. confidence", value: `${Math.round(avg * 100)}%`, sub: "At the moment of handoff", iconName: "chart", tone: "teal" }),
  ].join("");
}

function renderTickets() {
  const container = $("#tickets-table");
  const items = filteredTickets();
  $$("#ticket-filter button").forEach((button) => {
    button.classList.toggle("active", button.dataset.status === state.ticketStatus);
  });

  if (!items.length) {
    const hasFilters = state.ticketStatus || ($("#ticket-search")?.value || "").trim() || ($("#ticket-department")?.value || "");
    container.innerHTML = emptyState({
      iconName: "ticket", title: hasFilters ? "No tickets match these filters" : "No tickets yet",
      text: hasFilters ? "Try a different status, department or search term." : "Ask the assistant something outside the knowledge base and the handoff will appear here.",
      action: `<button class="btn btn-primary" data-goto="chat">${icon("chat")} Test a handoff</button>`,
    });
    return;
  }

  container.innerHTML = `<div class="table-wrap"><table class="data-table">
    <thead><tr><th scope="col">Ticket</th><th scope="col">Customer question</th><th scope="col">Department</th><th scope="col">Confidence</th><th scope="col">Created</th><th scope="col">Status</th></tr></thead>
    <tbody>${items.map((ticket) => `<tr class="clickable" data-ticket="${esc(ticket.id)}">
      <td><div class="cell-copy"><strong>#${esc(ticket.id)}</strong><span>${ticket.priority === "high" ? "High priority" : "Normal priority"}</span></div></td>
      <td><div class="cell-copy"><strong>${esc(ticket.message)}</strong><span>${esc((ticket.suggested_sources || []).join(", ") || "No suggested source")}</span></div></td>
      <td class="cell-muted">${esc(ticket.department || "General Support")}</td>
      <td>${scoreBar(ticket.confidence)}</td>
      <td class="cell-muted cell-nowrap">${esc(timeAgo(ticket.created_at))}</td>
      <td><select class="status-select ${esc(ticket.status)}" data-ticket-status="${esc(ticket.id)}" aria-label="Ticket status">
        <option value="open" ${ticket.status === "open" ? "selected" : ""}>Open</option>
        <option value="in_progress" ${ticket.status === "in_progress" ? "selected" : ""}>In progress</option>
        <option value="resolved" ${ticket.status === "resolved" ? "selected" : ""}>Resolved</option>
      </select></td>
    </tr>`).join("")}</tbody></table></div>`;

  $$("[data-ticket-status]", container).forEach((select) => {
    select.addEventListener("click", (event) => event.stopPropagation());
    select.addEventListener("change", async (event) => {
      const ticketId = select.dataset.ticketStatus;
      select.disabled = true;
      try {
        const updated = await api(`/api/tickets/${encodeURIComponent(ticketId)}`, {
          method: "PATCH",
          body: JSON.stringify({ status: select.value }),
        });
        const ticket = state.tickets.find((item) => item.id === ticketId);
        if (ticket) Object.assign(ticket, updated);
        select.className = `status-select ${updated.status}`;
        renderTicketKpis();
        setNavTickets(state.tickets.filter((item) => item.status === "open").length);
        toast(`Ticket ${ticketId} marked ${updated.status.replace("_", " ")}`);
        if (state.ticketStatus && updated.status !== state.ticketStatus) {
          renderTickets();
        }
      } catch (error) {
        toast(error.message, "error");
      } finally {
        select.disabled = false;
      }
    });
  });

  $$("[data-ticket]", container).forEach((row) => {
    row.addEventListener("click", () => openTicket(row.dataset.ticket));
  });
}

function openTicket(ticketId) {
  const ticket = state.tickets.find((item) => item.id === ticketId);
  if (!ticket) return;
  const body = document.createElement("div");
  body.className = "setting-list";
  body.innerHTML = `
    <div class="setting-row"><span class="sr-label">Customer question</span><span class="sr-value">${esc(ticket.message)}</span></div>
    <div class="setting-row"><span class="sr-label">Department</span><span class="sr-value">${esc(ticket.department || "General Support")}</span></div>
    <div class="setting-row"><span class="sr-label">Confidence</span><span class="sr-value">${Math.round((ticket.confidence || 0) * 100)}%</span></div>
    <div class="setting-row"><span class="sr-label">Priority</span><span class="sr-value">${ticket.priority === "high" ? "High" : "Normal"}</span></div>
    <div class="setting-row"><span class="sr-label">Status</span><span class="sr-value">${statusPill(ticket.status)}</span></div>
    <div class="setting-row"><span class="sr-label">Created</span><span class="sr-value">${esc(formatDateTime(ticket.created_at))}</span></div>
    <div class="setting-row"><span class="sr-label">Updated</span><span class="sr-value">${esc(formatDateTime(ticket.updated_at))}</span></div>
    <div class="setting-row"><span class="sr-label">Suggested sources</span><span class="sr-value">${esc((ticket.suggested_sources || []).join(", ") || "None")}</span></div>`;

  const footer = document.createElement("div");
  const close = document.createElement("button");
  close.className = "btn btn-ghost";
  close.textContent = "Close";
  close.addEventListener("click", closeModal);
  footer.append(close);
  if (ticket.session_id) {
    const button = document.createElement("button");
    button.className = "btn btn-primary";
    button.innerHTML = `${icon("chat")} Open conversation`;
    button.addEventListener("click", () => { closeModal(); openConversation(ticket.session_id); });
    footer.append(button);
  }

  openModal({
    title: `Ticket ${ticket.id}`,
    subtitle: `${ticket.department || "General Support"} · ${timeAgo(ticket.created_at)}`,
    body,
    footer,
  });
}

/* ------------------------------------------------------------
   Knowledge
   ------------------------------------------------------------ */
async function loadKnowledge(force = false) {
  const grid = $("#doc-grid");
  try {
    if (!state.knowledge || force) {
      const [summary, health] = await Promise.all([api("/api/knowledge"), api("/api/health")]);
      state.knowledge = summary;
      if (health) updateHealth(health);
    }
    const data = state.knowledge;
    $("#knowledge-kpis").innerHTML = [
      kpiCard({ label: "Documents", value: fmtInt(data.total_documents), sub: "Markdown articles", iconName: "book", tone: "" }),
      kpiCard({ label: "Sections", value: fmtInt(data.total_sections), sub: "Individually cited passages", iconName: "grid", tone: "teal" }),
      kpiCard({ label: "Chunks", value: fmtInt(data.total_chunks), sub: "Retrieval units in the index", iconName: "database", tone: "green" }),
      kpiCard({ label: "Ranking", value: "BM25", sub: "Pure Python · zero external services", iconName: "bolt", tone: "amber" }),
    ].join("");
    renderDocs();
  } catch (error) {
    grid.innerHTML = emptyState({
      iconName: "alert", title: "Could not load the knowledge base", text: error.message,
      action: `<button class="btn btn-ghost" id="retry-knowledge">${icon("refresh")} Retry</button>`,
    });
    $("#retry-knowledge")?.addEventListener("click", () => loadKnowledge(true));
  }
}

function renderDocs() {
  const grid = $("#doc-grid");
  const query = ($("#knowledge-search")?.value || "").trim().toLowerCase();
  const docs = (state.knowledge?.documents || []).filter((doc) => {
    if (!query) return true;
    return `${doc.title} ${doc.keywords} ${(doc.sections || []).join(" ")}`.toLowerCase().includes(query);
  });

  if (!docs.length) {
    grid.innerHTML = emptyState({
      iconName: "search", title: "No articles match",
      text: "Try a different keyword, or add a markdown file to the knowledge folder and re-index.",
    });
    return;
  }

  grid.innerHTML = docs.map((doc) => {
    const keywords = String(doc.keywords || "").split(",").map((value) => value.trim()).filter(Boolean);
    const sections = doc.sections || [];
    return `<article class="doc-card" data-doc="${esc(doc.doc)}">
      <div class="doc-top">
        <div class="doc-icon">${icon("book")}</div>
        <div class="doc-title"><strong>${esc(doc.title)}</strong><span>${esc(doc.doc)}.md · ${doc.chunks} chunks</span></div>
      </div>
      <div class="doc-keywords">${keywords.slice(0, 6).map((keyword) => `<span>${esc(keyword)}</span>`).join("")}</div>
      <div class="doc-sections">${sections.slice(0, 5).map((section) => `<span>${esc(section)}</span>`).join("")}${sections.length > 5 ? `<span>+${sections.length - 5} more sections</span>` : ""}</div>
      <div class="doc-foot">
        <span class="meta-text">${sections.length} sections</span>
        <button class="link-btn" data-open-doc="${esc(doc.doc)}">Open article ${icon("arrow")}</button>
      </div>
    </article>`;
  }).join("");

  $$("[data-open-doc]", grid).forEach((button) => {
    button.addEventListener("click", () => openArticle(button.dataset.openDoc));
  });
}

async function openArticle(doc) {
  try {
    const article = await api(`/api/knowledge/${encodeURIComponent(doc)}`);
    const body = document.createElement("div");
    body.className = "article";
    const keywords = String(article.keywords || "").split(",").map((value) => value.trim()).filter(Boolean);
    body.innerHTML = `
      <div class="article-meta">${keywords.map((keyword) => `<span class="source-chip">${esc(keyword)}</span>`).join("")}</div>
      ${article.sections.map((section) => `<section class="article-section">
        <h4>${esc(section.title)}</h4>
        <p>${renderMarkdown(section.text)}</p>
      </section>`).join("")}`;
    openModal({
      title: article.title,
      subtitle: `${article.chunks} retrievable chunks · source of truth for answers on this topic`,
      body,
      wide: true,
    });
  } catch (error) {
    toast(error.message, "error");
  }
}

/* ------------------------------------------------------------
   Analytics
   ------------------------------------------------------------ */
async function loadAnalytics() {
  try {
    const data = await api(`/api/analytics?days=${state.analyticsDays}`);
    $("#analytics-window").textContent = `Last ${data.period.days} days · ${formatDate(data.period.start)} to ${formatDate(data.period.end)}`;

    $("#analytics-kpis").innerHTML = [
      kpiCard({ label: "Conversations", value: fmtInt(data.total_conversations), sub: `${fmtInt(data.total_messages)} messages`, iconName: "inbox", tone: "teal" }),
      kpiCard({ label: "Resolution rate", value: fmtPct(data.resolution_rate), sub: `${fmtInt(data.answered)} auto-answered`, iconName: "check", tone: "green" }),
      kpiCard({ label: "Human handoffs", value: fmtInt(data.escalated), sub: `${fmtPct(data.escalation_rate)} of messages`, iconName: "ticket", tone: "amber" }),
      kpiCard({ label: "CSAT", value: data.feedback_count ? fmtPct(data.csat) : "—", sub: `${data.feedback_count} ratings · ${data.avg_rating}/5`, iconName: "spark", tone: "red" }),
      kpiCard({ label: "Avg. confidence", value: `${Math.round(data.avg_confidence * 100)}%`, sub: "Retrieval + coverage score", iconName: "chart", tone: "" }),
      kpiCard({ label: "Avg. response", value: `${fmtInt(data.avg_latency_ms)} ms`, sub: "Retrieval + generation time", iconName: "clock", tone: "teal" }),
    ].join("");

    renderVolumeChart($("#analytics-chart"), data.daily, 250);
    renderResolutionDonut($("#analytics-donut"), data);
    renderConfidenceHistogram($("#analytics-confidence"), data.confidence_buckets);
    renderGauge($("#analytics-csat"), data.csat, {
      label: "Positive ratings",
      note: data.feedback_count ? `${data.feedback_count} responses collected` : "No ratings collected yet",
    });
    renderDepartments($("#analytics-departments"), data.departments);
    renderAnalyticsQuestions(data.top_questions);
  } catch (error) {
    $("#analytics-kpis").innerHTML = emptyState({
      iconName: "alert", title: "Could not load analytics", text: error.message,
      action: `<button class="btn btn-ghost" id="retry-analytics">${icon("refresh")} Retry</button>`,
    });
    $("#retry-analytics")?.addEventListener("click", loadAnalytics);
  }
}

function renderConfidenceHistogram(container, buckets) {
  if (!buckets?.length) {
    container.innerHTML = `<p class="cell-muted">No confidence data yet.</p>`;
    return;
  }
  const max = Math.max(1, ...buckets.map((bucket) => bucket.count));
  const total = buckets.reduce((sum, bucket) => sum + (bucket.count || 0), 0);
  container.innerHTML = `<div class="hist">${buckets.map((bucket) => {
    const share = total ? Math.round((bucket.count / total) * 100) : 0;
    return `<div class="hist-col" data-tip="Confidence ${esc(bucket.label)}" data-tip-sub="${esc(`${fmtInt(bucket.count)} messages · ${share}% of replies`)}">
      <div class="hist-bar" style="height:${Math.max(3, (bucket.count / max) * 100)}%"><span>${bucket.count}</span></div>
      <div class="hist-label">${esc(bucket.label)}</div>
    </div>`;
  }).join("")}</div>`;
}

function renderGauge(container, value, { label = "", note = "" } = {}) {
  const pct = clamp(Number(value) || 0, 0, 100);
  const length = Math.PI * 52;
  const dash = (pct / 100) * length;
  container.innerHTML = `<div class="gauge-wrap" data-tip="${esc(label || "Customer satisfaction")}" data-tip-sub="${esc(`${fmtPct(pct)} positive${note ? ` · ${note}` : ""}`)}">
    <svg width="140" height="80" viewBox="0 0 140 80" role="img" aria-label="${esc(label)} ${fmtPct(pct)}">
      <path d="M18 70 A52 52 0 0 1 122 70" fill="none" stroke="var(--surface-3)" stroke-width="11" stroke-linecap="round"/>
      <path d="M18 70 A52 52 0 0 1 122 70" fill="none" stroke="var(--green)" stroke-width="11" stroke-linecap="round" stroke-dasharray="${dash} ${length}"/>
    </svg>
    <div class="gauge-value">${fmtPct(pct)}</div>
    <div class="gauge-label">${esc(label)}</div>
    ${note ? `<div class="gauge-note">${esc(note)}</div>` : ""}
  </div>`;
}

function renderAnalyticsQuestions(questions) {
  const container = $("#analytics-questions");
  if (!questions?.length) {
    container.innerHTML = emptyState({ iconName: "chat", title: "No questions in this window", text: "Try a longer date range or start a conversation." });
    return;
  }
  container.innerHTML = `<div class="table-wrap"><table class="data-table">
    <thead><tr><th scope="col">Question</th><th scope="col">Volume</th><th scope="col">Action</th><th scope="col">Avg. confidence</th></tr></thead>
    <tbody>${questions.map((item) => `<tr>
      <td><div class="cell-copy"><strong>${esc(item.question)}</strong></div></td>
      <td class="cell-muted">${fmtInt(item.count)}</td>
      <td>${statusPill(item.action === "escalate" ? "handoff" : "answered")}</td>
      <td>${scoreBar(item.confidence)}</td>
    </tr>`).join("")}</tbody></table></div>`;
}

/* ------------------------------------------------------------
   Settings
   ------------------------------------------------------------ */
function settingRow(label, value, mono = false) {
  return `<div class="setting-row"><span class="sr-label">${esc(label)}</span><span class="sr-value${mono ? " mono" : ""}">${value}</span></div>`;
}

async function loadSettings() {
  const container = $("#settings-content");
  try {
    const [settings, health] = await Promise.all([api("/api/settings"), api("/api/health")]);
    updateHealth(health);
    const llm = settings.llm;
    const retrieval = settings.retrieval;
    container.innerHTML = `
      <section class="card setting-card">
        <div class="card-head"><div><h3>Workspace</h3><p>Customer-facing identity</p></div><span class="kpi-icon">${icon("settings")}</span></div>
        <div class="setting-list">
          ${settingRow("Product", esc(settings.app))}
          ${settingRow("Brand", esc(settings.brand))}
          ${settingRow("Support email", esc(settings.support_email), true)}
          ${settingRow("Version", esc(settings.version), true)}
          ${settingRow("Mode", settings.demo_mode ? '<span class="badge badge-warn">Demo workspace</span>' : '<span class="badge badge-ok">Live</span>')}
        </div>
        <div class="setting-note"><strong>Local demo.</strong> Brand, email and policies are sample values. Nothing in this workspace is a production SLA or a real customer commitment.</div>
      </section>

      <section class="card setting-card">
        <div class="card-head"><div><h3>AI engine</h3><p>Answer generation and grounding</p></div><span class="kpi-icon ${llm.enabled ? "green" : "amber"}">${icon("bolt")}</span></div>
        <div class="setting-list">
          ${settingRow("LLM", llm.enabled ? '<span class="badge badge-ok">Connected</span>' : '<span class="badge badge-info">Offline demo</span>')}
          ${settingRow("Model", esc(llm.model || "Extractive answer mode"))}
          ${settingRow("Endpoint", esc(llm.base_url || "Not configured"), true)}
          ${settingRow("Confidence threshold", String(retrieval.confidence_threshold), true)}
          ${settingRow("Top K passages", String(retrieval.top_k), true)}
          ${settingRow("Ranking", esc(retrieval.ranking))}
          ${settingRow("Index size", `${retrieval.documents} documents · ${retrieval.chunks} chunks`)}
        </div>
        <div class="setting-note">To enable generative answers, set <strong>LLM_API_KEY</strong> in <strong>.env</strong> and restart the server. Without a key the assistant stays fully grounded and extracts answers from the articles.</div>
      </section>

      <section class="card setting-card">
        <div class="card-head"><div><h3>Demo data</h3><p>Synthetic conversations for the dashboard</p></div><span class="kpi-icon teal">${icon("database")}</span></div>
        <p class="cell-muted">Seed a realistic workspace to preview analytics, tickets and CSAT. This replaces the current local conversation data.</p>
        <div class="setting-actions">
          <select id="seed-days" class="select" aria-label="Demo data range">
            <option value="14">14 days</option>
            <option value="30" selected>30 days</option>
            <option value="60">60 days</option>
          </select>
          <button class="btn btn-primary" id="seed-demo-btn">${icon("spark")} Load demo data</button>
          <button class="btn btn-danger" id="reset-demo-btn">${icon("trash")} Reset workspace</button>
        </div>
        <div class="setting-note">Every seeded conversation is fictional and labelled as demo data in the interface. It is never presented as real traffic.</div>
      </section>

      <section class="card setting-card">
        <div class="card-head"><div><h3>About this build</h3><p>Architecture and links</p></div><span class="kpi-icon">${icon("shield")}</span></div>
        <div class="setting-list">
          ${settingRow("Backend", "FastAPI · Python")}
          ${settingRow("Frontend", "Vanilla HTML, CSS and JavaScript")}
          ${settingRow("Retrieval", "Pure-Python BM25 + synonym expansion")}
          ${settingRow("Persistence", "Local JSON store")}
          ${settingRow("Tests", "pytest suite + offline evaluation set")}
        </div>
        <div class="setting-actions">
          <a class="btn btn-ghost" href="/docs" target="_blank" rel="noopener">${icon("external")} API reference</a>
          <a class="btn btn-ghost" href="/health" target="_blank" rel="noopener">${icon("shield")} Health check</a>
        </div>
        <div class="setting-note">This is a portfolio-grade local demo. Authentication, multi-tenancy, a database and production monitoring are intentionally out of scope.</div>
      </section>`;

    $("#seed-demo-btn")?.addEventListener("click", async () => {
      const days = Number($("#seed-days").value) || 30;
      const ok = await confirmDialog({
        title: "Load synthetic demo data?",
        message: `This replaces the current conversations, ratings and tickets with ${days} days of clearly labelled fictional data.`,
        confirmLabel: "Load demo data",
      });
      if (!ok) return;
      try {
        const result = await api(`/api/demo/seed?days=${days}`, { method: "POST" });
        state.knowledge = null;
        toast(`Loaded ${result.conversations} synthetic conversations`);
        await loadHealth();
        await loadSettings();
      } catch (error) {
        toast(error.message, "error");
      }
    });

    $("#reset-demo-btn")?.addEventListener("click", async () => {
      const ok = await confirmDialog({
        title: "Reset the workspace?",
        message: "This permanently clears every local conversation, rating and ticket. Knowledge articles are not changed.",
        confirmLabel: "Reset workspace",
        danger: true,
      });
      if (!ok) return;
      try {
        await api("/api/demo/reset", { method: "POST" });
        state.tickets = [];
        toast("Workspace reset");
        await loadHealth();
        await loadSettings();
      } catch (error) {
        toast(error.message, "error");
      }
    });
  } catch (error) {
    container.innerHTML = emptyState({
      iconName: "alert", title: "Could not load settings", text: error.message,
      action: `<button class="btn btn-ghost" id="retry-settings">${icon("refresh")} Retry</button>`,
    });
    $("#retry-settings")?.addEventListener("click", loadSettings);
  }
}

/* ------------------------------------------------------------
   Modal
   ------------------------------------------------------------ */
function openModal({ title, subtitle = "", body, footer = null, wide = false }) {
  const modal = $("#modal");
  $("#modal-title").textContent = title;
  $("#modal-subtitle").textContent = subtitle;
  const bodyNode = $("#modal-body");
  if (typeof body === "string") bodyNode.innerHTML = body;
  else bodyNode.replaceChildren(body);

  const footNode = $("#modal-foot");
  if (footer) {
    footNode.hidden = false;
    if (typeof footer === "string") footNode.innerHTML = footer;
    else footNode.replaceChildren(footer);
  } else {
    footNode.hidden = true;
    footNode.replaceChildren();
  }
  $(".modal-panel", modal).classList.toggle("wide", wide);
  modal.hidden = false;
  document.body.style.overflow = "hidden";
  $(".modal-panel .icon-btn", modal)?.focus();
}

function closeModal() {
  const modal = $("#modal");
  modal.hidden = true;
  document.body.style.overflow = "";
  $("#modal-body").replaceChildren();
  const onClose = state.modalOnClose;
  state.modalOnClose = null;
  if (onClose) onClose();
}

function confirmDialog({ title, message, confirmLabel = "Confirm", danger = false }) {
  return new Promise((resolve) => {
    const footer = document.createElement("div");
    const cancel = document.createElement("button");
    cancel.className = "btn btn-ghost";
    cancel.textContent = "Cancel";
    const confirm = document.createElement("button");
    confirm.className = `btn ${danger ? "btn-danger" : "btn-primary"}`;
    confirm.textContent = confirmLabel;
    footer.append(cancel, confirm);

    state.modalOnClose = () => resolve(false);
    const finish = (value) => {
      state.modalOnClose = null;
      closeModal();
      resolve(value);
    };
    cancel.addEventListener("click", () => finish(false));
    confirm.addEventListener("click", () => finish(true));
    openModal({ title, body: `<p class="cell-muted">${esc(message)}</p>`, footer });
    confirm.focus();
  });
}

/* ------------------------------------------------------------
   Event wiring
   ------------------------------------------------------------ */
function bindEvents() {
  $$(".nav-item[data-page]").forEach((item) => {
    item.addEventListener("click", () => go(item.dataset.page));
  });

  document.addEventListener("click", (event) => {
    const goto = event.target.closest("[data-goto]");
    if (goto) go(goto.dataset.goto);
  });

  document.addEventListener("pointerover", (event) => {
    const node = event.target.closest("[data-tip]");
    if (node) {
      showTip(node.dataset.tip, node.dataset.tipSub || "", event.clientX, event.clientY);
    }
  });
  document.addEventListener("pointermove", (event) => {
    const tip = document.getElementById("chart-tip");
    if (tip && !tip.hidden) {
      const node = event.target.closest("[data-tip]");
      if (node) placeTip(tip, event.clientX, event.clientY);
    }
  });
  document.addEventListener("pointerout", (event) => {
    const node = event.target.closest("[data-tip]");
    if (!node) return;
    if (event.relatedTarget && node.contains(event.relatedTarget)) return;
    hideTip();
  });
  document.addEventListener("scroll", hideTip, true);

  $("#theme-toggle").addEventListener("click", () => {
    applyTheme(state.theme === "dark" ? "light" : "dark");
  });
  $("#menu-btn").addEventListener("click", toggleSidebar);
  $("#sidebar-close").addEventListener("click", closeSidebar);
  $("#sidebar-scrim").addEventListener("click", () => {
    $("#sidebar").classList.remove("open");
    syncMenuButton();
  });
  $("#new-chat-btn").addEventListener("click", newChat);
  $("#reset-chat").addEventListener("click", newChat);

  $("#composer").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("#input");
    const text = input.value;
    input.value = "";
    input.style.height = "auto";
    sendMessage(text);
  });
  $("#input").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      $("#composer").requestSubmit();
    }
  });
  $("#input").addEventListener("input", (event) => {
    event.target.style.height = "auto";
    event.target.style.height = `${Math.min(120, event.target.scrollHeight)}px`;
  });

  $("#overview-range").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-days]");
    if (!button) return;
    state.overviewDays = Number(button.dataset.days);
    $$("#overview-range button").forEach((item) => item.classList.toggle("active", item === button));
    loadOverview();
  });

  $("#conversation-search").addEventListener("input", debounce(loadConversations));
  $("#conversation-filter").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-status]");
    if (!button) return;
    state.conversationStatus = button.dataset.status;
    $$("#conversation-filter button").forEach((item) => item.classList.toggle("active", item === button));
    loadConversations();
  });

  $("#ticket-filter").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-status]");
    if (!button) return;
    state.ticketStatus = button.dataset.status;
    renderTickets();
  });
  $("#ticket-search").addEventListener("input", debounce(renderTickets));
  $("#ticket-department").addEventListener("change", renderTickets);

  $("#knowledge-search").addEventListener("input", debounce(renderDocs));
  $("#reload-knowledge").addEventListener("click", async () => {
    try {
      const result = await api("/api/knowledge/reload", { method: "POST" });
      toast(`Re-indexed ${result.documents} articles · ${result.chunks} chunks`);
      state.knowledge = null;
      await loadKnowledge(true);
    } catch (error) {
      toast(error.message, "error");
    }
  });

  $("#analytics-range").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-days]");
    if (!button) return;
    state.analyticsDays = Number(button.dataset.days);
    $$("#analytics-range button").forEach((item) => item.classList.toggle("active", item === button));
    loadAnalytics();
  });

  const exportTickets = () => { window.location.href = "/api/export?kind=tickets"; };
  const exportConversations = () => { window.location.href = "/api/export?kind=conversations"; };
  $("#export-tickets").addEventListener("click", exportTickets);
  $("#export-conversations").addEventListener("click", exportConversations);
  $("#export-conversations-2").addEventListener("click", exportConversations);

  $$("[data-close-modal]").forEach((node) => node.addEventListener("click", closeModal));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (!$("#modal").hidden) closeModal();
      else {
        $("#sidebar").classList.remove("open");
        syncMenuButton();
      }
    }
  });

  mobileNav.addEventListener("change", () => {
    $("#sidebar")?.classList.remove("open");
    syncMenuButton();
  });

  if ("ResizeObserver" in window) {
    const chartObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const el = entry.target;
        if (!el._volumeData) continue;
        const width = Math.round(el.clientWidth);
        if (width && width !== el._lastChartW) {
          renderVolumeChart(el, el._volumeData.daily, el._volumeData.height);
        }
      }
    });
    ["#overview-chart", "#analytics-chart"].forEach((selector) => {
      const el = $(selector);
      if (el) chartObserver.observe(el);
    });
  }

  document.addEventListener("keydown", (event) => {
    const tag = document.activeElement?.tagName;
    if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(tag)) {
      const search = $(".page.active .search-field input");
      if (search) {
        event.preventDefault();
        search.focus();
      }
    }
  });

  window.addEventListener("hashchange", () => {
    const page = location.hash.replace("#", "") || "overview";
    if (page !== state.page) go(page, { push: false });
  });
}

async function init() {
  applyTheme(state.theme);
  setSidebarCollapsed(localStorage.getItem("nova-sidebar") === "collapsed", { persist: false });
  bindEvents();
  const page = location.hash.replace("#", "") || "overview";
  go(page, { push: false });
  await loadHealth();
  const hasStoredSession = Boolean(sessionStorage.getItem("nova-session"));
  if (!hasStoredSession) {
    sessionStorage.setItem("nova-session", state.sessionId);
  }
  await restoreSession(hasStoredSession);
  ensureChat();
}

init();
