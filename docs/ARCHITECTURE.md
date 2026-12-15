# Kiến trúc AI Study Hub

Cập nhật **16/12/2026**. Frontend đã chạy trên Vercel; backend dùng Supabase Postgres, Auth và ba Edge Functions. Migrations 0001–0008 đã áp dụng trên database thật.

## Thành phần

| Thành phần | Nơi chạy | Trách nhiệm |
| --- | --- | --- |
| Python pipeline, authoring, validator | Máy chủ sở hữu | Giải nén có kiểm soát, băm chống trùng, trích xuất, biên tập và kiểm tra nguồn/trang, quiz, flashcard, ví dụ |
| Sync, index, video finder, backup/restore | Máy chủ sở hữu | Đồng bộ nội dung; embedding chunks; tìm video; xuất/khôi phục JSON theo danh sách bảng cho phép |
| React 19 + Vite + TypeScript + Tailwind | Trình duyệt, build trên Vercel | Auth, dashboard, khóa học/lộ trình, workspace, ôn SRS, thống kê, search, nhóm và admin |
| Supabase Auth | Supabase | Tài khoản, phiên, JWT và GoTrue ban |
| PostgreSQL + REST/RPC | Supabase | Nội dung, dữ liệu cá nhân/nhóm, RLS, chấm quiz, SRS, search và quota AI |
| `invite-user` | Supabase Edge Functions | Kiểm tra/claim mã mời và tạo tài khoản qua Auth Admin |
| `admin-users` | Supabase Edge Functions | Xác minh JWT/quyền admin, khóa/mở khóa học viên qua GoTrue và `profiles.locked_at` |
| `ai-tutor` | Supabase Edge Functions | Xác minh JWT, giữ quota, truy xuất ngữ cảnh, gọi Gemini, kiểm tra citation, lưu hội thoại |
| Bucket `documents` private | Supabase Storage | Có policy cho đối tượng shareable; quy trình hiện hành không upload tài liệu gốc |

Vercel dùng root `frontend`, preset Vite và rewrites trong `frontend/vercel.json`. Dự án kết nối repo công khai `VanQuyen11/du-an-hoc-ai`, nhánh `master`; mỗi push lên nhánh này redeploy. Vercel chỉ có `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` (publishable key).

## Luồng nội dung

```mermaid
flowchart LR
  A[Tài liệu gốc tại máy] --> B[Pipeline và bản thảo riêng]
  B --> C[Authoring và validator]
  C --> D[Bài giảng, quiz, flashcard có nguồn/trang]
  D --> E[Sync REST]
  E --> F[Supabase Postgres]
  D --> G[Embedding chunks có cache]
  G --> F
  D --> H[YouTube Data API và Gemini đánh giá]
  H --> I[videos.json riêng tại máy]
  I --> E
  F --> J[Frontend trên Vercel]
```

Pipeline dùng UUID ổn định và SHA-256. Bản trích xuất thô chỉ phục vụ biên tập tại máy; `author_content.py` nhận bản thảo đã chuẩn bị, không tự viết toàn bộ khóa học. Sync upsert 11 bảng nội dung, không xóa hàng hay hoạt động học cá nhân; bài chưa biên tập chỉ gửi khung định danh. Mỗi request ghi riêng, không có transaction chung xuyên tất cả bảng.

Đã sync 180 bài v3, 180 quiz, 1.776 câu hỏi, 5.813 lựa chọn và 1.788 flashcard. RAR/PDF gốc không upload; `documents` chỉ có metadata và `shareable=false`, nguồn bài hiện tên tài liệu và trang. Chưa có trình đọc PDF gốc qua ứng dụng.

## Database và luồng học

| Migration | Phạm vi |
| --- | --- |
| 0001–0004 | Schema/RLS/Storage ban đầu, invitation claim, shareable documents, quiz/flashcard/notes và RPC chấm điểm/ôn tập |
| 0005 | Search FTS/trigram, `search_all`, admin RPCs, `locked_at`, `is_active()` |
| 0006 | Nhóm, thành viên, threads/comments, ghi chú chia sẻ và mục tiêu |
| 0007 | pgvector `lesson_chunks`, `ai_settings`, `ai_usage`, `ai_requests`, `ai_messages`; truy xuất và quota |
| 0008 | `video_reports`, quyền gửi/đọc/xử lý báo cáo |

Trình duyệt dùng publishable key để khởi tạo Supabase client, JWT để xác định tài khoản; REST/RPC chịu RLS và quyền cột. `submit_quiz_attempt` chấm tại DB, `review_flashcard` cập nhật SRS và `get_review_queue` lấy thẻ đến hạn. Notes/progress/history là dữ liệu cá nhân. Nhóm chỉ chia sẻ ghi chú được chủ ghi chú chọn; tiến độ mục tiêu chỉ hiện khi người học bật `progress_shared`. Admin có quyền kiểm duyệt thảo luận.

`search_all` chạy với quyền người gọi, tìm bài, học phần, khóa học, metadata tài liệu/video, ghi chú của mình và flashcard được phép đọc. FTS kết hợp trigram và `unaccent` phục vụ Ctrl+K/tìm không dấu; không cần đợi index vector hoàn tất.

Đăng ký đi qua `invite-user`: băm mã → claim trong DB → tạo Auth user → finish claim. Trigger luôn tạo profile `student`. Auth và DB không cùng một transaction; timeout có thể giữ mã đã claim để quản trị đối chiếu. `admin-users` ghi `locked_at` trước khi ban khi khóa; mở ban trước khi xóa `locked_at` khi mở khóa. Policy `is_active()` chặn truy cập bằng JWT cũ của tài khoản bị khóa.

Video player dùng YouTube IFrame API, lưu mốc xem, có tốc độ/phụ đề và gửi báo cáo. `video_reports` gắn video với bài học; admin xử lý hoặc cập nhật video trong tab Video. Finder có cache `data/videos/cache/`, xuất `data/processed/videos.json` rồi sync. Chỉ thử nghiệm học phần 1, bài 1–3 (9 video) đã duyệt; tìm toàn khóa đang tiếp tục với khoảng 95 search/ngày.

## AI tutor và index

`build_search_index.py --apply` lấy bài đã biên tập, chia chunks, tạo embedding `gemini-embedding-001` 768 chiều và thay index nguyên tử theo từng bài qua RPC. Cache nằm tại `data/search_index/cache/`. Mục tiêu hiện tại là 1.686 chunks; đang chạy, khoảng 10 request/phút, có thể kéo dài hơn một ngày. Sửa `lessons.content_md` sẽ xóa chunks cũ; cần đồng bộ bản biên tập và chạy lại index.

Tutor tạo embedding câu hỏi, truy xuất hybrid FTS/vector theo thứ tự bài hiện tại → học phần → khóa học, rồi gọi `gemini-3.5-flash`. Khi generation trả HTTP 503, hàm retry một lần; nếu vẫn 503 thì dùng `gemini-3.5-flash-lite`. Câu trả lời tách “Theo tài liệu” và “Kiến thức bổ sung”, lọc citation `[S#]` theo nguồn server đã cung cấp. Không đủ nguồn thì nói chưa đủ tài liệu. Kiểm soát nguồn không bảo đảm mọi kết luận của model đều đúng.

Quota ngày theo người/toàn hệ thống và giới hạn request đồng thời được giữ trong DB; history/usage chỉ chủ tài khoản đọc. `GEMINI_API_KEY` là Supabase function secret, không vào frontend/Vercel. Khi AI lỗi, thiếu key hoặc hết quota, người học vẫn dùng bài, quiz, thẻ và notes. Chưa có streaming; model tutor đang đặt trong mã function, còn admin chỉnh bật/tắt và giới hạn sử dụng.

## Vận hành tại máy

`setup.ps1`, `start.ps1`, `stop.ps1`, `Start.bat` phục vụ phát triển Windows; Vite tại loopback không phải production hosting. `data/`, tài liệu gốc, nội dung đã sinh, secrets và `.run/` được Git bỏ qua.

Backup/restore dùng danh sách bảng/cột đóng; bản JSON không phải backup toàn bộ Supabase và chưa gồm nhóm, AI, video reports hoặc trạng thái khóa tài khoản. Xem [DEPLOYMENT.md](../DEPLOYMENT.md), [giới hạn](KNOWN_LIMITATIONS.md) và [bảo mật](SECURITY_REPORT.md).
