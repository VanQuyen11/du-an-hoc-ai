# AI Study Hub

AI Study Hub là ứng dụng web học AI bằng tiếng Việt, đã triển khai frontend trên Vercel và backend trên Supabase (Postgres, Auth, Edge Functions). Chủ sở hữu xử lý tài liệu tại máy, biên tập bài học có tên tài liệu và trang tham chiếu, rồi đồng bộ nội dung giảng dạy lên Supabase.

Kho GitHub `VanQuyen11/du-an-hoc-ai` công khai theo quyết định của chủ sở hữu, thay cho yêu cầu repo riêng tư trong spec. Không đưa secrets, `data/`, tài liệu gốc RAR/PDF, bản thảo hay nội dung bài học/quiz/flashcard đã sinh vào Git. Bản gốc chỉ đọc tại máy chủ sở hữu, không upload cloud hoặc phát cho người học. Sync đặt `shareable=false` và không tải tệp lên Storage.

## Chức năng và trạng thái

- Đăng nhập/đăng ký bằng mã mời được kiểm tra phía server.
- Dashboard, khóa học, lộ trình và thống kê học tập.
- Workspace với Markdown + KaTeX, quiz chấm tại database, flashcard lật 3D, ghi chú timestamp, tiến độ và Pomodoro; hàng đợi ôn SRS.
- YouTube player có tốc độ, phụ đề khi video hỗ trợ và báo cáo video lỗi; AI tutor có citation `[S#]`; thảo luận nhóm ngay trong bài học.
- Tìm kiếm toàn cục Ctrl+K, hỗ trợ từ khóa không dấu.
- Nhóm học: tạo/tham gia bằng mã, thành viên, thảo luận, trả lời/chọn đáp án, chia sẻ ghi chú và mục tiêu chung.
- Admin: tổng quan, lời mời, khóa/mở khóa người dùng, bài học, video/báo cáo lỗi, nhóm và cấu hình AI.
- Pipeline cục bộ, validator, sync, backup/restore và scripts Windows.

Trạng thái đã xác minh ngày **16/12/2026**: migrations 0001–0008 đã áp dụng; ba functions `invite-user`, `admin-users`, `ai-tutor` đã deploy. Đã đồng bộ **180 bài học v3, 180 quiz, 1.776 câu hỏi, 5.813 lựa chọn và 1.788 flashcard** bằng `sync_to_supabase.py --apply`.

Chỉ mục AI đang xây cho **1.686 chunks**, có cache để chạy tiếp khi chạm quota. Video mới duyệt thử học phần 1, bài 1–3 (**9 video**); lượt tìm toàn khóa đang chạy và cần nhiều ngày. Thiết kế lại giao diện đang thực hiện ở nhánh khác; E2E **pending re-run after the redesign**. Xem [trạng thái](docs/IMPLEMENTATION_STATUS.md) và [kiểm thử](docs/TEST_REPORT.md).

## Chạy trên Windows

1. Cài Python 3.12 trở lên và Node.js 20 trở lên tương thích dependencies. Mở thư mục dự án trong PowerShell.
2. Chạy:

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
   ```

   Script tạo `.venv`, cài gói Python, chạy `npm ci` trong `frontend/` và tạo `frontend/.env.local` nếu chưa có. Cấu hình hiện có được giữ nguyên. Lần đầu cần mạng và có thể tải nhiều gói lớn, gồm PyTorch.
3. Cấu hình Supabase theo [DEPLOYMENT.md](DEPLOYMENT.md). Điền `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` vào `frontend/.env.local`; biến thứ hai nhận publishable key công khai dù vẫn giữ tên `ANON_KEY`. Không dùng service role ở giao diện.
4. Nhấp đúp `Start.bat` hoặc chạy `start.ps1`. Vite chạy nền tại `http://127.0.0.1:5173/`; trình duyệt mở khi server sẵn sàng. Đăng nhập hoặc dùng mã mời do admin cấp.
5. Dừng bằng:

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\stop.ps1
   ```

`start.ps1` lưu nhận dạng tiến trình trong `.run/dev-server.json`, từ chối mở phiên thứ hai; log ở `.run/`. Có thể chọn cổng bằng `-Port 5174`. Clone repo không chứa bộ nội dung riêng; nếu dùng Supabase mới, cần cấu hình backend và đồng bộ nội dung trước.

## Xử lý nội dung tại máy

Các lệnh cần bộ tài liệu riêng của chủ sở hữu; clone kho công khai không cung cấp chúng. Chạy tại thư mục gốc:

```powershell
.\.venv\Scripts\python.exe -X utf8 -B scripts/pipeline.py all --archive "DUONG_DAN_TAI_LIEU.rar" --pdf "DUONG_DAN_TAI_LIEU.pdf"
.\.venv\Scripts\python.exe -X utf8 -B scripts/author_content.py --module 1 --draft data/authoring/module-01.json
.\.venv\Scripts\python.exe -X utf8 -B scripts/validate_content.py --module 1
.\.venv\Scripts\python.exe -X utf8 -B scripts/sync_to_supabase.py --dry-run
```

Pipeline dựa vào bộ tài liệu có lộ trình và mười PDF học phần; giải nén RAR cần UnRAR. Đầu ra ở `data/` và một số báo cáo sinh trong `docs/`. Bước build tạo khung và văn bản trích xuất để biên tập; `author_content.py` cần bản thảo đã chuẩn bị, không tự viết toàn bộ khóa học. Validator kiểm tra cấu trúc, nguồn/trang, sao chép và ví dụ Python.

Sync chỉ gửi nội dung đã biên tập cùng metadata; bài chưa biên tập chỉ gửi khung định danh. Dry-run mặc định so với đích trống, không hỏi database thật. Xem [vận hành](DEPLOYMENT.md) để cấu hình sync, index, video và redeploy. Vercel kết nối nhánh `master`; mỗi push lên nhánh này tự triển khai lại. `GEMINI_API_KEY` là secret phía Supabase Functions và dùng riêng tại máy cho scripts, không đặt trên Vercel.

## Tài liệu

- [Cài đặt Supabase, Vercel và vận hành](DEPLOYMENT.md).
- [Sao lưu/khôi phục](docs/BACKUP_RESTORE.md) và [giới hạn hiện tại](docs/KNOWN_LIMITATIONS.md).
- [Kiến trúc](docs/ARCHITECTURE.md), [bảo mật](docs/SECURITY_REPORT.md), [database](docs/DATABASE_SCHEMA.md).
- [Kết quả kiểm thử đã xác minh](docs/TEST_REPORT.md) và [trạng thái từng phần](docs/IMPLEMENTATION_STATUS.md).
