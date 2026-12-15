# Trạng thái thực hiện

Cập nhật **16/12/2026**, theo trạng thái vận hành và kết quả chạy thật do chủ sở hữu xác nhận, đối chiếu mã nguồn/migrations. Đây là trạng thái dự án đã tích hợp, không còn giới hạn ở nhánh ops/docs cũ.

| Hạng mục | Trạng thái | Bằng chứng / phần còn lại |
| --- | --- | --- |
| Frontend cloud | Đã triển khai | Vercel, root `frontend`, preset Vite, SPA rewrites; repo công khai `VanQuyen11/du-an-hoc-ai`, nhánh `master`, tự redeploy khi push |
| Backend | Đã triển khai | Supabase Postgres + Auth; migrations 0001–0008 đã áp dụng trên database thật |
| Đăng ký bằng mã mời | Đã triển khai | Function `invite-user`, claim phía server, mã có hạn và thu hồi được; admin quản lý lời mời |
| Nội dung và đồng bộ | Đã đồng bộ | `sync_to_supabase.py --apply`: 180 bài v3, 180 quiz, 1.776 câu hỏi, 5.813 lựa chọn, 1.788 flashcard; số lượng không tự chứng minh độ phủ toàn bộ nguồn |
| Dashboard, khóa học, lộ trình, thống kê | Đã có | Các trang và truy vấn dữ liệu người học |
| Workspace và ôn tập | Đã có | Markdown + KaTeX, quiz chấm tại DB, flashcard lật 3D/SRS, ghi chú timestamp, YouTube, tiến độ, AI tutor và thảo luận |
| Tìm kiếm toàn cục | Đã triển khai | Migration 0005: `search_all`, FTS/trigram bỏ dấu, Ctrl+K; độc lập với index vector của tutor |
| Admin và khóa tài khoản | Đã triển khai | Tổng quan, lời mời, users, lessons, videos/reports, groups, AI settings; `admin-users` dùng GoTrue ban + `locked_at`, RLS kiểm tra `is_active()` |
| Nhóm học | Đã triển khai | Migration 0006; tạo/tham gia bằng mã, thành viên, thảo luận/trả lời/chọn đáp án, chia sẻ ghi chú, mục tiêu; tiến độ chia sẻ theo opt-in |
| AI tutor | Đã triển khai | Migration 0007 và function `ai-tutor`; Gemini `gemini-3.5-flash`, HTTP 503 thì retry một lần rồi fallback `gemini-3.5-flash-lite`; quota và citation `[S#]` |
| Index phục vụ tutor | Đang chạy | `build_search_index.py --apply`, 1.686 chunks, embedding `gemini-embedding-001` 768 chiều; khoảng 10 request/phút ở hạn mức đang dùng, có cache/chạy tiếp, có thể quá một ngày |
| Tìm video tự động | Đang chạy toàn khóa | YouTube Data API + Gemini đánh giá liên quan; `data/processed/videos.json` → sync; khoảng 95 search/ngày nên cần nhiều ngày |
| Video đã duyệt | Thử nghiệm | Chỉ học phần 1, bài 1–3: 9 video; chưa xác nhận video cho toàn bộ 180 bài |
| Báo cáo video lỗi | Đã triển khai | Migration 0008, gửi báo cáo từ player và xử lý trong admin |
| Tài liệu gốc | Giữ tại máy | Không upload RAR/PDF; chỉ đồng bộ bài biên tập và tên tài liệu/trang tham chiếu; chưa có trình đọc PDF gốc trong ứng dụng |
| Backup/restore và Windows scripts | Đã có công cụ | `backup_data.py`, `restore_data.py`, `setup.ps1`, `start.ps1`, `stop.ps1`, `Start.bat`; backup JSON chưa bao phủ mọi bảng mới và chưa xác nhận khôi phục cloud đầy đủ |
| Kiểm thử | Có kết quả chạy thật | pytest 274; Vitest 157/31 files; node functions 19 + 34 + 14; SQL các vòng và live smoke 21/21 đều pass; chi tiết trong TEST_REPORT |
| Redesign và E2E | Đang chờ | Giao diện đang thiết kế lại ở nhánh khác; Playwright có 19 test/4 file, trạng thái **pending re-run after the redesign** |

Spec yêu cầu README, DEPLOYMENT và các báo cáo kiến trúc, dữ liệu, inventory, cấu trúc khóa học, coverage, video, storage, database, bảo mật, kiểm thử, trạng thái và giới hạn. Các báo cáo dữ liệu/coverage được pipeline sinh tại máy và Git bỏ qua; không công bố nội dung riêng để bổ sung checkout. Repo công khai là quyết định của chủ sở hữu, thay yêu cầu repo riêng tư trong spec.

Các yêu cầu mở rộng như Study Planner đầy đủ, leaderboard, quiz challenge và đề xuất cá nhân hóa nâng cao chưa được xác nhận hoàn thành. Xem [TEST_REPORT.md](TEST_REPORT.md) và [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) trước khi đánh giá nghiệm thu toàn bộ spec.
