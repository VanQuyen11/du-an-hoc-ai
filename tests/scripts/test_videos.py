from copy import deepcopy
from io import BytesIO
import json
from pathlib import Path
import shutil
import sys
import unicodedata
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlparse
import uuid

import pytest


sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import find_videos as fv
import sync_to_supabase as sync
import validate_videos as vv


def uid(name):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "videos-test:" + name))


def make_video_item(
    youtube_id,
    title="Gradient Descent bài giảng học máy",
    description="Giải thích chi tiết Gradient Descent và đạo hàm tối ưu hóa.\n00:00 Giới thiệu\n05:30 Công thức\n12:00 Ví dụ Python trên github.com/demo",
    channel="AI Vietnam Education",
    duration="PT14M30S",
    language="vi",
    published_at="2025-06-15T10:00:00Z",
    embeddable=True,
    privacy_status="public",
    upload_status="processed",
    live_broadcast="none",
    statistics=None,
):
    item = {
        "id": youtube_id,
        "snippet": {
            "title": title,
            "description": description,
            "channelTitle": channel,
            "publishedAt": published_at,
            "defaultAudioLanguage": language,
            "liveBroadcastContent": live_broadcast,
            "thumbnails": {
                "high": {"url": f"https://i.ytimg.com/vi/{youtube_id}/hqdefault.jpg"},
            },
        },
        "contentDetails": {"duration": duration},
        "status": {
            "embeddable": embeddable,
            "privacyStatus": privacy_status,
            "uploadStatus": upload_status,
        },
    }
    if statistics is not None:
        item["statistics"] = statistics
    return item


def make_search_response(video_ids):
    return {
        "items": [
            {"id": {"kind": "youtube#video", "videoId": vid}, "snippet": {"title": f"Title {vid}"}}
            for vid in video_ids
        ]
    }


@pytest.fixture(autouse=True)
def block_real_network(monkeypatch):
    def fail_urlopen(*_args, **_kwargs):
        pytest.fail("Tests must never perform real network calls")

    monkeypatch.setattr(fv, "urlopen", fail_urlopen)
    monkeypatch.setattr(sync, "urlopen", fail_urlopen)
    monkeypatch.setattr(fv.time, "sleep", lambda _seconds: None)


@pytest.fixture
def video_workspace():
    base = Path(__file__).resolve().parents[2] / "data/test_runs"
    root = base / ("videos-" + uuid.uuid4().hex)
    doc_id = uid("doc1")
    source = {"document_id": doc_id, "page_start": 1, "page_end": 2}
    course_id = uid("course")
    mod1_id = uid("mod1")
    mod2_id = uid("mod2")

    lessons_spec = [
        (mod1_id, 1, 1, "gradient-descent", "1.1 Gradient Descent và tối ưu hóa",
         "Giới thiệu thuật toán Gradient Descent để cực tiểu hóa hàm mất mát.",
         ["Hiểu ý nghĩa đạo hàm trong Gradient Descent", "Chọn tốc độ học learning rate phù hợp", "Cài đặt vòng lặp cập nhật tham số"],
         ["Gradient chỉ hướng tăng nhanh nhất", "Learning rate quá lớn gây phân kỳ", "Chuẩn hóa dữ liệu giúp hội tụ nhanh"]),
        (mod1_id, 1, 2, "backpropagation", "1.2 Lan truyền ngược Backpropagation trong mạng nơ-ron",
         "Phân tích quy tắc dây chuyền để tính gradient trong mạng nơ-ron nhiều lớp.",
         ["Áp dụng quy tắc dây chuyền chain rule", "Tính đạo hàm theo từng tầng mạng nơ-ron", "Hiểu hiện tượng vanishing gradient"],
         ["Lan truyền xuôi lưu giá trị trung gian", "Lan truyền ngược tính gradient hiệu quả", "Hàm kích hoạt ảnh hưởng độ ổn định"]),
        (mod2_id, 2, 1, "rag-retrieval", "2.1 Kiến trúc RAG và tìm kiếm ngữ nghĩa",
         "Xây dựng hệ thống truy hồi tăng cường RAG kết hợp vector embedding.",
         ["Hiểu quy trình chunking và embedding", "Truy vấn vector similarity search", "Giảm ảo giác bằng ngữ cảnh trích dẫn"],
         ["Embedding biểu diễn ngữ nghĩa văn bản", "Top-k retrieval cung cấp nguồn đối chiếu", "Đánh giá độ chính xác truy hồi"]),
    ]

    authored_lessons = []
    manifest_lessons = []
    lesson_sources = []
    for mod_id, mod_pos, pos, slug, title, summary, objectives, takeaways in lessons_spec:
        lid = uid("lesson:" + slug)
        qid = uid("quiz:" + slug)
        questions = []
        flashcards = []
        for i in range(5):
            questions.append({
                "id": uid(f"{slug}:q{i}"),
                "type": "single",
                "prompt": f"Câu hỏi {i} về {slug}",
                "explanation": "Giải thích ngắn gọn.",
                "difficulty": "beginner",
                "source": deepcopy(source),
                "options": [
                    {"id": uid(f"{slug}:q{i}:o0"), "label": "Đáp án đúng", "is_correct": True},
                    {"id": uid(f"{slug}:q{i}:o1"), "label": "Đáp án sai", "is_correct": False},
                ],
            })
            flashcards.append({
                "id": uid(f"{slug}:c{i}"),
                "front": f"Khái niệm {i} của {slug}",
                "back": "Định nghĩa ngắn gọn.",
                "source": deepcopy(source),
            })
        authored = {
            "id": lid,
            "module_id": mod_id,
            "slug": slug,
            "title": title,
            "position": pos,
            "summary": summary,
            "objectives": objectives,
            "prerequisites": [],
            "difficulty": "beginner",
            "estimated_minutes": 10,
            "key_takeaways": takeaways,
            "content_md": f"## {title}\n\nNội dung giải thích {slug}.\n\nNguồn: Giáo trình AI, tr. 1–2",
            "sources": [deepcopy(source)],
            "quiz": {"id": qid, "title": "Thực hành", "kind": "practice", "questions": questions},
            "flashcards": flashcards,
            "empty_fields": ["prerequisites"],
        }
        authored_lessons.append((mod_pos, authored))
        manifest_lessons.append({
            k: deepcopy(authored[k])
            for k in ("id", "module_id", "slug", "title", "summary", "objectives", "prerequisites",
                      "content_md", "key_takeaways", "estimated_minutes", "difficulty", "position")
        })
        lesson_sources.append({"lesson_id": lid, **deepcopy(source)})

    manifest = {
        "courses": [{"id": course_id, "slug": "ai-engineer", "title": "AI Engineer"}],
        "modules": [
            {"id": mod1_id, "course_id": course_id, "slug": "module-01", "title": "Toán và Học sâu", "position": 1},
            {"id": mod2_id, "course_id": course_id, "slug": "module-02", "title": "Hệ thống LLM", "position": 2},
        ],
        "documents": [{
            "id": doc_id,
            "title": "Giáo trình AI",
            "page_count": 2,
            "shareable": False,
            "storage_path": "raw/ai.pdf",
            "sha256": "a" * 64,
            "mime_type": "application/pdf",
            "size_bytes": 1000,
        }],
        "lessons": manifest_lessons,
        "lesson_sources": lesson_sources,
        "videos": [],
        "lesson_videos": [],
    }
    extracted = {
        "chunks": [
            {"page_number": 1, "text": "Tài liệu học tập gốc trang một."},
            {"page_number": 2, "text": "Tài liệu học tập gốc trang hai."},
        ]
    }

    files = [
        ("data/processed/courses.json", manifest),
        (f"data/extracted/{doc_id}.json", extracted),
    ]
    for mod_pos, authored in authored_lessons:
        files.append((f"data/processed/content/module-{mod_pos:02d}/{authored['slug']}.json", authored))
    for relative, payload in files:
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    try:
        yield root, manifest, [a for _, a in authored_lessons]
    finally:
        if root.resolve().is_relative_to(base.resolve()):
            shutil.rmtree(root)


def test_query_building_is_deterministic_and_bilingual():
    lesson = {
        "title": "1.2 Lan truyền ngược Backpropagation trong mạng nơ-ron",
        "summary": "Giải thích quy tắc dây chuyền chain rule cho mạng nơ-ron nhiều tầng.",
        "objectives": ["Áp dụng chain rule", "Hiểu vanishing gradient"],
        "key_takeaways": ["Lan truyền ngược tính đạo hàm"],
    }
    q1 = fv.build_queries(lesson)
    q2 = fv.build_queries(lesson)
    assert q1 == q2
    assert set(q1) == {"vi", "en"}
    assert not q1["vi"].startswith("1.2")
    assert "Lan truyền ngược" in q1["vi"]
    assert "backpropagation" in q1["en"].lower()
    assert "chain rule" in q1["en"].lower()
    assert "neural network" in q1["en"].lower()

    pure_vi = {
        "title": "Chương 3: Hồi quy tuyến tính cơ bản",
        "summary": "Tìm hệ số đường thẳng tối ưu trong học máy.",
        "objectives": ["Hiểu hàm mất mát MSE"],
        "key_takeaways": ["Dự đoán giá trị liên tục"],
    }
    q_vi = fv.build_queries(pure_vi)
    assert "Hồi quy tuyến tính" in q_vi["vi"]
    assert "linear regression" in q_vi["en"].lower()
    assert q_vi["en"].isascii()


def test_query_building_handles_real_vietnamese_nfc_and_nfd_without_fragments():
    lesson_nfc = {
        "title": "1 Đại số tuyến tính cho học máy",
        "summary": "Bài học đi từ bảng dữ liệu tới vector, ma trận và ý nghĩa của từng phép tính. Các ví dụ tính tay và NumPy giúp nối kích thước, tích vô hướng, chuẩn, hạng và bộ giải hệ.",
        "objectives": [
            "Định nghĩa từng trục và dự đoán shape của phép tính.",
            "Tính tích vô hướng, nhân ma trận và các chuẩn bằng số nhỏ.",
            "Giải thích trị riêng, đổi cơ sở và xác định dương ở mức trực giác.",
        ],
        "key_takeaways": ["Hàng biểu thị mẫu, cột biểu thị đặc trưng."],
    }
    lesson_nfd = {
        "title": unicodedata.normalize("NFD", lesson_nfc["title"]),
        "summary": unicodedata.normalize("NFD", lesson_nfc["summary"]),
        "objectives": [unicodedata.normalize("NFD", o) for o in lesson_nfc["objectives"]],
        "key_takeaways": [unicodedata.normalize("NFD", k) for k in lesson_nfc["key_takeaways"]],
    }
    q_nfc = fv.build_queries(lesson_nfc)
    q_nfd = fv.build_queries(lesson_nfd)
    assert q_nfc == q_nfd
    assert q_nfc["vi"] == unicodedata.normalize("NFC", q_nfc["vi"])
    assert q_nfc["en"].isascii()
    assert "Đại số tuyến tính cho học máy" in q_nfc["vi"]
    assert "linear algebra" in q_nfc["en"].lower()
    assert "machine learning" in q_nfc["en"].lower()
    broken_fragments = {"nh", "ngh", "ng", "tr", "tuy", "cho", "gi", "ch", "ph", "bi", "su", "th"}
    vi_tokens = set(q_nfc["vi"].casefold().split())
    en_tokens = set(q_nfc["en"].casefold().split())
    assert not (vi_tokens & broken_fragments - {"cho"})
    assert not (en_tokens & broken_fragments)

    lesson_prob_nfd = {
        "title": unicodedata.normalize("NFD", "3 Xác suất và thống kê"),
        "summary": unicodedata.normalize("NFD", "Dùng bảng đếm để học xác suất có điều kiện và Bayes, rồi nối tới phân phối và cross-entropy."),
        "objectives": [unicodedata.normalize("NFD", "Phân biệt xác suất rời rạc với mật độ liên tục.")],
        "key_takeaways": [],
    }
    q_prob = fv.build_queries(lesson_prob_nfd)
    assert q_prob["vi"] == unicodedata.normalize("NFC", q_prob["vi"])
    assert "Xác suất và thống kê" in q_prob["vi"]
    assert not (set(q_prob["vi"].casefold().split()) & {"ph", "bi", "su", "th", "ng"})
    assert not (set(q_prob["en"].casefold().split()) & {"ph", "bi", "su", "th", "ng"})
    assert "probability" in q_prob["en"].lower()
    assert "statistics" in q_prob["en"].lower()


@pytest.mark.parametrize("raw,expected", [
    ("PT1M59S", 119),
    ("PT2M", 120),
    ("PT14M30S", 870),
    ("PT1H30M", 5400),
    ("PT1H30M1S", 5401),
    ("P1DT1M", 86460),
    ("PT0S", 0),
    ("invalid", None),
    ("", None),
])
def test_parse_iso_duration(raw, expected):
    assert fv.parse_iso_duration(raw) == expected


@pytest.mark.parametrize("overrides,expected_ok,expected_reason", [
    ({}, True, None),
    ({"duration": "PT2M"}, True, None),
    ({"duration": "PT1H30M"}, True, None),
    ({"embeddable": False}, False, "not_embeddable"),
    ({"privacy_status": "private"}, False, "not_public"),
    ({"privacy_status": "unlisted"}, False, "not_public"),
    ({"upload_status": "uploaded"}, False, "not_processed"),
    ({"upload_status": "rejected"}, False, "not_processed"),
    ({"live_broadcast": "live"}, False, "live_or_upcoming"),
    ({"live_broadcast": "upcoming"}, False, "live_or_upcoming"),
    ({"duration": "PT1M59S"}, False, "too_short"),
    ({"duration": "PT45S"}, False, "shorts"),
    ({"duration": "PT1H30M1S"}, False, "too_long"),
    ({"title": "Gradient Descent #shorts", "duration": "PT3M"}, False, "shorts"),
    ({"description": "Xem tại https://youtube.com/shorts/abc12345678", "duration": "PT3M"}, False, "shorts"),
    ({"duration": "bad"}, False, "missing_duration"),
])
def test_filtering_rules(overrides, expected_ok, expected_reason):
    item = make_video_item("vidValid001", **overrides)
    ok, reason = fv.evaluate_video_eligibility(item)
    assert ok is expected_ok
    assert reason == expected_reason


def test_ranking_weights_language_preference_and_no_view_count():
    assert round(sum(fv.WEIGHTS.values()), 6) == 1.0
    assert fv.WEIGHTS == {
        "semantic_relevance": 0.40,
        "topic_coverage": 0.25,
        "teaching_quality": 0.15,
        "language_match": 0.10,
        "source_reliability": 0.10,
    }

    lesson = {
        "id": uid("lesson-rank"),
        "title": "Gradient Descent và tối ưu hóa",
        "summary": "Thuật toán Gradient Descent cực tiểu hóa hàm mất mát bằng đạo hàm và learning rate.",
        "objectives": ["Hiểu đạo hàm trong Gradient Descent", "Chọn learning rate phù hợp"],
        "key_takeaways": ["Gradient Descent hội tụ khi learning rate hợp lý"],
    }
    vi_video = make_video_item(
        "vidLangVi01",
        title="Gradient Descent tutorial learning rate đạo hàm",
        description="Giải thích Gradient Descent, đạo hàm và learning rate.\n00:00 Intro\n04:00 Math",
        channel="AI Vietnam",
        language="vi",
        statistics={"viewCount": "50"},
    )
    en_video = make_video_item(
        "vidLangEn01",
        title="Gradient Descent tutorial learning rate đạo hàm",
        description="Giải thích Gradient Descent, đạo hàm và learning rate.\n00:00 Intro\n04:00 Math",
        channel="AI Vietnam",
        language="en",
        statistics={"viewCount": "99000000"},
    )
    en_low_views = make_video_item(
        "vidLangEn02",
        title="Gradient Descent tutorial learning rate đạo hàm",
        description="Giải thích Gradient Descent, đạo hàm và learning rate.\n00:00 Intro\n04:00 Math",
        channel="AI Vietnam",
        language="en",
        statistics={"viewCount": "1"},
    )
    irrelevant = make_video_item(
        "vidIrrel001",
        title="Daily cooking vlog pasta recipe",
        description="Cooking pasta at home today.",
        channel="Random Kitchen",
        language="en",
        duration="PT3M",
        statistics={"viewCount": "50000000"},
    )

    vi_scored = fv.score_candidate(lesson, vi_video, reference_year=2026)
    en_scored = fv.score_candidate(lesson, en_video, reference_year=2026)
    en_low_scored = fv.score_candidate(lesson, en_low_views, reference_year=2026)
    irrel_scored = fv.score_candidate(lesson, irrelevant, reference_year=2026)

    assert vi_scored["score"] > en_scored["score"]
    assert round(vi_scored["score"] - en_scored["score"], 4) == round(0.10 * (1.0 - 0.7), 4)
    assert en_scored["score"] == en_low_scored["score"]
    assert vi_scored["score"] > irrel_scored["score"]
    assert irrel_scored["score"] < fv.DEFAULT_MIN_SCORE


def test_gemini_judgement_prompt_temperature_and_caching(video_workspace):
    root, _, authored = video_workspace
    lesson = authored[0]
    calls = []

    def fake_requester(url, method="GET", headers=None, payload=None, **_kwargs):
        calls.append((url, method, headers, payload))
        return {
            "candidates": [{
                "content": {
                    "parts": [{
                        "text": json.dumps({
                            "semantic_relevance": 0.92,
                            "topic_coverage": 0.85,
                            "teaching_quality_hint": 0.88,
                            "reason_vi": "Tiêu đề và mô tả khớp trực tiếp với Gradient Descent và learning rate.",
                        })
                    }]
                }
            }]
        }

    judge = fv.GeminiJudge(
        api_key="GEMINI_FAKE_KEY_123",
        cache_dir=root / "data/videos/cache",
        requester=fake_requester,
    )
    video_item = make_video_item("vidGemini01")
    first = fv.score_candidate(lesson, video_item, gemini_judge=judge, reference_year=2026)
    second = fv.score_candidate(lesson, video_item, gemini_judge=judge, reference_year=2026)

    assert len(calls) == 1
    url, method, headers, payload = calls[0]
    assert method == "POST"
    assert "gemini-2.5-flash" in url
    assert "GEMINI_FAKE_KEY_123" not in url
    assert headers["x-goog-api-key"] == "GEMINI_FAKE_KEY_123"
    assert payload["generationConfig"]["temperature"] == 0
    assert payload["generationConfig"]["responseMimeType"] == "application/json"
    prompt_text = payload["contents"][0]["parts"][0]["text"]
    assert "CHƯA xem video" in prompt_text
    assert first["score"] == second["score"]
    assert first["reason"] == "Tiêu đề và mô tả khớp trực tiếp với Gradient Descent và learning rate."


def test_gemini_fallback_on_404_pacing_429_backoff_and_failure_warnings(video_workspace, monkeypatch, capsys):
    root, _, authored = video_workspace
    lesson = authored[0]
    secret = "GEMINI_SECRET_DO_NOT_LOG_777"
    seen_models = []
    sleeps = []
    monkeypatch.setattr(fv.time, "sleep", sleeps.append)
    clock = {"now": 100.0}
    monkeypatch.setattr(fv.time, "monotonic", lambda: clock["now"])

    state = {"attempts": 0}

    def fake_urlopen(request, timeout=30):
        state["attempts"] += 1
        url = request.full_url
        if "gemini-2.5-flash:" in url:
            seen_models.append("gemini-2.5-flash")
            err = json.dumps({"error": {"code": 404, "status": "NOT_FOUND", "message": f"Model retired {secret}"}}).encode("utf-8")
            raise HTTPError(url, 404, "Not Found", {}, BytesIO(err))
        seen_models.append("fallback")
        if state["attempts"] == 2:
            raise HTTPError(url, 429, "Too Many Requests", {"Retry-After": "7"}, BytesIO(b"{}"))
        payload = {
            "candidates": [{
                "content": {
                    "parts": [
                        {"thought": True, "text": "thinking"},
                        {"text": "```json\n" + json.dumps({
                            "semantic_relevance": 0.88,
                            "topic_coverage": 0.80,
                            "teaching_quality_hint": 0.85,
                            "reason_vi": "Tiêu đề và mô tả dạy trực tiếp Gradient Descent.",
                        }) + "\n```"},
                    ]
                }
            }]
        }
        return BytesIO(json.dumps(payload).encode("utf-8"))

    monkeypatch.setattr(fv, "urlopen", fake_urlopen)
    judge = fv.GeminiJudge(
        api_key=secret,
        cache_dir=root / "data/videos/cache",
        min_interval_seconds=6.0,
    )
    first = judge.judge(lesson, fv.extract_video_metadata(make_video_item("vidGemFB001")))
    assert first is not None
    assert first["semantic_relevance"] == 0.88
    assert judge.active_model == "gemini-3.5-flash-lite"
    assert judge.failures == 0
    assert 7.0 in sleeps

    clock["now"] = 102.0
    second = judge.judge(lesson, fv.extract_video_metadata(make_video_item("vidGemFB002")))
    assert second is not None
    assert any(abs(s - 4.0) < 0.01 for s in sleeps)

    def broken_urlopen(request, timeout=30):
        raise HTTPError(request.full_url, 400, f"Bad key {secret}", {}, BytesIO(secret.encode("utf-8")))

    monkeypatch.setattr(fv, "urlopen", broken_urlopen)
    failed = judge.judge(lesson, fv.extract_video_metadata(make_video_item("vidGemFail1")))
    assert failed is None
    assert judge.failures == 1
    captured = capsys.readouterr()
    assert "Warning:" in captured.err
    assert "vidGemFail1" in captured.err
    assert secret not in captured.err
    assert secret not in captured.out


def test_off_topic_videos_rejected_below_threshold_when_gemini_judges_low(video_workspace):
    root, _, _ = video_workspace
    details = {
        "vidOffNN001": make_video_item(
            "vidOffNN001",
            title="Tất tần tật về Neural Network trong 12 phút",
            description="Giải thích mạng nơ-ron sâu cho người mới.\n00:00 Giới thiệu\n04:00 Kiến trúc",
            channel="AI Vietnam",
            language="vi",
        ),
        "vidOffVDB02": make_video_item(
            "vidOffVDB02",
            title="Vector Database trong 6 phút",
            description="Cơ sở dữ liệu vector cho hệ thống tìm kiếm.\n00:00 Intro",
            channel="AI Vietnam",
            language="vi",
        ),
    }

    def fake_requester(url, method="GET", headers=None, payload=None, **_kwargs):
        parsed = urlparse(url)
        params = parse_qs(parsed.query)
        if parsed.path.endswith("/search"):
            return make_search_response(["vidOffNN001", "vidOffVDB02"])
        if parsed.path.endswith("/videos"):
            ids = params["id"][0].split(",")
            return {"items": [details[vid] for vid in ids if vid in details]}
        if "generativelanguage.googleapis.com" in parsed.netloc:
            return {
                "candidates": [{
                    "content": {
                        "parts": [{
                            "text": json.dumps({
                                "semantic_relevance": 0.2,
                                "topic_coverage": 0.1,
                                "teaching_quality_hint": 0.85,
                                "reason_vi": "Video nói về chủ đề khác, không dạy trực tiếp nội dung bài học.",
                            })
                        }]
                    }
                }]
            }
        raise AssertionError(url)

    catalog = fv.find_videos(
        root=root,
        module_number=1,
        lesson_slugs="gradient-descent",
        use_gemini=True,
        gemini_min_interval=0,
        requester=fake_requester,
        env={"YOUTUBE_API_KEY": "YT_OFF_KEY", "GEMINI_API_KEY": "GEM_OFF_KEY"},
    )
    entry = catalog["lessons"][0]
    assert entry["missing_video"] is True
    assert entry["videos"] == []
    assert catalog["gemini_calls_used"] == 2
    assert catalog["gemini_failures"] == 0


def test_primary_supplementary_selection_and_missing_video_case(video_workspace):
    root, _, _ = video_workspace
    details = {
        "vidGood0001": make_video_item(
            "vidGood0001",
            title="Bài giảng Gradient Descent và tối ưu hóa learning rate",
            description="Hướng dẫn Gradient Descent, đạo hàm, learning rate và vòng lặp cập nhật tham số.\n00:00 Mở đầu\n06:00 Ví dụ",
            channel="AI Vietnam",
            language="vi",
        ),
        "vidGood0002": make_video_item(
            "vidGood0002",
            title="Gradient Descent explained step by step with learning rate",
            description="Complete tutorial covering derivatives, gradient descent, loss minimization and convergence.\n00:00 Start\n05:00 Math",
            channel="StatQuest",
            language="en",
        ),
        "vidGood0003": make_video_item(
            "vidGood0003",
            title="Gradient Descent cơ bản trong học máy",
            description="Giải thích trực quan thuật toán Gradient Descent và chuẩn hóa dữ liệu giúp hội tụ nhanh.",
            channel="Machine Learning Cơ Bản",
            language="vi",
        ),
        "vidGood0004": make_video_item(
            "vidGood0004",
            title="Gradient Descent tutorial for beginners",
            description="Short overview of gradient descent optimization.",
            channel="Code Academy",
            language="en",
            duration="PT6M",
        ),
        "vidBad00001": make_video_item(
            "vidBad00001",
            title="Travel vlog Tokyo street food",
            description="Walking around Tokyo trying ramen.",
            channel="Traveler",
            language="en",
            duration="PT4M",
        ),
        "vidShort001": make_video_item(
            "vidShort001",
            title="Backpropagation #shorts",
            description="Quick clip",
            duration="PT3M",
        ),
    }

    def fake_requester(url, **_kwargs):
        parsed = urlparse(url)
        params = parse_qs(parsed.query)
        if parsed.path.endswith("/search"):
            q = params["q"][0].lower()
            if "gradient" in q:
                return make_search_response(["vidGood0001", "vidGood0002", "vidGood0003", "vidGood0004"])
            return make_search_response(["vidBad00001", "vidShort001"])
        if parsed.path.endswith("/videos"):
            ids = params["id"][0].split(",")
            return {"items": [details[vid] for vid in ids if vid in details]}
        raise AssertionError(f"Unexpected URL: {url}")

    catalog = fv.find_videos(
        root=root,
        module_number=1,
        use_gemini=False,
        requester=fake_requester,
        env={"YOUTUBE_API_KEY": "YT_TEST_KEY_ABC"},
    )
    by_slug = {entry["lesson_slug"]: entry for entry in catalog["lessons"]}
    gd = by_slug["gradient-descent"]
    assert gd["missing_video"] is False
    assert len(gd["videos"]) == 3
    assert [v["role"] for v in gd["videos"]] == ["primary", "supplementary", "supplementary"]
    assert gd["videos"][0]["score"] >= gd["videos"][1]["score"] >= gd["videos"][2]["score"]
    for video in gd["videos"]:
        assert video["status"] == "verified"
        assert video["verified_at"]
        assert video["url"] == f"https://www.youtube.com/watch?v={video['youtube_id']}"
        assert video["thumbnail_url"].startswith("https://")
        assert video["reason"]

    bp = by_slug["backpropagation"]
    assert bp["missing_video"] is True
    assert bp["videos"] == []

    report_text = (root / "docs/VIDEO_REPORT.md").read_text(encoding="utf-8")
    assert "backpropagation" in report_text
    assert bp["queries"]["vi"] in report_text
    assert bp["queries"]["en"] in report_text
    assert "Module 01" in report_text


def test_quota_max_search_calls_stop_and_resume_from_cache(video_workspace):
    root, _, _ = video_workspace
    search_calls = []
    video_calls = []
    details = {
        "vidResume01": make_video_item("vidResume01", title="Gradient Descent bài giảng đạo hàm learning rate"),
        "vidResume02": make_video_item("vidResume02", title="Lan truyền ngược Backpropagation mạng nơ-ron chain rule",
                                       description="Giải thích lan truyền ngược backpropagation và vanishing gradient.\n00:00 Intro"),
    }

    def fake_requester(url, **_kwargs):
        parsed = urlparse(url)
        params = parse_qs(parsed.query)
        if parsed.path.endswith("/search"):
            search_calls.append((params["relevanceLanguage"][0], params["q"][0]))
            if "descent" in params["q"][0].lower():
                return make_search_response(["vidResume01"])
            return make_search_response(["vidResume02"])
        if parsed.path.endswith("/videos"):
            ids = params["id"][0].split(",")
            video_calls.append(ids)
            return {"items": [details[vid] for vid in ids if vid in details]}
        raise AssertionError(url)

    first = fv.find_videos(
        root=root,
        module_number=1,
        max_search_calls=2,
        use_gemini=False,
        requester=fake_requester,
        env={"YOUTUBE_API_KEY": "YT_KEY_QUOTA"},
    )
    assert first["stopped_reason"] is not None
    assert first["search_calls_used"] == 2
    assert len(first["lessons"]) == 1
    assert first["lessons"][0]["lesson_slug"] == "gradient-descent"
    assert len(search_calls) == 2
    assert len(video_calls) == 1

    second = fv.find_videos(
        root=root,
        module_number=1,
        max_search_calls=2,
        use_gemini=False,
        requester=fake_requester,
        env={"YOUTUBE_API_KEY": "YT_KEY_QUOTA"},
    )
    assert second["stopped_reason"] is None
    assert second["search_calls_used"] == 2
    assert {l["lesson_slug"] for l in second["lessons"]} == {"gradient-descent", "backpropagation"}
    assert len(search_calls) == 4
    assert len(video_calls) == 2

    third = fv.find_videos(
        root=root,
        module_number=1,
        max_search_calls=0,
        use_gemini=False,
        requester=fake_requester,
        env={},
    )
    assert third["stopped_reason"] is None
    assert third["search_calls_used"] == 0
    assert len(search_calls) == 4
    assert len(video_calls) == 2


def test_quota_exceeded_403_stops_without_losing_progress_and_resumes(video_workspace, monkeypatch):
    root, _, _ = video_workspace
    details = {
        "vidQuota001": make_video_item("vidQuota001", title="Gradient Descent bài giảng tối ưu hóa learning rate"),
        "vidQuota002": make_video_item("vidQuota002", title="Backpropagation lan truyền ngược mạng nơ-ron chain rule",
                                       description="Giải thích backpropagation và vanishing gradient.\n00:00 Start"),
    }
    state = {"search_count": 0, "fail_on_third": True}

    def fake_urlopen(request, timeout=30):
        parsed = urlparse(request.full_url)
        params = parse_qs(parsed.query)
        if parsed.path.endswith("/search"):
            state["search_count"] += 1
            if state["fail_on_third"] and state["search_count"] == 3:
                payload = json.dumps({"error": {"code": 403, "errors": [{"reason": "quotaExceeded"}]}}).encode("utf-8")
                raise HTTPError(request.full_url, 403, "Forbidden", {}, BytesIO(payload))
            vid = "vidQuota001" if "gradient" in params["q"][0].lower() else "vidQuota002"
            return BytesIO(json.dumps(make_search_response([vid])).encode("utf-8"))
        if parsed.path.endswith("/videos"):
            ids = params["id"][0].split(",")
            return BytesIO(json.dumps({"items": [details[v] for v in ids if v in details]}).encode("utf-8"))
        raise AssertionError(request.full_url)

    monkeypatch.setattr(fv, "urlopen", fake_urlopen)

    first = fv.find_videos(
        root=root,
        module_number=1,
        use_gemini=False,
        env={"YOUTUBE_API_KEY": "YT_403_SECRET"},
    )
    assert first["stopped_reason"] and "quota" in first["stopped_reason"].lower()
    assert "YT_403_SECRET" not in first["stopped_reason"]
    assert [l["lesson_slug"] for l in first["lessons"]] == ["gradient-descent"]

    state["fail_on_third"] = False
    second = fv.find_videos(
        root=root,
        module_number=1,
        use_gemini=False,
        env={"YOUTUBE_API_KEY": "YT_403_SECRET"},
    )
    assert second["stopped_reason"] is None
    assert {l["lesson_slug"] for l in second["lessons"]} == {"gradient-descent", "backpropagation"}
    assert second["search_calls_used"] == 2


def test_videos_list_batches_50_and_retries_transient_errors(video_workspace, monkeypatch):
    root, _, _ = video_workspace
    ids = [f"vidBatch{i:03d}" for i in range(55)]
    requested_batches = []
    attempts = {"count": 0}

    def fake_urlopen(request, timeout=30):
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise HTTPError(request.full_url, 503, "Service Unavailable", {}, BytesIO(b"{}"))
        if attempts["count"] == 2:
            raise TimeoutError("timed out")
        params = parse_qs(urlparse(request.full_url).query)
        batch = params["id"][0].split(",")
        requested_batches.append(batch)
        return BytesIO(json.dumps({"items": [make_video_item(vid) for vid in batch]}).encode("utf-8"))

    monkeypatch.setattr(fv, "urlopen", fake_urlopen)
    client = fv.YouTubeClient(api_key="YT_RETRY_KEY", cache_dir=root / "data/videos/cache")
    result = client.fetch_videos(ids)
    assert len(result) == 55
    assert [len(batch) for batch in requested_batches] == [50, 5]
    assert attempts["count"] == 4


def test_validate_videos_marks_unavailable_and_respects_dry_run(video_workspace, monkeypatch, capsys):
    root, manifest, _ = video_workspace
    lesson_id = manifest["lessons"][0]["id"]
    initial_catalog = {
        "version": 1,
        "generated_at": "2026-12-10T00:00:00Z",
        "lessons": [{
            "lesson_id": lesson_id,
            "module_position": 1,
            "module_slug": "module-01",
            "module_title": "Toán và Học sâu",
            "lesson_position": 1,
            "lesson_slug": "gradient-descent",
            "lesson_title": "Gradient Descent",
            "queries": {"vi": "q vi", "en": "q en"},
            "missing_video": False,
            "videos": [
                {
                    "youtube_id": "vidOk000001",
                    "url": "https://www.youtube.com/watch?v=vidOk000001",
                    "title": "Good video",
                    "channel": "AI Vietnam",
                    "thumbnail_url": "https://i.ytimg.com/vi/vidOk000001/hqdefault.jpg",
                    "duration_seconds": 600,
                    "language": "vi",
                    "published_at": "2025-01-01T00:00:00Z",
                    "score": 0.9,
                    "reason": "Phù hợp",
                    "role": "primary",
                    "status": "verified",
                    "verified_at": "2026-12-10T00:00:00Z",
                },
                {
                    "youtube_id": "vidDel00002",
                    "url": "https://www.youtube.com/watch?v=vidDel00002",
                    "title": "Deleted video",
                    "channel": "Ch",
                    "thumbnail_url": "https://i.ytimg.com/vi/vidDel00002/hqdefault.jpg",
                    "duration_seconds": 500,
                    "language": "vi",
                    "published_at": "2025-01-01T00:00:00Z",
                    "score": 0.7,
                    "reason": "Bổ sung",
                    "role": "supplementary",
                    "status": "verified",
                    "verified_at": "2026-12-10T00:00:00Z",
                },
                {
                    "youtube_id": "vidPriv0003",
                    "url": "https://www.youtube.com/watch?v=vidPriv0003",
                    "title": "Private video",
                    "channel": "Ch",
                    "thumbnail_url": "https://i.ytimg.com/vi/vidPriv0003/hqdefault.jpg",
                    "duration_seconds": 500,
                    "language": "en",
                    "published_at": "2025-01-01T00:00:00Z",
                    "score": 0.65,
                    "reason": "Bổ sung",
                    "role": "supplementary",
                    "status": "verified",
                    "verified_at": "2026-12-10T00:00:00Z",
                },
                {
                    "youtube_id": "vidNoEmb004",
                    "url": "https://www.youtube.com/watch?v=vidNoEmb004",
                    "title": "No embed video",
                    "channel": "Ch",
                    "thumbnail_url": "https://i.ytimg.com/vi/vidNoEmb004/hqdefault.jpg",
                    "duration_seconds": 500,
                    "language": "en",
                    "published_at": "2025-01-01T00:00:00Z",
                    "score": 0.6,
                    "reason": "Bổ sung",
                    "role": "supplementary",
                    "status": "unverified",
                    "verified_at": None,
                },
            ],
        }],
    }
    videos_file = root / "data/processed/videos.json"
    videos_file.write_text(json.dumps(initial_catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    before_text = videos_file.read_text(encoding="utf-8")

    def fake_requester(url, **_kwargs):
        return {
            "items": [
                make_video_item("vidOk000001", embeddable=True, privacy_status="public", upload_status="processed"),
                make_video_item("vidPriv0003", embeddable=True, privacy_status="private", upload_status="processed"),
                make_video_item("vidNoEmb004", embeddable=False, privacy_status="public", upload_status="processed"),
            ]
        }

    dry = vv.validate_videos(
        root=root,
        write=False,
        requester=fake_requester,
        env={"YOUTUBE_API_KEY": "YT_VAL_KEY"},
        checked_at="2026-12-15T12:00:00Z",
    )
    assert dry["mode"] == "dry_run"
    assert dry["verified"] == 1
    assert dry["unavailable"] == 3
    assert dry["refreshed"] == 1
    assert len(dry["changes"]) == 3
    assert videos_file.read_text(encoding="utf-8") == before_text

    monkeypatch.setattr(vv, "http_json_request", fake_requester)
    monkeypatch.setenv("YOUTUBE_API_KEY", "YT_VAL_KEY")
    monkeypatch.setattr(sys, "argv", ["validate_videos.py", "--root", str(root)])
    assert vv.main() == 0
    default_stdout = capsys.readouterr().out
    assert "DRY RUN:" in default_stdout
    assert videos_file.read_text(encoding="utf-8") == before_text

    monkeypatch.setattr(sys, "argv", ["validate_videos.py", "--root", str(root), "--write"])
    assert vv.main() == 0
    stdout = capsys.readouterr().out
    assert "WRITE:" in stdout
    assert "YT_VAL_KEY" not in stdout

    saved = json.loads(videos_file.read_text(encoding="utf-8"))
    by_id = {v["youtube_id"]: v for v in saved["lessons"][0]["videos"]}
    assert by_id["vidOk000001"]["status"] == "verified"
    assert by_id["vidOk000001"]["verified_at"] != "2026-12-10T00:00:00Z"
    for bad_id in ("vidDel00002", "vidPriv0003", "vidNoEmb004"):
        assert by_id[bad_id]["status"] == "unavailable"
        assert by_id[bad_id]["verified_at"] is None


def test_validate_videos_batches_50_and_updates_shared_entries(video_workspace):
    root, manifest, _ = video_workspace
    l1, l2 = manifest["lessons"][0]["id"], manifest["lessons"][1]["id"]
    ids = [f"vidValB{i:04d}" for i in range(52)]
    catalog = {
        "version": 1,
        "generated_at": "2026-12-10T00:00:00Z",
        "lessons": [
            {
                "lesson_id": l1,
                "videos": [
                    {
                        "youtube_id": vid,
                        "title": f"Video {vid}",
                        "status": "verified",
                        "verified_at": "2026-12-10T00:00:00Z",
                        "role": "primary" if idx == 0 else "supplementary",
                    }
                    for idx, vid in enumerate(ids)
                ],
            },
            {
                "lesson_id": l2,
                "videos": [
                    {
                        "youtube_id": ids[0],
                        "title": f"Video {ids[0]}",
                        "status": "verified",
                        "verified_at": "2026-12-10T00:00:00Z",
                        "role": "primary",
                    },
                ],
            },
        ],
    }
    videos_file = root / "data/processed/videos.json"
    videos_file.write_text(json.dumps(catalog, ensure_ascii=False), encoding="utf-8")
    batches = []

    def fake_requester(url, **_kwargs):
        batch = parse_qs(urlparse(url).query)["id"][0].split(",")
        batches.append(batch)
        return {"items": [make_video_item(vid) for vid in batch if vid != ids[0]]}

    report = vv.validate_videos(
        root=root,
        write=True,
        requester=fake_requester,
        env={"YOUTUBE_API_KEY": "YT_BATCH_VAL"},
        checked_at="2026-12-15T15:00:00Z",
    )
    assert [len(b) for b in batches] == [50, 2]
    assert report["api_calls"] == 2
    assert report["unique_videos"] == 52
    saved = json.loads(videos_file.read_text(encoding="utf-8"))
    assert saved["lessons"][0]["videos"][0]["status"] == "unavailable"
    assert saved["lessons"][1]["videos"][0]["status"] == "unavailable"
    assert saved["lessons"][0]["videos"][1]["verified_at"] == "2026-12-15T15:00:00Z"


def test_sync_mapping_includes_videos_only_when_file_exists_and_enforces_rules(video_workspace, monkeypatch):
    root, manifest, authored = video_workspace
    snapshot_without = root / "data/snapshot_no_videos.json"
    monkeypatch.setattr(sys, "argv", [
        "sync_to_supabase.py", "--root", str(root), "--dry-run", "--write-snapshot", str(snapshot_without),
    ])
    assert sync.main() == 0
    without_data = json.loads(snapshot_without.read_text(encoding="utf-8"))
    assert without_data["videos"] == []
    assert without_data["lesson_videos"] == []

    l1, l2 = manifest["lessons"][0]["id"], manifest["lessons"][1]["id"]
    shared_yt = "vidShare001"
    supp_yt = "vidSupp0002"
    catalog = {
        "version": 1,
        "generated_at": "2026-12-15T12:00:00Z",
        "lessons": [
            {
                "lesson_id": l1,
                "videos": [
                    {
                        "youtube_id": shared_yt,
                        "url": f"https://www.youtube.com/watch?v={shared_yt}",
                        "title": "Shared Video",
                        "channel": "AI Vietnam",
                        "thumbnail_url": f"https://i.ytimg.com/vi/{shared_yt}/hqdefault.jpg",
                        "duration_seconds": 900,
                        "language": "vi",
                        "published_at": "2025-01-01T00:00:00Z",
                        "score": 0.91,
                        "reason": "Video chính bám sát nội dung.",
                        "role": "primary",
                        "status": "verified",
                        "verified_at": "2026-12-15T12:00:00Z",
                    },
                    {
                        "youtube_id": supp_yt,
                        "url": f"https://www.youtube.com/watch?v={supp_yt}",
                        "title": "Extra Video",
                        "channel": "StatQuest",
                        "thumbnail_url": f"https://i.ytimg.com/vi/{supp_yt}/hqdefault.jpg",
                        "duration_seconds": 600,
                        "language": "en",
                        "published_at": "2024-01-01T00:00:00Z",
                        "score": 0.78,
                        "reason": "Video bổ sung tiếng Anh.",
                        "role": "supplementary",
                        "status": "verified",
                        "verified_at": "2026-12-15T12:00:00Z",
                    },
                ],
            },
            {
                "lesson_id": l2,
                "videos": [
                    {
                        "youtube_id": shared_yt,
                        "url": f"https://www.youtube.com/watch?v={shared_yt}",
                        "title": "Shared Video",
                        "channel": "AI Vietnam",
                        "thumbnail_url": f"https://i.ytimg.com/vi/{shared_yt}/hqdefault.jpg",
                        "duration_seconds": 900,
                        "language": "vi",
                        "published_at": "2025-01-01T00:00:00Z",
                        "score": 0.85,
                        "reason": "Dùng chung cho bài 2.",
                        "role": "primary",
                        "status": "verified",
                        "verified_at": "2026-12-15T12:00:00Z",
                    },
                ],
            },
        ],
    }
    (root / "data/processed/videos.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")

    snapshot_with = root / "data/snapshot_with_videos.json"
    monkeypatch.setattr(sys, "argv", [
        "sync_to_supabase.py", "--root", str(root), "--dry-run", "--write-snapshot", str(snapshot_with),
    ])
    assert sync.main() == 0
    with_data = json.loads(snapshot_with.read_text(encoding="utf-8"))
    assert len(with_data["videos"]) == 2
    assert len(with_data["lesson_videos"]) == 3
    by_yt = {row["youtube_id"]: row for row in with_data["videos"]}
    assert by_yt[shared_yt]["id"] == sync.stable_video_id(shared_yt)
    assert by_yt[supp_yt]["id"] == sync.stable_video_id(supp_yt)
    assert set(by_yt[shared_yt]) == set(sync.COLUMNS["videos"].split())
    assert all(set(row) == set(sync.COLUMNS["lesson_videos"].split()) for row in with_data["lesson_videos"])

    duplicate_primary = deepcopy(catalog)
    duplicate_primary["lessons"][0]["videos"][1]["role"] = "primary"
    with pytest.raises(ValueError, match="Multiple primary"):
        sync.build_mapping(manifest, authored, duplicate_primary)

    missing_verified_at = deepcopy(catalog)
    missing_verified_at["lessons"][0]["videos"][0]["verified_at"] = None
    with pytest.raises(ValueError, match="verified_at"):
        sync.build_mapping(manifest, authored, missing_verified_at)

    mapping_swap = sync.build_mapping(manifest, authored, catalog)
    existing_conflict = {
        "lesson_videos": [{
            "lesson_id": l1,
            "video_id": sync.stable_video_id("vidOldPrim1"),
            "role": "primary",
            "score": 0.8,
            "reason": "Cũ",
        }]
    }
    with pytest.raises(ValueError, match="Multiple primary"):
        sync.plan_sync(mapping_swap, existing_conflict)

    swapped = deepcopy(catalog)
    swapped["lessons"][0]["videos"][0]["role"] = "supplementary"
    swapped["lessons"][0]["videos"][1]["role"] = "primary"
    swap_mapping = sync.build_mapping(manifest, authored, swapped)
    swap_plan = sync.plan_sync(swap_mapping, deepcopy(mapping_swap))
    client = sync.SupabaseRest("https://project.invalid", "placeholder")
    sent_roles = []
    monkeypatch.setattr(client, "request", lambda table, query, method, rows, headers: sent_roles.extend(r["role"] for r in rows))
    client.apply({"lesson_videos": swap_plan["lesson_videos"]})
    assert sent_roles == ["supplementary", "primary"]


def test_no_api_key_values_leak_anywhere(video_workspace, monkeypatch, capsys):
    root, _, _ = video_workspace
    yt_secret = "YT_SUPER_SECRET_TOKEN_987654"
    gemini_secret = "GEMINI_SUPER_SECRET_TOKEN_123456"
    (root / ".env").write_text(
        f"YOUTUBE_API_KEY={yt_secret}\nGEMINI_API_KEY={gemini_secret}\n",
        encoding="utf-8",
    )

    def fake_urlopen(request, timeout=30):
        parsed = urlparse(request.full_url)
        if parsed.path.endswith("/search"):
            return BytesIO(json.dumps(make_search_response(["vidSec00001"])).encode("utf-8"))
        if parsed.path.endswith("/videos"):
            return BytesIO(json.dumps({"items": [make_video_item("vidSec00001")]}).encode("utf-8"))
        if "generativelanguage.googleapis.com" in parsed.netloc:
            payload = {
                "candidates": [{
                    "content": {
                        "parts": [{
                            "text": json.dumps({
                                "semantic_relevance": 0.9,
                                "topic_coverage": 0.85,
                                "teaching_quality_hint": 0.8,
                                "reason_vi": "Phù hợp tốt với chủ đề bài học.",
                            })
                        }]
                    }
                }]
            }
            return BytesIO(json.dumps(payload).encode("utf-8"))
        raise AssertionError(request.full_url)

    monkeypatch.setattr(fv, "urlopen", fake_urlopen)
    monkeypatch.setattr(sys, "argv", ["find_videos.py", "--root", str(root), "--module", "1", "--lessons", "gradient-descent"])
    assert fv.main() == 0
    out_find = capsys.readouterr()

    monkeypatch.setattr(sys, "argv", ["validate_videos.py", "--root", str(root), "--dry-run"])
    assert vv.main() == 0
    out_val = capsys.readouterr()

    for stream in (out_find.out, out_find.err, out_val.out, out_val.err):
        assert yt_secret not in stream
        assert gemini_secret not in stream

    for path in [
        root / "data/processed/videos.json",
        root / "docs/VIDEO_REPORT.md",
        *(root / "data/videos/cache").rglob("*.json"),
    ]:
        content = path.read_text(encoding="utf-8")
        assert yt_secret not in content
        assert gemini_secret not in content

    def failing_urlopen(request, timeout=30):
        raise HTTPError(request.full_url, 500, f"Server error with {yt_secret}", {}, BytesIO(yt_secret.encode("utf-8")))

    monkeypatch.setattr(fv, "urlopen", failing_urlopen)
    with pytest.raises(fv.ApiRequestError) as exc_info:
        fv.http_json_request(
            f"https://www.googleapis.com/youtube/v3/videos?id=abc&key={yt_secret}",
            secrets=(yt_secret,),
        )
    assert yt_secret not in str(exc_info.value)
