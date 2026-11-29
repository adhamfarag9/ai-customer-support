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
      ? "متصل بنموذج الذكاء الاصطناعي"
      : "وضع العرض: إجابات مستخرجة من المستندات";
    $("health-pill").textContent = `${data.documents} مستندات · ${data.chunks} مقاطع`;
    $("health-pill").classList.add("live");
  } catch {
    $("mode-label").textContent = "الخادم غير متصل";
    $("health-pill").textContent = "غير متصل";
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
  wrap.append(el("span", null, "هل كانت الإجابة مفيدة؟"));

  const buttons = [
    { rating: 5, label: "👍 نعم" },
    { rating: 2, label: "👎 لا" },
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
        wrap.replaceChildren(el("span", null, "شكراً لتقييمك ✓"));
      } catch {
        wrap.querySelectorAll("button").forEach((b) => { b.disabled = false; });
        toast("تعذّر حفظ التقييم");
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
      answered ? "إجابة مباشرة" : "تحويل لموظف"),
  );
  const percent = Math.round(data.confidence * 100);
  meta.append(
    el("span", `badge ${percent >= 60 ? "ok" : "warn"}`, `الثقة ${percent}%`),
  );
  meta.append(el("span", null, data.mode), el("span", null, `${data.latency_ms} ms`));
  stack.append(meta, el("div", "bubble", data.answer));

  if (data.sources && data.sources.length) {
    const details = el("details", "sources");
    details.append(el("summary", null, `المصادر (${data.sources.length})`));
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
      el("strong", null, `🎫 تذكرة ${data.ticket_id}`),
      el("div", null, `القسم المقترح: ${data.department || "الدعم العام"} — سيصلك الرد قريباً.`),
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
  row.append(el("div", "avatar", "🤖"), el("div", "bubble", "جاري البحث في المستندات"));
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
      answer: "تعذّر الاتصال بالخادم. تأكد من تشغيل التطبيق ثم حاول مجدداً.",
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
      statCard("إجمالي المحادثات", data.total_conversations, "منذ بدء البيانات", true),
      statCard("نسبة الحل المباشر", `${data.resolution_rate}%`, `${data.answered} إجابة`),
      statCard("التحويل لموظف", `${data.escalation_rate}%`, `${data.escalated} تذكرة`),
      statCard("رضا العملاء", `${data.csat}%`, `متوسط ${data.avg_rating}/5 · ${data.feedback_count} تقييم`),
      statCard("متوسط الثقة", data.avg_confidence, "من 1.00"),
      statCard("متوسط الاستجابة", `${data.avg_latency_ms} ms`, "شامل الاسترجاع والتوليد"),
    );

    const chart = $("bar-chart");
    chart.replaceChildren();
    [
      ["إجابة مباشرة", data.resolution_rate, "green"],
      ["تحويل لموظف", data.escalation_rate, "amber"],
      ["رضا العملاء", data.csat, ""],
      ["متوسط الثقة", Math.round(data.avg_confidence * 100), ""],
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
    ["السؤال", "الإجراء", "الثقة", "الوقت"].forEach((h) => head.append(el("th", null, h)));
    const thead = el("thead");
    thead.append(head);
    table.append(thead);
    const body = el("tbody");
    if (!data.recent.length) {
      const empty = el("div", "empty", "لا توجد محادثات بعد — ابدأ من تبويب المحادثة.");
      $("recent-table").replaceChildren(empty);
      return;
    }
    data.recent.forEach((m) => {
      const tr = el("tr");
      tr.append(
        el("td", "msg", m.message),
        el("td", null, m.action === "answer" ? "إجابة" : "تحويل"),
        el("td", null, m.confidence),
        el("td", null, `${m.latency_ms} ms`),
      );
      body.append(tr);
    });
    table.append(body);
    $("recent-table").replaceChildren(table);
  } catch {
    toast("تعذّر تحميل القياسات");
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
        el("div", "count", `${doc.chunks} مقاطع قابلة للاسترجاع`),
      );
      grid.append(card);
    });
  } catch {
    toast("تعذّر تحميل قاعدة المعرفة");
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
  "كم مدة الإرجاع واسترداد المبلغ؟",
  "متى يوصل الطلب وكيف أتتبعه؟",
  "كيف أغيّر كلمة المرور؟",
  "باقة المحترف بكم شهرياً؟",
  "الكوبون ما بيشتغل، اعمل إيه؟",
  "ما هي سياسة الخصوصية؟",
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
    toast(`تمت الفهرسة: ${data.chunks} مقطع`);
    loadKnowledge();
    loadHealth();
  } catch {
    toast("تعذّت إعادة الفهرسة");
  }
});

loadHealth();
