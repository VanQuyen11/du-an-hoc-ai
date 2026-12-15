import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import sys
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from backup_common import local_environment
from validate_content import ROOT, read_json, select_module_lessons


YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3"
GEMINI_MODEL = "gemini-2.5-flash"
GEMINI_API_URL = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
YOUTUBE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
ISO_DURATION_RE = re.compile(r"^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$")
TIMESTAMP_RE = re.compile(r"(?m)(?:^|\s)\d{1,2}:\d{2}(?::\d{2})?(?:\s|$)")
SHORTS_RE = re.compile(r"(?i)(?:^|\s)#shorts?\b|youtube\.com/shorts/")
TITLE_PREFIX_RE = re.compile(r"^(?:(?:bài|chương|phần|mục|lesson|chapter|module)\s*\d+(?:\.\d+)*\s*[:.\-–—]\s*|\d+(?:\.\d+)*\s*[:.\-–—]?\s+)", re.I)

MIN_DURATION_SECONDS = 120
MAX_DURATION_SECONDS = 5400
DEFAULT_MAX_SEARCH_CALLS = 80
DEFAULT_MIN_SCORE = 0.45
VIDEO_BATCH_SIZE = 50
WEIGHTS = {
    "semantic_relevance": 0.40,
    "topic_coverage": 0.25,
    "teaching_quality": 0.15,
    "language_match": 0.10,
    "source_reliability": 0.10,
}

VI_STOPWORDS = {
    "và", "của", "trong", "cho", "với", "các", "một", "những", "được", "là", "từ", "đến",
    "về", "khi", "theo", "như", "trên", "dưới", "qua", "tại", "bằng", "để", "này", "đó",
    "có", "không", "cách", "dùng", "sử", "dụng", "bài", "học", "phần", "chương", "hiểu",
    "trình", "bày", "giải", "thích", "phân", "tích", "áp", "vận", "nắm", "vững", "khái",
    "niệm", "cơ", "bản", "nâng", "cao", "tổng", "quan", "giới", "thiệu", "thực", "hành",
    "giữa", "sau", "trước", "cùng", "hoặc", "hay", "nếu", "thì", "vào", "ra", "lại", "nhiều",
}
EN_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "into", "your", "about", "what",
    "how", "why", "using", "use", "learn", "lesson", "module", "chapter", "part", "intro",
    "introduction", "overview", "basics", "basic", "guide", "tutorial", "explained", "course",
    "full", "complete", "beginner", "beginners", "video", "youtube", "are", "was", "were",
    "can", "will", "not", "you", "our", "their", "have", "has",
}

VI_EN_GLOSSARY = (
    ("mô hình ngôn ngữ lớn", "large language model"),
    ("xử lý ngôn ngữ tự nhiên", "natural language processing"),
    ("thị giác máy tính", "computer vision"),
    ("học tăng cường", "reinforcement learning"),
    ("học có giám sát", "supervised learning"),
    ("học không giám sát", "unsupervised learning"),
    ("hồi quy tuyến tính", "linear regression"),
    ("hồi quy logistic", "logistic regression"),
    ("mạng nơ-ron tích chập", "convolutional neural network"),
    ("mạng nơ-ron hồi tiếp", "recurrent neural network"),
    ("mạng nơ-ron", "neural network"),
    ("mạng neural", "neural network"),
    ("lan truyền ngược", "backpropagation"),
    ("cây quyết định", "decision tree"),
    ("rừng ngẫu nhiên", "random forest"),
    ("giảm chiều dữ liệu", "dimensionality reduction"),
    ("giảm chiều", "dimensionality reduction"),
    ("tiền xử lý dữ liệu", "data preprocessing"),
    ("trực quan hóa dữ liệu", "data visualization"),
    ("đánh giá mô hình", "model evaluation"),
    ("đại số tuyến tính", "linear algebra"),
    ("xác suất thống kê", "probability statistics"),
    ("cơ sở dữ liệu", "database"),
    ("cấu trúc dữ liệu", "data structures"),
    ("tối ưu hóa", "optimization"),
    ("học máy", "machine learning"),
    ("học sâu", "deep learning"),
    ("phân cụm", "clustering"),
    ("phân loại", "classification"),
    ("hồi quy", "regression"),
    ("xác suất", "probability"),
    ("thống kê", "statistics"),
    ("giải tích", "calculus"),
    ("đạo hàm", "derivative"),
    ("ma trận", "matrix"),
    ("thuật toán", "algorithm"),
    ("lập trình", "programming"),
    ("triển khai", "deployment"),
    ("nhúng", "embedding"),
    ("tìm kiếm ngữ nghĩa", "semantic search"),
    ("chú ý", "attention mechanism"),
    ("chuẩn hóa", "normalization"),
    ("chính quy hóa", "regularization"),
    ("quá khớp", "overfitting"),
    ("kiểm thử", "testing"),
    ("đóng gói", "containerization"),
)

TEACHING_MARKERS = (
    "bài giảng", "hướng dẫn", "giải thích", "khóa học", "nhập môn", "thực hành", "tự học",
    "ví dụ", "lập trình", "tutorial", "lecture", "course", "explained", "walkthrough",
    "fundamentals", "deep dive", "step by step", "from scratch", "workshop", "lesson",
    "intuition", "mathematics", "implementation", "code", "coding", "guide",
)
NON_TEACHING_MARKERS = (
    "reaction", "unboxing", "vlog", "prank", "meme", "trailer", "teaser", "music video",
    "official audio", "remix", "highlight", "funny moments", "asmr", "gameplay",
)
REPUTABLE_CHANNEL_MARKERS = (
    "university", "stanford", "mit", "harvard", "berkeley", "cmu", "oxford", "cambridge",
    "3blue1brown", "statquest", "deeplearning", "karpathy", "freecodecamp", "khan academy",
    "coursera", "cs50", "fast.ai", "pytorch", "tensorflow", "hugging face", "huggingface",
    "google", "deepmind", "microsoft", "ibm", "nvidia", "openai", "anthropic", "sentdex",
    "corey schafer", "two minute papers", "krish naik", "campusx", "codebasics", "tech with tim",
    "ai vietnam", "machine learning cơ bản", "tiep vu", "d2l", "28tech", "hust", "uit",
    "ptit", "vnu", "fpt", "đại học", "học viện", "academy", "institute", "lab", "research",
    "education", "official", "prof", "professor", "dr.",
)
VI_DIACRITIC_RE = re.compile(r"[ăâđêôơưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]", re.I)


class QuotaExceededError(RuntimeError):
    pass


class ApiRequestError(RuntimeError):
    pass


def utc_now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def redact_secrets(text, secrets):
    result = str(text)
    for secret in secrets:
        if secret:
            result = result.replace(secret, "[REDACTED]")
    result = re.sub(r"([?&]key=)[^&\s]+", r"\1[REDACTED]", result)
    return result


def write_json_atomic(path, value):
    path = Path(path)
    text = json.dumps(value, ensure_ascii=False, indent=2) + "\n"
    if path.is_file() and path.read_text(encoding="utf-8") == text:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(text, encoding="utf-8")
    temporary.replace(path)


def write_text_atomic(path, text):
    path = Path(path)
    if path.is_file() and path.read_text(encoding="utf-8") == text:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(text, encoding="utf-8")
    temporary.replace(path)


def cache_key(*parts):
    payload = "\x1f".join(str(part) for part in parts)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def strip_accents(text):
    normalized = unicodedata.normalize("NFKD", text.replace("đ", "d").replace("Đ", "D"))
    return normalized.encode("ascii", errors="ignore").decode("ascii")


def tokenize(text, fold_ascii=False):
    value = unicodedata.normalize("NFC", text or "")
    if fold_ascii:
        value = strip_accents(value)
    return [token for token in re.findall(r"[a-zA-Z0-9_\u00c0-\u1ef9]+", value.casefold()) if len(token) >= 2]


def clean_lesson_title(title):
    cleaned = TITLE_PREFIX_RE.sub("", (title or "").strip()).strip()
    return re.sub(r"\s+", " ", cleaned) or (title or "").strip()


def extract_ascii_phrases(text):
    phrases = []
    for match in re.finditer(r"[A-Za-z][A-Za-z0-9+\-/.#]*(?:\s+[A-Za-z0-9][A-Za-z0-9+\-/.#]*){0,3}", text or ""):
        phrase = match.group().strip(" .,-:;/()")
        words = [w for w in phrase.split() if w.lower() not in EN_STOPWORDS and len(w) >= 2]
        if words:
            candidate = " ".join(words)
            if candidate.lower() not in {p.lower() for p in phrases}:
                phrases.append(candidate)
    return phrases


def extract_key_terms(lesson, max_terms=6):
    title = clean_lesson_title(lesson.get("title", ""))
    objectives = lesson.get("objectives") or []
    takeaways = lesson.get("key_takeaways") or []
    summary = lesson.get("summary") or ""
    terms = []
    seen = set()

    def add_term(term):
        cleaned = re.sub(r"\s+", " ", term.strip(" ,.;:()[]\"'`"))
        key = strip_accents(cleaned).casefold()
        if not cleaned or len(cleaned) < 2 or key in seen:
            return
        seen.add(key)
        terms.append(cleaned)

    for source in (title, *objectives, *takeaways, summary):
        for phrase in extract_ascii_phrases(source):
            if len(terms) < max_terms:
                add_term(phrase)

    for source in (*objectives, *takeaways, summary):
        for token in tokenize(source, fold_ascii=False):
            if token in VI_STOPWORDS or token in EN_STOPWORDS or token.isdigit():
                continue
            if len(terms) < max_terms:
                add_term(token)
    return terms[:max_terms]


def translate_terms_to_english(text):
    lowered = unicodedata.normalize("NFC", text or "").casefold()
    matches = []
    seen = set()
    for vi_term, en_term in VI_EN_GLOSSARY:
        if vi_term in lowered and en_term not in seen:
            seen.add(en_term)
            matches.append(en_term)
    return matches


def build_queries(lesson):
    title = clean_lesson_title(lesson.get("title", ""))
    summary = lesson.get("summary") or ""
    objectives = " ".join(lesson.get("objectives") or [])
    key_terms = extract_key_terms(lesson, max_terms=5)
    title_fold = strip_accents(title).casefold()

    vi_parts = [title] if title else []
    for term in key_terms:
        if strip_accents(term).casefold() not in title_fold and len(" ".join(vi_parts)) < 75:
            vi_parts.append(term)
    if len(" ".join(vi_parts)) < 70 and "bài giảng" not in title.casefold() and "hướng dẫn" not in title.casefold():
        vi_parts.append("bài giảng")
    vi_query = re.sub(r"\s+", " ", " ".join(vi_parts)).strip()[:100]

    en_parts = []
    seen_en = set()

    def add_en(part):
        cleaned = re.sub(r"\s+", " ", part.strip())
        key = cleaned.casefold()
        if not cleaned or key in seen_en:
            return
        if any(key in existing or existing in key for existing in seen_en if len(existing) >= 4):
            return
        seen_en.add(key)
        en_parts.append(cleaned)

    for phrase in extract_ascii_phrases(title):
        add_en(phrase)
    for translated in translate_terms_to_english(title + " " + summary + " " + objectives):
        if len(en_parts) < 4:
            add_en(translated)
    for phrase in extract_ascii_phrases(objectives + " " + summary):
        if len(en_parts) < 4:
            add_en(phrase)
    if not en_parts:
        fallback = " ".join(
            token for token in tokenize(title, fold_ascii=True)
            if token not in {strip_accents(w) for w in VI_STOPWORDS} and token not in EN_STOPWORDS
        )
        if fallback:
            add_en(fallback)
        elif title:
            add_en(strip_accents(title))
    if en_parts and "tutorial" not in " ".join(en_parts).casefold() and "explained" not in " ".join(en_parts).casefold():
        en_parts.append("tutorial")
    en_query = re.sub(r"\s+", " ", " ".join(en_parts)).strip()[:100]
    return {"vi": vi_query, "en": en_query}


def parse_iso_duration(value):
    if not isinstance(value, str) or not value:
        return None
    match = ISO_DURATION_RE.match(value.strip())
    if not match or not any(match.groups()):
        return None
    days, hours, minutes, seconds = (int(group) if group else 0 for group in match.groups())
    return days * 86400 + hours * 3600 + minutes * 60 + seconds


def normalize_language(snippet):
    for field in ("defaultAudioLanguage", "defaultLanguage"):
        raw = (snippet or {}).get(field)
        if isinstance(raw, str) and raw.strip():
            code = raw.strip().lower().split("-")[0].split("_")[0]
            if re.match(r"^[a-z]{2,3}$", code):
                return code
    sample = f"{(snippet or {}).get('title', '')} {(snippet or {}).get('description', '')}"
    if VI_DIACRITIC_RE.search(sample):
        return "vi"
    if re.search(r"[A-Za-z]{3,}", sample):
        return "en"
    return "unknown"


def extract_thumbnail_url(snippet, youtube_id):
    thumbnails = (snippet or {}).get("thumbnails") or {}
    for size in ("high", "medium", "standard", "default", "maxres"):
        entry = thumbnails.get(size)
        if isinstance(entry, dict) and isinstance(entry.get("url"), str) and entry["url"].startswith("https://"):
            return entry["url"]
    return f"https://i.ytimg.com/vi/{youtube_id}/hqdefault.jpg"


def is_short_video(snippet, duration_seconds):
    if duration_seconds is not None and duration_seconds <= 60:
        return True
    combined = f"{(snippet or {}).get('title', '')}\n{(snippet or {}).get('description', '')}"
    return bool(SHORTS_RE.search(combined))


def evaluate_video_eligibility(video_item):
    youtube_id = video_item.get("id")
    if not isinstance(youtube_id, str) or not YOUTUBE_ID_RE.match(youtube_id):
        return False, "invalid_id"
    snippet = video_item.get("snippet") or {}
    content_details = video_item.get("contentDetails") or {}
    status = video_item.get("status") or {}
    if status.get("embeddable") is not True:
        return False, "not_embeddable"
    if status.get("privacyStatus") != "public":
        return False, "not_public"
    if status.get("uploadStatus") != "processed":
        return False, "not_processed"
    if snippet.get("liveBroadcastContent") in ("live", "upcoming"):
        return False, "live_or_upcoming"
    duration_seconds = parse_iso_duration(content_details.get("duration"))
    if duration_seconds is None:
        return False, "missing_duration"
    if is_short_video(snippet, duration_seconds):
        return False, "shorts"
    if duration_seconds < MIN_DURATION_SECONDS:
        return False, "too_short"
    if duration_seconds > MAX_DURATION_SECONDS:
        return False, "too_long"
    return True, None


def is_quota_error_body(raw_body):
    if not raw_body:
        return False
    try:
        parsed = json.loads(raw_body)
    except ValueError:
        return "quotaexceeded" in raw_body.lower()
    error = parsed.get("error") if isinstance(parsed, dict) else None
    if not isinstance(error, dict):
        return False
    for detail in error.get("errors", []):
        if isinstance(detail, dict) and detail.get("reason") in ("quotaExceeded", "dailyLimitExceeded"):
            return True
    message = str(error.get("message", "")).lower()
    return "quota" in message


def http_json_request(url, method="GET", headers=None, payload=None, timeout=30, secrets=(), max_attempts=3):
    request_headers = {"Accept": "application/json"}
    if headers:
        request_headers.update(headers)
    body = None
    if payload is not None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        request_headers.setdefault("Content-Type", "application/json")
    request = Request(url, data=body, headers=request_headers, method=method)
    for attempt in range(max_attempts):
        try:
            with urlopen(request, timeout=timeout) as response:
                raw = response.read()
                return json.loads(raw.decode("utf-8")) if raw else {}
        except HTTPError as exc:
            error_body = ""
            try:
                error_body = exc.read().decode("utf-8", errors="replace")
            except Exception:
                error_body = ""
            finally:
                exc.close()
            if exc.code == 403 and is_quota_error_body(error_body):
                raise QuotaExceededError("YouTube API quota exceeded (HTTP 403)") from None
            if exc.code in (429, 500, 502, 503, 504) and attempt < max_attempts - 1:
                time.sleep((1, 3)[min(attempt, 1)])
                continue
            raise ApiRequestError(redact_secrets(f"API HTTP {exc.code}", secrets)) from None
        except (URLError, TimeoutError, ConnectionError, OSError) as exc:
            if attempt < max_attempts - 1:
                time.sleep((1, 3)[min(attempt, 1)])
                continue
            raise ApiRequestError(redact_secrets(f"API network error: {type(exc).__name__}", secrets)) from None


class YouTubeClient:
    def __init__(self, api_key, cache_dir, max_search_calls=DEFAULT_MAX_SEARCH_CALLS, requester=None, secrets=()):
        if max_search_calls < 0:
            raise ValueError("--max-search-calls must be >= 0")
        self.api_key = api_key
        self.cache_dir = Path(cache_dir)
        self.max_search_calls = max_search_calls
        self.requester = requester or http_json_request
        self.secrets = tuple(s for s in (*secrets, api_key) if s)
        self.search_calls_used = 0
        self.video_calls_used = 0
        self._video_cache = {}
        self._load_video_cache()

    def _load_video_cache(self):
        folder = self.cache_dir / "videos"
        if not folder.is_dir():
            return
        for path in sorted(folder.glob("*.json")):
            try:
                entry = read_json(path)
            except (OSError, ValueError):
                continue
            if not isinstance(entry, dict):
                continue
            items_by_id = {
                item["id"]: item
                for item in entry.get("items", [])
                if isinstance(item, dict) and isinstance(item.get("id"), str)
            }
            for requested_id in entry.get("requested_ids", []):
                if isinstance(requested_id, str):
                    self._video_cache[requested_id] = items_by_id.get(requested_id)
            for item_id, item in items_by_id.items():
                self._video_cache[item_id] = item

    def search(self, query, relevance_language):
        key = cache_key("search", relevance_language, query)
        cache_path = self.cache_dir / "search" / f"{key}.json"
        if cache_path.is_file():
            cached = read_json(cache_path)
            return cached.get("response", {})
        if not self.api_key:
            raise ValueError("YOUTUBE_API_KEY is required for uncached YouTube searches")
        if self.search_calls_used >= self.max_search_calls:
            raise QuotaExceededError("Reached --max-search-calls limit")
        params = {
            "part": "snippet",
            "type": "video",
            "videoEmbeddable": "true",
            "safeSearch": "strict",
            "relevanceLanguage": relevance_language,
            "maxResults": 10,
            "q": query,
            "key": self.api_key,
        }
        url = f"{YOUTUBE_API_BASE}/search?{urlencode(params)}"
        response = self.requester(url, method="GET", secrets=self.secrets)
        self.search_calls_used += 1
        write_json_atomic(cache_path, {
            "query": query,
            "relevance_language": relevance_language,
            "cached_at": utc_now_iso(),
            "response": response,
        })
        return response

    def fetch_videos(self, video_ids, bypass_cache=False):
        ordered_ids = []
        seen = set()
        for video_id in video_ids:
            if isinstance(video_id, str) and YOUTUBE_ID_RE.match(video_id) and video_id not in seen:
                seen.add(video_id)
                ordered_ids.append(video_id)
        missing = [vid for vid in ordered_ids if bypass_cache or vid not in self._video_cache]
        for start in range(0, len(missing), VIDEO_BATCH_SIZE):
            batch = sorted(missing[start:start + VIDEO_BATCH_SIZE])
            if not self.api_key:
                raise ValueError("YOUTUBE_API_KEY is required for uncached videos.list requests")
            params = {
                "part": "snippet,contentDetails,status",
                "id": ",".join(batch),
                "key": self.api_key,
            }
            url = f"{YOUTUBE_API_BASE}/videos?{urlencode(params)}"
            response = self.requester(url, method="GET", secrets=self.secrets)
            self.video_calls_used += 1
            items = [item for item in response.get("items", []) if isinstance(item, dict) and isinstance(item.get("id"), str)]
            items_by_id = {item["id"]: item for item in items}
            for vid in batch:
                self._video_cache[vid] = items_by_id.get(vid)
            if not bypass_cache:
                batch_key = cache_key("videos", *batch)
                write_json_atomic(self.cache_dir / "videos" / f"{batch_key}.json", {
                    "requested_ids": batch,
                    "cached_at": utc_now_iso(),
                    "items": items,
                })
        return {vid: self._video_cache[vid] for vid in ordered_ids if self._video_cache.get(vid) is not None}

    def has_cached_video(self, video_id):
        return video_id in self._video_cache

    def get_cached_video(self, video_id):
        return self._video_cache.get(video_id)


class GeminiJudge:
    def __init__(self, api_key, cache_dir, requester=None, model=GEMINI_MODEL, secrets=()):
        self.api_key = api_key
        self.cache_dir = Path(cache_dir)
        self.requester = requester or http_json_request
        self.model = model
        self.secrets = tuple(s for s in (*secrets, api_key) if s)
        self.calls_used = 0

    def _build_prompt(self, lesson, video_meta):
        objectives = "\n".join(f"- {item}" for item in (lesson.get("objectives") or [])[:6])
        return (
            "Bạn là trợ lý đánh giá học liệu. Bạn CHƯA xem video và KHÔNG được suy diễn nội dung ngoài "
            "tiêu đề và mô tả được cung cấp. Chỉ đánh giá dựa trên tiêu đề + mô tả video so với tóm tắt và mục tiêu bài học.\n"
            "Trả về duy nhất JSON hợp lệ với đúng 4 trường:\n"
            '{"semantic_relevance": 0.0-1.0, "topic_coverage": 0.0-1.0, "teaching_quality_hint": 0.0-1.0, "reason_vi": "1 câu tiếng Việt ngắn <= 140 ký tự giải thích vì sao phù hợp hoặc chưa phù hợp chỉ theo tiêu đề và mô tả"}\n\n'
            f"Bài học: {lesson.get('title', '')}\n"
            f"Tóm tắt: {lesson.get('summary', '')}\n"
            f"Mục tiêu:\n{objectives}\n\n"
            f"Tiêu đề video: {video_meta['title']}\n"
            f"Kênh: {video_meta['channel']}\n"
            f"Mô tả video:\n{(video_meta.get('description') or '')[:1500]}"
        )

    def judge(self, lesson, video_meta):
        if not self.api_key:
            return None
        key = cache_key(
            "gemini",
            self.model,
            lesson.get("id", ""),
            lesson.get("summary", ""),
            json.dumps(lesson.get("objectives") or [], ensure_ascii=False),
            video_meta["youtube_id"],
            video_meta["title"],
            (video_meta.get("description") or "")[:1500],
        )
        cache_path = self.cache_dir / "gemini" / f"{key}.json"
        if cache_path.is_file():
            cached = read_json(cache_path)
            return cached.get("judgement")
        payload = {
            "contents": [{"parts": [{"text": self._build_prompt(lesson, video_meta)}]}],
            "generationConfig": {
                "temperature": 0,
                "responseMimeType": "application/json",
            },
        }
        headers = {"x-goog-api-key": self.api_key}
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        try:
            response = self.requester(url, method="POST", headers=headers, payload=payload, secrets=self.secrets)
        except (ApiRequestError, QuotaExceededError):
            return None
        self.calls_used += 1
        parsed = self._parse_response(response)
        if parsed is None:
            return None
        write_json_atomic(cache_path, {
            "lesson_id": lesson.get("id", ""),
            "youtube_id": video_meta["youtube_id"],
            "model": self.model,
            "cached_at": utc_now_iso(),
            "judgement": parsed,
        })
        return parsed

    def _parse_response(self, response):
        try:
            text = response["candidates"][0]["content"]["parts"][0]["text"]
            data = json.loads(text)
        except (KeyError, IndexError, TypeError, ValueError):
            return None
        if not isinstance(data, dict):
            return None
        try:
            relevance = max(0.0, min(1.0, float(data["semantic_relevance"])))
            coverage = max(0.0, min(1.0, float(data["topic_coverage"])))
        except (KeyError, TypeError, ValueError):
            return None
        hint = data.get("teaching_quality_hint")
        try:
            teaching_hint = max(0.0, min(1.0, float(hint))) if hint is not None else None
        except (TypeError, ValueError):
            teaching_hint = None
        reason = data.get("reason_vi")
        reason_vi = re.sub(r"\s+", " ", reason).strip()[:200] if isinstance(reason, str) and reason.strip() else None
        return {
            "semantic_relevance": round(relevance, 4),
            "topic_coverage": round(coverage, 4),
            "teaching_quality_hint": round(teaching_hint, 4) if teaching_hint is not None else None,
            "reason_vi": reason_vi,
        }


def keyword_relevance_and_coverage(lesson, video_meta):
    folded_vi_stop = {strip_accents(w) for w in VI_STOPWORDS}
    stopwords = folded_vi_stop | EN_STOPWORDS

    def meaningful(text):
        return {tok for tok in tokenize(text, fold_ascii=True) if tok not in stopwords and not tok.isdigit()}

    title_text = clean_lesson_title(lesson.get("title", ""))
    translated_title = " ".join(translate_terms_to_english(title_text))
    lesson_title_tokens = meaningful(title_text + " " + translated_title)
    summary_text = lesson.get("summary") or ""
    objectives_list = lesson.get("objectives") or []
    takeaways_list = lesson.get("key_takeaways") or []
    translated_body = " ".join(translate_terms_to_english(summary_text + " " + " ".join(objectives_list)))
    lesson_body_tokens = meaningful(summary_text + " " + " ".join(objectives_list) + " " + " ".join(takeaways_list) + " " + translated_body)
    all_lesson_tokens = lesson_title_tokens | lesson_body_tokens

    video_title = video_meta.get("title") or ""
    video_desc = video_meta.get("description") or ""
    video_title_tokens = meaningful(video_title)
    video_all_tokens = video_title_tokens | meaningful(video_desc)

    if not all_lesson_tokens or not video_all_tokens:
        return 0.0, 0.0

    title_hits = len(lesson_title_tokens & video_title_tokens) / max(1, len(lesson_title_tokens))
    title_in_all = len(lesson_title_tokens & video_all_tokens) / max(1, len(lesson_title_tokens))
    overall_hits = len(all_lesson_tokens & video_all_tokens) / max(1, min(len(all_lesson_tokens), 12))
    phrase_bonus = 0.0
    folded_video_title = strip_accents(video_title).casefold()
    folded_video_all = strip_accents(video_title + " " + video_desc).casefold()
    for phrase in [title_text, *translate_terms_to_english(title_text), *extract_ascii_phrases(title_text)]:
        folded = strip_accents(phrase).casefold().strip()
        if len(folded) >= 4:
            if folded in folded_video_title:
                phrase_bonus = max(phrase_bonus, 0.25)
            elif folded in folded_video_all:
                phrase_bonus = max(phrase_bonus, 0.12)

    semantic_relevance = min(1.0, 0.50 * title_hits + 0.25 * title_in_all + 0.25 * min(1.0, overall_hits) + phrase_bonus)

    coverage_units = [u for u in (*objectives_list, *takeaways_list) if u and u.strip()]
    if coverage_units:
        matched_units = 0.0
        for unit in coverage_units:
            unit_tokens = meaningful(unit + " " + " ".join(translate_terms_to_english(unit)))
            if not unit_tokens:
                continue
            ratio = len(unit_tokens & video_all_tokens) / max(1, min(len(unit_tokens), 5))
            matched_units += min(1.0, ratio * 1.5)
        topic_coverage = min(1.0, matched_units / len(coverage_units))
    else:
        topic_coverage = min(1.0, len(all_lesson_tokens & video_all_tokens) / max(1, min(len(all_lesson_tokens), 10)))

    return round(semantic_relevance, 4), round(topic_coverage, 4)


def score_teaching_quality(video_meta, gemini_hint=None):
    duration = video_meta.get("duration_seconds") or 0
    if 480 <= duration <= 2700:
        duration_score = 1.0
    elif 300 <= duration < 480 or 2700 < duration <= 3600:
        duration_score = 0.8
    elif MIN_DURATION_SECONDS <= duration < 300 or 3600 < duration <= MAX_DURATION_SECONDS:
        duration_score = 0.55
    else:
        duration_score = 0.0

    title = (video_meta.get("title") or "").casefold()
    description = video_meta.get("description") or ""
    combined = f"{title}\n{description.casefold()}"

    structure_score = 0.3
    if len(description.strip()) >= 120:
        structure_score += 0.3
    if TIMESTAMP_RE.search(description):
        structure_score += 0.4

    marker_hits = sum(1 for marker in TEACHING_MARKERS if marker in combined)
    pedagogy_score = min(1.0, 0.25 + 0.25 * marker_hits)
    penalty = 0.45 if any(marker in combined for marker in NON_TEACHING_MARKERS) else 0.0

    heuristic = max(0.0, min(1.0, 0.40 * duration_score + 0.30 * structure_score + 0.30 * pedagogy_score - penalty))
    if gemini_hint is not None:
        return round(max(0.0, min(1.0, 0.50 * heuristic + 0.50 * gemini_hint)), 4)
    return round(heuristic, 4)


def score_language_match(language):
    if language == "vi":
        return 1.0
    if language == "en":
        return 0.7
    return 0.2


def score_source_reliability(video_meta, reference_year=None):
    channel = (video_meta.get("channel") or "").strip()
    channel_lower = channel.casefold()
    description = (video_meta.get("description") or "").casefold()
    score = 0.30 if channel else 0.10
    if any(marker in channel_lower for marker in REPUTABLE_CHANNEL_MARKERS):
        score += 0.40
    if any(token in description for token in ("github.com", "colab", "slides", "arxiv.org", "docs.", "course", "tài liệu", "khóa học")):
        score += 0.12
    published_at = video_meta.get("published_at")
    if isinstance(published_at, str) and len(published_at) >= 4 and published_at[:4].isdigit():
        current_year = reference_year or datetime.now(timezone.utc).year
        age = max(0, current_year - int(published_at[:4]))
        if age <= 3:
            score += 0.18
        elif age <= 6:
            score += 0.13
        elif age <= 10:
            score += 0.08
        else:
            score += 0.04
    return round(max(0.0, min(1.0, score)), 4)


def build_reason_vi(video_meta, language, scores, gemini_reason=None):
    if gemini_reason:
        return gemini_reason
    lang_label = "Tiếng Việt" if language == "vi" else "Tiếng Anh" if language == "en" else "Ngôn ngữ khác"
    minutes = max(1, round((video_meta.get("duration_seconds") or 0) / 60))
    parts = [f"{lang_label}, {minutes} phút"]
    if scores["semantic_relevance"] >= 0.65:
        parts.append("tiêu đề/mô tả bám sát bài học")
    elif scores["semantic_relevance"] >= 0.40:
        parts.append("tiêu đề/mô tả liên quan chủ đề")
    if TIMESTAMP_RE.search(video_meta.get("description") or ""):
        parts.append("có mốc thời gian")
    channel = (video_meta.get("channel") or "").strip()
    if channel:
        parts.append(f"kênh {channel}")
    return ("; ".join(parts) + ".")[:200]


def extract_video_metadata(video_item, verified_at=None):
    youtube_id = video_item["id"]
    snippet = video_item.get("snippet") or {}
    content_details = video_item.get("contentDetails") or {}
    status = video_item.get("status") or {}
    duration_seconds = parse_iso_duration(content_details.get("duration"))
    language = normalize_language(snippet)
    is_verified = (
        status.get("privacyStatus") == "public"
        and status.get("uploadStatus") == "processed"
        and status.get("embeddable") is True
    )
    return {
        "youtube_id": youtube_id,
        "url": f"https://www.youtube.com/watch?v={youtube_id}",
        "title": (snippet.get("title") or "").strip(),
        "description": snippet.get("description") or "",
        "channel": (snippet.get("channelTitle") or "").strip(),
        "thumbnail_url": extract_thumbnail_url(snippet, youtube_id),
        "duration_seconds": duration_seconds,
        "language": language,
        "published_at": snippet.get("publishedAt"),
        "status": "verified" if is_verified else "unverified",
        "verified_at": (verified_at or utc_now_iso()) if is_verified else None,
    }


def score_candidate(lesson, video_item, gemini_judge=None, verified_at=None, reference_year=None):
    video_meta = extract_video_metadata(video_item, verified_at=verified_at)
    judgement = gemini_judge.judge(lesson, video_meta) if gemini_judge else None
    if judgement is not None:
        semantic_relevance = judgement["semantic_relevance"]
        topic_coverage = judgement["topic_coverage"]
        teaching_hint = judgement.get("teaching_quality_hint")
        gemini_reason = judgement.get("reason_vi")
    else:
        semantic_relevance, topic_coverage = keyword_relevance_and_coverage(lesson, video_meta)
        teaching_hint = None
        gemini_reason = None
    teaching_quality = score_teaching_quality(video_meta, gemini_hint=teaching_hint)
    language_match = score_language_match(video_meta["language"])
    source_reliability = score_source_reliability(video_meta, reference_year=reference_year)
    breakdown = {
        "semantic_relevance": semantic_relevance,
        "topic_coverage": topic_coverage,
        "teaching_quality": teaching_quality,
        "language_match": language_match,
        "source_reliability": source_reliability,
    }
    total_score = round(sum(WEIGHTS[key] * breakdown[key] for key in WEIGHTS), 4)
    reason = build_reason_vi(video_meta, video_meta["language"], breakdown, gemini_reason=gemini_reason)
    return {
        "youtube_id": video_meta["youtube_id"],
        "url": video_meta["url"],
        "title": video_meta["title"],
        "channel": video_meta["channel"],
        "thumbnail_url": video_meta["thumbnail_url"],
        "duration_seconds": video_meta["duration_seconds"],
        "language": video_meta["language"],
        "published_at": video_meta["published_at"],
        "score": total_score,
        "reason": reason,
        "status": video_meta["status"],
        "verified_at": video_meta["verified_at"],
        "score_breakdown": breakdown,
    }


def select_videos_for_lesson(scored_candidates, min_score=DEFAULT_MIN_SCORE):
    accepted = [item for item in scored_candidates if item["score"] >= min_score]
    accepted.sort(key=lambda item: (-item["score"], 0 if item["language"] == "vi" else 1, item["youtube_id"]))
    chosen = []
    for index, item in enumerate(accepted[:3]):
        record = {k: v for k, v in item.items() if k != "score_breakdown"}
        record["role"] = "primary" if index == 0 else "supplementary"
        chosen.append(record)
    return chosen


def load_selected_lessons(root, module_number=None, lesson_slugs=None):
    root = Path(root)
    manifest = read_json(root / "data/processed/courses.json")
    modules_by_id = {m["id"]: m for m in manifest["modules"]}
    if module_number is not None:
        module, lessons = select_module_lessons(manifest, module_number, lesson_slugs)
        selected = [(module, lesson) for lesson in lessons]
    else:
        all_lessons = sorted(
            manifest["lessons"],
            key=lambda l: (modules_by_id[l["module_id"]]["position"], l["position"]),
        )
        if lesson_slugs is not None:
            slug_list = [part.strip() for part in lesson_slugs.split(",")] if isinstance(lesson_slugs, str) else list(lesson_slugs)
            known_slugs = {l["slug"] for l in all_lessons}
            if not slug_list or len(slug_list) != len(set(slug_list)) or set(slug_list) - known_slugs:
                raise ValueError("--lessons must list distinct slugs belonging to the course")
            all_lessons = [l for l in all_lessons if l["slug"] in slug_list]
        selected = [(modules_by_id[l["module_id"]], l) for l in all_lessons]

    enriched = []
    for module, lesson in selected:
        module_pos = module["position"]
        authored_path = root / "data/processed/content" / f"module-{module_pos:02d}" / f"{lesson['slug']}.json"
        merged = dict(lesson)
        if authored_path.is_file():
            merged.update(read_json(authored_path))
        enriched.append((module, merged))
    return manifest, enriched


def render_video_report(catalog):
    lessons = catalog.get("lessons", [])
    total_lessons = len(lessons)
    missing_lessons = [entry for entry in lessons if entry.get("missing_video") or not entry.get("videos")]
    with_video_count = total_lessons - len(missing_lessons)
    all_video_links = [video for entry in lessons for video in entry.get("videos", [])]
    unique_videos = {}
    for video in all_video_links:
        unique_videos[video["youtube_id"]] = video
    verified_unique = sum(1 for v in unique_videos.values() if v.get("status") == "verified")
    unverified_unique = sum(1 for v in unique_videos.values() if v.get("status") == "unverified")
    unavailable_unique = sum(1 for v in unique_videos.values() if v.get("status") == "unavailable")
    primary_count = sum(1 for v in all_video_links if v.get("role") == "primary")
    supplementary_count = sum(1 for v in all_video_links if v.get("role") == "supplementary")

    lines = [
        "# Báo cáo tìm kiếm video học tập",
        "",
        f"- Thời điểm tạo: `{catalog.get('generated_at', '')}`",
        f"- Ngưỡng điểm tối thiểu: `{catalog.get('min_score', DEFAULT_MIN_SCORE)}`",
        f"- Số lượt gọi `search.list` mới trong lần chạy: `{catalog.get('search_calls_used', 0)}`",
    ]
    if catalog.get("stopped_reason"):
        lines.append(f"- Trạng thái dừng sớm: `{catalog['stopped_reason']}` (đã lưu toàn bộ kết quả và cache để chạy tiếp)")

    lines.extend([
        "",
        "## Tổng quan",
        "",
        "| Chỉ số | Giá trị |",
        "| --- | ---: |",
        f"| Tổng số bài học đã xử lý | {total_lessons} |",
        f"| Bài học có video | {with_video_count} |",
        f"| Bài học thiếu video | {len(missing_lessons)} |",
        f"| Tổng liên kết bài học - video | {len(all_video_links)} |",
        f"| Video chính (primary) | {primary_count} |",
        f"| Video bổ sung (supplementary) | {supplementary_count} |",
        f"| Video duy nhất | {len(unique_videos)} |",
        f"| Video đã xác minh (verified) | {verified_unique} |",
        f"| Video chưa xác minh (unverified) | {unverified_unique} |",
        f"| Video không khả dụng (unavailable) | {unavailable_unique} |",
        "",
        "## Thống kê theo module",
        "",
        "| Module | Số bài | Có video | Thiếu video | Tổng video | Verified | Unverified |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ])

    by_module = {}
    for entry in lessons:
        key = (entry.get("module_position", 0), entry.get("module_title") or entry.get("module_slug") or "")
        by_module.setdefault(key, []).append(entry)
    for (module_pos, module_title), items in sorted(by_module.items()):
        mod_missing = sum(1 for entry in items if entry.get("missing_video") or not entry.get("videos"))
        mod_videos = [video for entry in items for video in entry.get("videos", [])]
        mod_verified = sum(1 for v in mod_videos if v.get("status") == "verified")
        mod_unverified = sum(1 for v in mod_videos if v.get("status") == "unverified")
        lines.append(
            f"| Module {module_pos:02d}: {module_title} | {len(items)} | {len(items) - mod_missing} | {mod_missing} | {len(mod_videos)} | {mod_verified} | {mod_unverified} |"
        )

    lines.extend(["", "## Bài học thiếu video", ""])
    if not missing_lessons:
        lines.append("Không có bài học nào thiếu video trong danh sách đã xử lý.")
    else:
        lines.append("| Module | Bài học | Truy vấn tiếng Việt | Truy vấn tiếng Anh |")
        lines.append("| ---: | --- | --- | --- |")
        for entry in missing_lessons:
            queries = entry.get("queries") or {}
            vi_q = str(queries.get("vi", "")).replace("|", "\\|")
            en_q = str(queries.get("en", "")).replace("|", "\\|")
            title = f"{entry.get('lesson_slug', '')} ({entry.get('lesson_title', '')})".replace("|", "\\|")
            lines.append(f"| {entry.get('module_position', 0)} | {title} | {vi_q} | {en_q} |")
    return "\n".join(lines) + "\n"


def find_videos(
    root=ROOT,
    module_number=None,
    lesson_slugs=None,
    max_search_calls=DEFAULT_MAX_SEARCH_CALLS,
    min_score=DEFAULT_MIN_SCORE,
    use_gemini=True,
    requester=None,
    env=None,
):
    root = Path(root)
    environment = local_environment(root) if env is None else dict(env)
    youtube_key = environment.get("YOUTUBE_API_KEY") or ""
    gemini_key = (environment.get("GEMINI_API_KEY") or "") if use_gemini else ""
    secrets = tuple(v for v in (youtube_key, gemini_key) if v)

    manifest, selected = load_selected_lessons(root, module_number=module_number, lesson_slugs=lesson_slugs)
    cache_dir = root / "data/videos/cache"
    yt_client = YouTubeClient(
        api_key=youtube_key,
        cache_dir=cache_dir,
        max_search_calls=max_search_calls,
        requester=requester,
        secrets=secrets,
    )
    gemini_judge = GeminiJudge(
        api_key=gemini_key,
        cache_dir=cache_dir,
        requester=requester,
        secrets=secrets,
    ) if gemini_key else None

    videos_path = root / "data/processed/videos.json"
    existing_lessons = {}
    if videos_path.is_file():
        previous = read_json(videos_path)
        for entry in previous.get("lessons", []):
            if isinstance(entry, dict) and entry.get("lesson_id"):
                existing_lessons[entry["lesson_id"]] = entry

    stopped_reason = None
    lesson_candidates = []
    for module, lesson in selected:
        queries = build_queries(lesson)
        candidate_ids = []
        seen_ids = set()
        try:
            for lang in ("vi", "en"):
                query = queries[lang]
                if not query:
                    continue
                response = yt_client.search(query, lang)
                for item in response.get("items", []):
                    vid = (item.get("id") or {}).get("videoId") if isinstance(item, dict) else None
                    if isinstance(vid, str) and YOUTUBE_ID_RE.match(vid) and vid not in seen_ids:
                        seen_ids.add(vid)
                        candidate_ids.append(vid)
        except QuotaExceededError as exc:
            stopped_reason = redact_secrets(str(exc), secrets)
            break
        lesson_candidates.append((module, lesson, queries, candidate_ids))

    all_candidate_ids = []
    seen_all = set()
    for _, _, _, candidate_ids in lesson_candidates:
        for vid in candidate_ids:
            if vid not in seen_all:
                seen_all.add(vid)
                all_candidate_ids.append(vid)

    if all_candidate_ids:
        try:
            yt_client.fetch_videos(all_candidate_ids)
        except QuotaExceededError as exc:
            stopped_reason = redact_secrets(str(exc), secrets)

    checked_at = utc_now_iso()
    for module, lesson, queries, candidate_ids in lesson_candidates:
        if not all(yt_client.has_cached_video(vid) for vid in candidate_ids):
            continue
        scored = []
        for vid in candidate_ids:
            item = yt_client.get_cached_video(vid)
            if item is None:
                continue
            eligible, _ = evaluate_video_eligibility(item)
            if not eligible:
                continue
            scored.append(score_candidate(lesson, item, gemini_judge=gemini_judge, verified_at=checked_at))
        chosen = select_videos_for_lesson(scored, min_score=min_score)
        existing_lessons[lesson["id"]] = {
            "lesson_id": lesson["id"],
            "module_position": module["position"],
            "module_slug": module["slug"],
            "module_title": module["title"],
            "lesson_position": lesson["position"],
            "lesson_slug": lesson["slug"],
            "lesson_title": lesson["title"],
            "queries": queries,
            "missing_video": len(chosen) == 0,
            "videos": chosen,
        }

    manifest_order = {
        l["id"]: (next(m["position"] for m in manifest["modules"] if m["id"] == l["module_id"]), l["position"], l["slug"])
        for l in manifest["lessons"]
    }
    ordered_lessons = sorted(
        existing_lessons.values(),
        key=lambda entry: manifest_order.get(
            entry["lesson_id"],
            (entry.get("module_position", 0), entry.get("lesson_position", 0), entry.get("lesson_slug", "")),
        ),
    )

    catalog = {
        "version": 1,
        "generated_at": checked_at,
        "min_score": min_score,
        "weights": dict(WEIGHTS),
        "stopped_reason": stopped_reason,
        "search_calls_used": yt_client.search_calls_used,
        "lessons": ordered_lessons,
    }
    write_json_atomic(videos_path, catalog)
    write_text_atomic(root / "docs/VIDEO_REPORT.md", render_video_report(catalog))
    return catalog


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--module", type=int)
    parser.add_argument("--lessons")
    parser.add_argument("--max-search-calls", type=int, default=DEFAULT_MAX_SEARCH_CALLS)
    parser.add_argument("--min-score", type=float, default=DEFAULT_MIN_SCORE)
    parser.add_argument("--no-gemini", action="store_true")
    args = parser.parse_args()
    catalog = find_videos(
        root=args.root,
        module_number=args.module,
        lesson_slugs=args.lessons,
        max_search_calls=args.max_search_calls,
        min_score=args.min_score,
        use_gemini=not args.no_gemini,
    )
    missing = sum(1 for entry in catalog["lessons"] if entry.get("missing_video"))
    total_videos = sum(len(entry.get("videos", [])) for entry in catalog["lessons"])
    print(
        f"Processed {len(catalog['lessons'])} lessons: videos={total_videos}, "
        f"missing={missing}, search_calls={catalog['search_calls_used']}"
    )
    if catalog.get("stopped_reason"):
        print(f"Stopped early: {catalog['stopped_reason']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
