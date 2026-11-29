# AI Customer Support — مساعد خدمة عملاء بمصادر وتحويل ذكي

مشروع جاهز للعرض في معرض الأعمال: عميل يسأل، المساعد يرجّع **إجابة مربوطة بمصدر من مستندات المتجر**، ويقول **درجة الثقة**، ولو ما لقى إجابة موثوقة **يحوّل لموظف ويفتح تذكرة تلقائياً** مع لوحة قياس حية.

> يعمل فوراً **بدون مفتاح API** في «وضع العرض». ولو حطّيت مفتاح أي مزوّد متوافق مع OpenAI بيتحول لإجابات توليدية صيغة `gpt-4o-mini` مع نفس المصادر ونفس منطق التحويل.

---

## ليه العميل يهتم؟

| المشكلة اللي بيواجهها | الحل في المشروع |
|---|---|
| ردود عامة مش مبنية على سياسته | RAG على ملفات markdown بتاعته، مع اسم القسم والمصدر داخل الرد |
| خوف من «هلاوس» الذكاء الاصطناعي | درجة ثقة + رفض الإجابة لما الاسترجاع يكون ضعيف |
| ضياع طلبات العملاء | تحويل تلقائي لقسم مناسب + رقم تذكرة + سجل تذاكر |
| مفيش رقم يقيس بيه الفايدة | لوحة CSAT / نسبة الحل المباشر / زمن الاستجابة |
| صعوبة التجربة | واجهة عربية RTL + أوضحة أمثلة جاهزة + `/docs` للـ API |

---

## تشغيل سريع

```powershell
# من داخل المجلد
pip install -r requirements.txt
.\run.ps1
```

أو من `cmd`: `run.bat`. افتح <http://127.0.0.1:8000> لتظهر صفحة المحادثة، و <http://127.0.0.1:8000/docs> للـ API.

**تجربة بدون تثبيت أي حزم** (الحزم موجودة في بيئة العمل دي بالفعل):

```bash
python -m uvicorn support_app.main:app --host 127.0.0.1 --port 8000
```

### تفعيل الوضع التوليدي (اختياري)

```powershell
copy .env.example .env
```
ثم عدّل `.env`:
```env
LLM_API_KEY= your-key
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
```
ينفع كمان `OpenRouter` / `Groq` / `Together` — غيّر بس `LLM_BASE_URL` و`LLM_MODEL`. لو المفتاح غلط أو الشبكة مقطوعة، المشروع يرجع تلقائياً للإجابة المستخرجة من المستندات من غير ما ينهار.

---

## المعمارية

```mermaid
flowchart LR
    A[سؤال العميل] --> B[توحيد الحروف + إزالة stopwords + مرادفات]
    B --> C[BM25 على مقاطع ملفات markdown]
    C --> D{ثقة >= 0.42؟}
    D -->|نعم| E[LLM اختياري أو إجابة مستخرجة]
    D -->|لا| F[تذكرة + اختيار القسم]
    E --> G[إجابة + مصادر + ثقة]
    F --> G
    G --> H[تقييم CSAT + قياسات حية]
```

### الملفات اللي تستحق الانتباه

| الملف | الشغل |
|---|---|
| `support_app/retrieval.py` | تطبيع عربي/إنجليزي، مرادفات، BM25 من الصفر (بدون sklearn) |
| `support_app/knowledge.py` | تقسيم المستندات لمقاطع قابلة للاقتباس مع عنوان القسم |
| `support_app/engine.py` | حساب الثقة، قرار الإجابة/التحويل، الإجابة المستخرجة |
| `support_app/llm.py` | عميل OpenAI-compatible مع fallback صامت |
| `support_app/metrics.py` | حفظ المحادثات والتقييمات والتذاكر في `data/metrics.json` |
| `support_app/main.py` | endpoints الـ API + الواجهة الثابتة |
| `static/` | واجهة محادثة + لوحة قياس + إدارة المعرفة (بدون CDN) |

---

## الـ API

| الطريقة | المسار | الوظيفة |
|---|---|---|
| `GET` | `/api/health` | حالة النظام وعدد المستندات ووضع الـ LLM |
| `POST` | `/api/chat` | `{message, session_id}` → إجابة + مصادر + ثقة + إجراء |
| `POST` | `/api/feedback` | `{message_id, rating, comment}` لتحديث CSAT |
| `GET` | `/api/metrics` | نسبة الحل، التحويل، CSAT، متوسط الثقة والزمن |
| `GET` | `/api/tickets` | التذاكر المفتوحة الناتجة عن التحويل |
| `GET` | `/api/knowledge` | المستندات وعدد المقاطع |
| `POST` | `/api/knowledge/reload` | إعادة فهرسة بعد تعديل الملفات |

مثال:

```bash
curl -X POST http://127.0.0.1:8000/api/chat \
  -H "Content-Type: application/json" \
  -d "{\"message\":\"كم مدة الإرجاع؟\"}"
```

---

## التقييم

```bash
python scripts/evaluate.py
python -m pytest -q
```

النتائج المحفوظة في [`demo/eval_results.json`](demo/eval_results.json):

- **دقة اختيار المصدر الأول: 100%** على 14 سؤال (عربي + إنجليزي).
- **دقة قرار الإجابة/التحويل: 100%**.
- الأسئلة اللي برة نطاق المعرفة اتحوّلت لتذاكر بدل ما ترجعش إجابة مختلقة.

> الأرقام دي من وضع العرض (بدون API key). لو استخدمت LLM، أعد التشغيل وحدّث الملف.

---

## تخصيص المشروع لعميل معيّن

1. استبدل محتوى `knowledge/*.md` بسياسات العميل (نفس الشكل: frontmatter فيه `title` و`keywords`، ثم عناوين `##`).
2. غيّر `BRAND_NAME` و`SUPPORT_EMAIL` في `.env`.
3. لو عنده مصطلحات خاصة، أضفها في `SYNONYMS` داخل `support_app/retrieval.py`.
4. اضغط «إعادة فهرسة» من الواجهة أو استدعي `POST /api/knowledge/reload`.
5. حدّث `tests/eval_set.json` بأسئلة حقيقية من مجال العميل واعمل `python scripts/evaluate.py`.

ده بيخلّي المشروع **قالب خدمة** تقدر تعرضه على LinkedIn كـ «أقدر أبني لك مساعد خدمة عملاء بيقرأ معرفتك أنت».

---

## النشر (Render مثال)

- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn support_app.main:app --host 0.0.0.0 --port $PORT`
- **Environment Variables:** `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `BRAND_NAME`, `SUPPORT_EMAIL`

بعد النشر حط رابط الرندر في أول تعليق على منشور LinkedIn (بيزود الوصول). المنشور الجاهز في [`linkedin-post.md`](linkedin-post.md).

---

## ملاحظات إنتاجية

- التخزين الحالي في الذاكرة + ملف JSON، مناسب للعرض. في الإنتاج استبدل `MetricsStore` بقاعدة بيانات وخلي الجلسات في Redis.
- احمِ `/api/chat` بمعدل حدّ (rate limit) ومصادقة لو هتفتحه للعامة.
- لو عندك corpus كبير، استبدل BM25 بـ embeddings + vector DB مع الاحتفاظ بنفس واجهة `search()`.
