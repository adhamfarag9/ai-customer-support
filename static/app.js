const $ = (id) => document.getElementById(id);

const state = {
  sessionId: typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : String(Date.now()),
  busy: false,
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function toast(message) {
  const node = $("toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove("show"), 2400);
}

function scrollBottom() {
  const box = $("messages");
  box.scrollTop = box.scrollHeight;
}

function clearWelcome() {
  const welcome = $("messages").querySelector(".welcome");
  if (welcome) welcome.remove();
}

async function loadHealth() {
  try {
    const response = await fetch("/api/health");
    const data = await response.json();
    $("status-dot").classList.add("on");
    $("mode-label").textContent = data.llm_mode === "enabled"
      ? "LLM connected"
      : "Demo mode: answers extracted from documents";
    $("health-pill").textContent = `${data.documents} documents · ${data.chunks} chunks`;
    $("health-pill").classList.add("live");
  } catch {
    $("mode-label").textContent = "Server offline";
    $("health-pill").textContent = "Offline";
  }
}

function appendUser(text) {
  clearWelcome();
  const row = el("div", "row user");
  row.append(el("div", "avatar", "👤"), el("div", "bubble", text));
  $("messages").append(row);
  scrollBottom();
}

function feedbackRow(messageId) {
  const wrap = el("div", "feedback");
  wrap.append(el("span", null, "Was this answer helpful?"));

  const buttons = [
    { rating: 5, label: "👍 Yes" },
    { rating: 2, label: "👎 No" },
  ];

  buttons.forEach(({ rating, label }) => {
    const button = el("button", null, label);
    button.type = "button";
    button.addEventListener("click", async () => {
      wrap.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      try {
        await fetch("/api/feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message_id: messageId, rating }),
        });
        wrap.replaceChildren(el("span", null, "Thanks for your feedback ✓"));
      } catch {
        wrap.querySelectorAll("button").forEach((b) => { b.disabled = false; });
        toast("Could not save your rating");
      }
    });
    wrap.append(button);
  });
  return wrap;
}

function appendAssistant(data) {
  clearWelcome();
  const row = el("div", "row assistant");
  row.append(el("div", "avatar", "🤖"));
  const stack = el("div", "stack");

  const meta = el("div", "meta");
  const answered = data.action === "answer";
  meta.append(
    el("span", `badge ${answered ? "ok" : "warn"}`,
      answered ? "Direct answer" : "Human handoff"),
  );
  const percent = Math.round(data.confidence * 100);
  meta.append(
    el("span", `badge ${percent >= 60 ? "ok" : "warn"}`, `Confidence ${percent}%`),
  );
  meta.append(el("span", null, data.mode), el("span", null, `${data.latency_ms} ms`));
  stack.append(meta, el("div", "bubble", data.answer));

  if (data.sources && data.sources.length) {
    const details = el("details", "sources");
    details.append(el("summary", null, `Sources (${data.sources.length})`));
    data.sources.forEach((source) => {
      const item = el("div", "source-item");
      item.append(
        el("div", "source-title", `📄 ${source.title}`),
        el("div", "source-section", source.section),
        el("div", "source-excerpt", source.excerpt),
      );
      details.append(item);
    });
    stack.append(details);
  }

  if (data.ticket_id) {
    const ticket = el("div", "ticket");
    ticket.append(
      el("strong", null, `🎫 Ticket ${data.ticket_id}`),
      el("div", null, `Suggested team: ${data.department || "General Support"} — we'll get back to you shortly.`),
    );
    stack.append(ticket);
  }

  stack.append(feedbackRow(data.message_id));
  row.append(stack);
  $("messages").append(row);
  scrollBottom();
}

function showTyping() {
  clearWelcome();
  const row = el("div", "row assistant typing");
  row.append(el("div", "avatar", "🤖"), el("div", "bubble", "Searching the knowledge base"));
  $("messages").append(row);
  scrollBottom();
  return row;
}

async function sendMessage(text) {
  if (state.busy || !text.trim()) return;
  state.busy = true;
  $("send").disabled = true;

  appendUser(text.trim());
  const typing = showTyping();

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text.trim(), session_id: state.sessionId }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    typing.remove();
    appendAssistant(data);
  } catch {
    typing.remove();
    appendAssistant({
      answer: "Couldn't reach the server. Make sure the app is running and try again.",
      sources: [], action: "escalate", confidence: 0,
      mode: "error", latency_ms: 0, message_id: "offline-" + Date.now(),
    });
  } finally {
    state.busy = false;
    $("send").disabled = false;
    $("input").focus();
  }
}

function statCard(label, value, sub, accent) {
  const card = el("div", `stat${accent ? " accent" : ""}`);
  card.append(el("div", "label", label), el("div", "value", value), el("div", "sub", sub));
  return card;
}

async function loadMetrics() {
  try {
    const data = await (await fetch("/api/metrics")).json();
    const grid = $("stat-grid");
    grid.replaceChildren(
      statCard("Total conversations", data.total_conversations, "Since tracking started", true),
      statCard("Resolution rate", `${data.resolution_rate}%`, `${data.answered} direct answers`),
      statCard("Human handoffs", `${data.escalation_rate}%`, `${data.escalated} tickets`),
      statCard("Customer satisfaction", `${data.csat}%`, `Avg ${data.avg_rating}/5 · ${data.feedback_count} ratings`),
      statCard("Avg. confidence", data.avg_confidence, "Out of 1.00"),
      statCard("Avg. response", `${data.avg_latency_ms} ms`, "Retrieval + generation"),
    );

    const chart = $("bar-chart");
    chart.replaceChildren();
    [
      ["Direct answers", data.resolution_rate, "green"],
      ["Human handoffs", data.escalation_rate, "amber"],
      ["Customer satisfaction", data.csat, ""],
      ["Avg. confidence", Math.round(data.avg_confidence * 100), ""],
    ].forEach(([label, value, color]) => {
      const row = el("div", "bar-row");
      const track = el("div", "bar-track");
      const fill = el("div", `bar-fill ${color}`);
      fill.style.width = `${Math.min(100, Math.max(0, value))}%`;
      track.append(fill);
      row.append(el("span", null, label), track, el("span", null, `${Math.round(value)}%`));
      chart.append(row);
    });

    const table = el("table");
    const head = el("tr");
    ["Question", "Action", "Confidence", "Time"].forEach((h) => head.append(el("th", null, h)));
    const thead = el("thead");
    thead.append(head);
    table.append(thead);
    const body = el("tbody");
    if (!data.recent.length) {
      $("recent-table").replaceChildren(
        el("div", "empty", "No conversations yet — start in the Chat tab."),
      );
      return;
    }
    data.recent.forEach((m) => {
      const tr = el("tr");
      tr.append(
        el("td", "msg", m.message),
        el("td", null, m.action === "answer" ? "Answered" : "Handoff"),
        el("td", null, m.confidence),
        el("td", null, `${m.latency_ms} ms`),
      );
      body.append(tr);
    });
    table.append(body);
    $("recent-table").replaceChildren(table);
  } catch {
    toast("Could not load analytics");
  }
}

async function loadKnowledge() {
  try {
    const data = await (await fetch("/api/knowledge")).json();
    const grid = $("doc-grid");
    grid.replaceChildren();
    data.documents.forEach((doc) => {
      const card = el("div", "doc");
      card.append(
        el("h3", null, `📘 ${doc.title}`),
        el("div", "kw", doc.keywords.split(",").slice(0, 6).join(" · ")),
        el("div", "count", `${doc.chunks} retrievable chunks`),
      );
      grid.append(card);
    });
  } catch {
    toast("Could not load the knowledge base");
  }
}

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    tab.classList.add("active");
    $("view-" + tab.dataset.tab).classList.add("active");
    if (tab.dataset.tab === "metrics") loadMetrics();
    if (tab.dataset.tab === "knowledge") loadKnowledge();
  });
});

const examples = [
  "How long do returns take?",
  "When will my order arrive?",
  "How do I reset my password?",
  "How much is the Pro plan?",
  "My coupon isn't working",
  "What is your privacy policy?",
];
examples.forEach((question) => {
  const chip = el("button", "chip", question);
  chip.type = "button";
  chip.addEventListener("click", () => sendMessage(question));
  $("chips").append(chip);
});

$("composer").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = $("input").value;
  $("input").value = "";
  $("input").style.height = "auto";
  sendMessage(text);
});

$("input").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    $("composer").requestSubmit();
  }
});

$("input").addEventListener("input", (event) => {
  event.target.style.height = "auto";
  event.target.style.height = Math.min(120, event.target.scrollHeight) + "px";
});

$("refresh-metrics").addEventListener("click", loadMetrics);
$("reload-knowledge").addEventListener("click", async () => {
  try {
    const data = await (await fetch("/api/knowledge/reload", { method: "POST" })).json();
    toast(`Indexed: ${data.chunks} chunks`);
    loadKnowledge();
    loadHealth();
  } catch {
    toast("Re-indexing failed");
  }
});

loadHealth();
