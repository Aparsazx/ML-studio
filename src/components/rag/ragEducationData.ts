import type { Language } from "../../types.ts";

export interface RAGEducationTopic {
  id: string;
  titleEn: string;
  titleFa: string;
  summaryEn: string;
  summaryFa: string;
  detailsEn: string;
  detailsFa: string;
  exampleEn: string;
  exampleFa: string;
}

export const RAG_EDUCATION_TOPICS: RAGEducationTopic[] = [
  {
    id: "what_is_rag",
    titleEn: "1. What is RAG?",
    titleFa: "۱. RAG چیست؟ (تولید تقویت‌شده با بازیابی)",
    summaryEn: "RAG connects an LLM to your private documents at query time so answers come from real evidence.",
    summaryFa: "معماری RAG مدل زبانی را به اسناد اختصاصی شما متصل می‌کند تا پاسخ‌ها بر اساس شواهد واقعی و به‌روز تولید شوند.",
    detailsEn:
      "Retrieval-Augmented Generation splits the problem into two stages: (1) retrieving relevant passages from a Knowledge Base using search, and (2) feeding those exact passages into the LLM prompt so the model cites facts instead of guessing from memory.",
    detailsFa:
      "در RAG دو مرحله اصلی داریم: ابتدا مرتبط‌ترین بخش‌های اسناد شما از پایگاه دانش بازیابی می‌شوند و سپس همان متن‌ها به‌عنوان زمینه (Context) به مدل زبانی داده می‌شوند تا پاسخ مستند و همراه با منبع بدهد.",
    exampleEn: "Question: 'What is our refund window?' -> Retrieve Policy.pdf Chunk #4 -> LLM answers '30 days [Source 1]'.",
    exampleFa: "پرسش: «مهلت بازگشت کالا چند روز است؟» ← بازیابی قطعه ۴ از فایل Policy.pdf ← پاسخ مستند مدل با ذکر منبع.",
  },
  {
    id: "why_rag",
    titleEn: "2. Why RAG Matters",
    titleFa: "۲. چرا به RAG نیاز داریم؟",
    summaryEn: "Prevents stale knowledge, avoids costly fine-tuning for factual updates, and enables verifiable citations.",
    summaryFa: "از دانش قدیمی مدل‌ها جلوگیری می‌کند، نیاز به آموزش مجدد پرهزینه را حذف می‌کند و امکان ارجاع دقیق به منبع را می‌دهد.",
    detailsEn:
      "Standalone LLMs cannot read your local PDFs or recent internal files and may hallucinate plausible-sounding untruths. Updating a RAG knowledge base only requires re-indexing a document.",
    detailsFa:
      "مدل‌های زبانی بدون RAG به فایل‌های محلی یا اطلاعات جدید دسترسی ندارند و ممکن است پاسخ اشتباه بسازند. با RAG کافی است سند جدید را اضافه و نمایه‌سازی کنید.",
    exampleEn: "Upload a new product manual -> Immediate answers grounded in the updated manual.",
    exampleFa: "آپلود دفترچه راهنمای جدید ← دریافت پاسخ دقیق بر اساس نسخه جدید در چند ثانیه.",
  },
  {
    id: "chunking",
    titleEn: "3. Chunking Strategies",
    titleFa: "۳. قطعه‌بندی متن (Chunking)",
    summaryEn: "Splitting large documents into focused passages with overlap so retrieval stays precise.",
    summaryFa: "تقسیم اسناد بزرگ به قطعات متنی کوچک و هم‌پوشان برای بازیابی دقیق‌تر.",
    detailsEn:
      "If chunks are too large, irrelevant noise dilutes similarity scores. If too small, sentences lose context. Recursive, Markdown-heading, and Structure-aware splitters preserve logical boundaries, while overlap prevents ideas from being cut in half.",
    detailsFa:
      "اگر قطعه‌ها خیلی بزرگ باشند نویز زیاد می‌شود و اگر خیلی کوچک باشند معنا ناقص می‌ماند. روش‌های بازگشتی و مبتنی بر تیتر، ساختار منطقی متن را حفظ می‌کنند و هم‌پوشانی (Overlap) از بریده‌شدن جملات مهم بین دو قطعه جلوگیری می‌کند.",
    exampleEn: "chunkSize = 512 chars, chunkOverlap = 64 chars preserves continuity across boundaries.",
    exampleFa: "اندازه قطعه ۵۱۲ کاراکتر و هم‌پوشانی ۶۴ کاراکتر برای حفظ پیوستگی جملات.",
  },
  {
    id: "embeddings",
    titleEn: "4. Embeddings",
    titleFa: "۴. بردارهای معنایی (Embeddings)",
    summaryEn: "Numerical vectors that place texts with similar meaning close together in vector space.",
    summaryFa: "تبدیل متن به بردارهای عددی به‌طوری‌که جملات هم‌معنی در فضای برداری به هم نزدیک باشند.",
    detailsEn:
      "Both documents and user queries must be encoded with the EXACT same embedding model and vector dimensions. Changing the embedding model invalidates old vectors until the index is rebuilt.",
    detailsFa:
      "اسناد و پرسش کاربر باید دقیقاً با یک مدل Embedding و ابعاد یکسان تبدیل شوند. اگر مدل Embedding پایگاه دانش را تغییر دهید، حتماً باید ایندکس برداری را بازسازی کنید.",
    exampleEn: "'reset password' and 'forgot login credentials' produce high cosine similarity.",
    exampleFa: "عبارات «فراموشی رمز عبور» و «بازیابی گذرواژه» بردارهای نزدیکی تولید می‌کنند.",
  },
  {
    id: "vector_databases",
    titleEn: "5. Vector Databases",
    titleFa: "۵. پایگاه داده برداری (Vector Database)",
    summaryEn: "Specialized storage engines (FAISS, ChromaDB) that index vectors and metadata for fast nearest-neighbor search.",
    summaryFa: "موتورهای ذخیره‌سازی مثل FAISS و ChromaDB برای جستجوی سریع نزدیک‌ترین بردارها همراه با فیلتر متادیتا.",
    detailsEn:
      "Vector stores keep embeddings outside relational tables for fast similarity computation while linking each vector ID back to its document name, page number, and section metadata.",
    detailsFa:
      "پایگاه داده برداری بردارهای عددی را با سرعت بالا جستجو می‌کند و هر بردار را به نام فایل، شماره صفحه و بخش مربوطه متصل نگه می‌دارد.",
    exampleEn: "Filter by file_type='pdf' AND page_number=3 before ranking top-5 vectors.",
    exampleFa: "فیلتر بر اساس نوع فایل یا شماره صفحه هم‌زمان با جستجوی شباهت برداری.",
  },
  {
    id: "similarity_search",
    titleEn: "6. Similarity Search",
    titleFa: "۶. جستجوی شباهت (Similarity Search)",
    summaryEn: "Measuring cosine similarity between normalized query and chunk vectors.",
    summaryFa: "محاسبه شباهت کسینوسی (Cosine Similarity) بین بردار پرسش و بردار هر قطعه متن.",
    detailsEn:
      "Cosine similarity ranges from -1 to 1 (or 0 to 1 for non-negative spaces). Setting a similarity threshold prevents weak, unrelated chunks from polluting the prompt.",
    detailsFa:
      "شباهت کسینوسی زاویه بین دو بردار را می‌سنجد. تعیین آستانه شباهت (Threshold) مانع ورود قطعات بی‌ربط به پرامپت می‌شود.",
    exampleEn: "Threshold = 0.20 drops low-relevance background noise.",
    exampleFa: "تنظیم آستانه روی ۰.۲۰ باعث حذف نتایج کم‌ارتباط می‌شود.",
  },
  {
    id: "hybrid_search",
    titleEn: "7. Hybrid Search (Dense + BM25)",
    titleFa: "۷. جستجوی ترکیبی (Hybrid Search)",
    summaryEn: "Combines semantic vector search with exact keyword BM25 matching via Reciprocal Rank Fusion (RRF).",
    summaryFa: "ترکیب جستجوی معنایی (برداری) با جستجوی کلیدواژه‌ای BM25 به کمک الگوریتم RRF.",
    detailsEn:
      "Dense search excels at synonyms and paraphrasing, whereas BM25 catches exact codes, acronyms, product IDs, and rare terms. RRF merges both rankings cleanly without fragile score scaling.",
    detailsFa:
      "جستجوی برداری مترادف‌ها را می‌فهمد و BM25 کدها، نام‌های خاص و کلمات دقیق را پیدا می‌کند. ادغام رتبه‌ها (RRF) بهترین نتایج هر دو روش را ترکیب می‌کند.",
    exampleEn: "Query 'Error E-402 timeout' -> BM25 nails 'E-402' while Dense captures 'connection timeout'.",
    exampleFa: "در جستجوی «خطای E-402»، BM25 کد دقیق را می‌یابد و جستجوی معنایی مفهوم خطا را پیدا می‌کند.",
  },
  {
    id: "reranking",
    titleEn: "8. Reranking",
    titleFa: "۸. رتبه‌بندی مجدد (Reranking)",
    summaryEn: "A second-stage scorer that carefully reorders top candidates for higher precision.",
    summaryFa: "مرحله دوم امتیازدهی دقیق‌تر روی کاندیداهای برتر برای افزایش دقت رتبه‌بندی نهایی.",
    detailsEn:
      "First-stage retrieval casts a wider net (e.g., top 15 candidates). The reranker inspects query-chunk term coverage, exact phrases, and section alignment to select the best Top-K.",
    detailsFa:
      "ابتدا تعداد بیشتری قطعه کاندید بازیابی می‌شود و سپس Reranker با بررسی دقیق‌تر تطابق عبارت‌ها و تیترها، بهترین موارد را به صدر فهرست می‌آورد.",
    exampleEn: "Retrieve 15 candidates -> Rerank down to top 4 crisp passages.",
    exampleFa: "بازیابی ۱۵ کاندید ← انتخاب ۴ قطعه برتر پس از Reranking.",
  },
  {
    id: "context_windows",
    titleEn: "9. Context Windows & Prompt Construction",
    titleFa: "۹. پنجره زمینه (Context Window) و ساخت پرامپت",
    summaryEn: "Packing retrieved chunks safely into structured prompt slots without overflowing token limits.",
    summaryFa: "قرار دادن قطعات بازیابی‌شده در قالب پرامپت با رعایت محدودیت توکن و مرزبندی امن.",
    detailsEn:
      "Every LLM has a finite context window. Context builders format chunks with source tags ([Source 1]) inside explicit delimiters (<retrieved_context>) so the LLM treats document text strictly as data, preventing prompt injection.",
    detailsFa:
      "هر مدل محدودیت طول ورودی دارد. سازنده زمینه قطعات را همراه با برچسب منبع و داخل تگ‌های مشخص قرار می‌دهد تا مدل متن اسناد را صرفاً به‌عنوان داده بخواند و دچار تزریق پرامپت نشود.",
    exampleEn: "Wrap context in <retrieved_context>...</retrieved_context> with citation instructions.",
    exampleFa: "بسته‌بندی زمینه داخل <retrieved_context> همراه با دستور ارجاع به منبع.",
  },
  {
    id: "hallucinations",
    titleEn: "10. Grounding & Hallucinations",
    titleFa: "۱۰. توهم مدل (Hallucination) و پاسخ مستند",
    summaryEn: "Teaching the system to refuse or report missing evidence when no relevant chunks are retrieved.",
    summaryFa: "تضمین اینکه مدل در صورت نبود سند مرتبط، پاسخ حدسی و ساختگی تولید نکند.",
    detailsEn:
      "If retrieval returns zero chunks above threshold, a grounded RAG pipeline immediately informs the user instead of letting the LLM improvise.",
    detailsFa:
      "وقتی هیچ قطعه‌ای بالاتر از آستانه بازیابی نشود، سیستم صادقانه اعلام می‌کند اطلاعات کافی در پایگاه دانش وجود ندارد.",
    exampleEn: "Zero matches -> 'The provided documents do not contain enough information.'",
    exampleFa: "نبود نتیجه مرتبط ← اعلام صریح نبود اطلاعات در اسناد نمایه‌شده.",
  },
  {
    id: "evaluation",
    titleEn: "11. RAG Evaluation (Retrieval + Generation)",
    titleFa: "۱۱. ارزیابی سیستم RAG",
    summaryEn: "Measuring Retrieval (Precision@K, Recall@K, MRR, nDCG@K) separately from Generation faithfulness.",
    summaryFa: "سنجش جداگانه کیفیت بازیابی (Precision@K، Recall@K، MRR، nDCG@K) و وفاداری پاسخ تولیدشده.",
    detailsEn:
      "Evaluating retrieval and generation independently pinpoints whether errors come from chunking/embeddings (low Recall@K) or prompting/LLM behavior (low Faithfulness).",
    detailsFa:
      "تفکیک ارزیابی بازیابی و تولید نشان می‌دهد مشکل از قطعه‌بندی و Embedding است یا از پرامپت و مدل زبانی.",
    exampleEn: "Compare chunkSize=256 vs 512 on the same Q&A test dataset using MRR and nDCG@K.",
    exampleFa: "مقایسه اندازه قطعه ۲۵۶ با ۵۱۲ روی یک مجموعه تست ثابت با معیارهای MRR و nDCG.",
  },
];

export function getTopicText(topic: RAGEducationTopic, lang: Language) {
  return {
    title: lang === "fa" ? topic.titleFa : topic.titleEn,
    summary: lang === "fa" ? topic.summaryFa : topic.summaryEn,
    details: lang === "fa" ? topic.detailsFa : topic.detailsEn,
    example: lang === "fa" ? topic.exampleFa : topic.exampleEn,
  };
}
