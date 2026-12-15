# AI Study Hub

AI Study Hub là ứng dụng web học AI bằng tiếng Việt. Chủ sở hữu xử lý tài liệu trên máy cá nhân, biên tập bài học mới có tên tài liệu và trang tham chiếu, rồi đồng bộ nội dung giảng dạy lên Supabase. Supabase cung cấp cơ sở dữ liệu và đăng nhập; Vercel có thể phục vụ giao diện web.

Kho GitHub này công khai. Không đưa khóa bí mật, thư mục `data/`, tài liệu gốc `.rar`, `.pdf`, bản thảo hay bài học/quiz/flashcard sinh từ tài liệu vào Git. Tài liệu gốc không được tải lên kho lưu trữ đám mây hoặc phát cho người học. Việc đọc bản gốc thực hiện trên máy chủ sở hữu; giao diện chỉ hiện nút tải khi metadata có `shareable=true`, nhưng quy trình hiện hành luôn đồng bộ `shareable=false` và không tải tệp lên.

## Những phần hiện có

- Đăng nhập và đăng ký bằng mã mời; kiểm tra mã phía máy chủ bằng Edge Function `invite-user`.
- Danh sách khóa học, học phần, bài học; lọc trong danh sách và điều hướng bài học.
- Trang học hiển thị Markdown, công thức, khối mã, trích dẫn nguồn; trình phát YouTube cho video đã gắn vào bài, lưu tiến độ và bộ đếm Pomodoro.
- Quiz chấm điểm bằng hàm cơ sở dữ liệu; thẻ chung, thẻ cá nhân, lịch ôn và ghi chú Markdown có mốc thời gian video.
- Bảng điều khiển, lộ trình và thống kê từ dữ liệu học của người đăng nhập.
- Pipeline tài liệu cục bộ, kiểm tra nội dung, đồng bộ nội dung, công cụ sao lưu và khôi phục có chế độ xem trước.

Tính năng có mã nguồn không đồng nghĩa đã triển khai hoặc có đủ nội dung. Tìm kiếm toàn cục, bảng quản trị, AI tutor, bộ tìm video tự động, nhóm thảo luận và triển khai dịch vụ chưa hoàn thành trong nhánh này. Đọc [trạng thái triển khai](docs/IMPLEMENTATION_STATUS.md) trước khi dùng thực tế.

## Chạy trên Windows

1. Cài Python 3.12 trở lên và Node.js 20 trở lên. Mở thư mục dự án trong PowerShell.
2. Chạy:

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
   ```

   Script tạo `.venv`, cài các gói đã khai báo, chạy `npm ci` trong `frontend/`, và tạo `frontend/.env.local` nếu chưa có. Chạy lại được; tệp cấu hình hiện có được giữ nguyên. Lần đầu cần mạng và có thể tải nhiều gói lớn, gồm PyTorch.
3. Chuẩn bị Supabase theo [DEPLOYMENT.md](DEPLOYMENT.md). Điền `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` vào `frontend/.env.local`. Chỉ dùng khóa `anon` công khai ở giao diện, tuyệt đối không dùng `service_role`.
4. Nhấp đúp `Start.bat`. Máy chủ Vite chạy nền tại `http://127.0.0.1:5173/`; trình duyệt được mở khi máy chủ trả lời. Đăng nhập bằng tài khoản đã tạo hoặc đăng ký bằng mã mời hợp lệ.
5. Dừng bằng:

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\stop.ps1
   ```

`start.ps1` lưu PID, cổng và dấu nhận dạng tiến trình trong `.run/dev-server.json`, từ chối mở phiên thứ hai. Có thể chọn cổng khác bằng `-Port 5174`; cập nhật URL được phép trong Auth nếu sử dụng luồng chuyển hướng. Log nằm trong `.run/`. Không có Supabase hoặc nội dung đã đồng bộ thì ứng dụng chưa có dữ liệu học để sử dụng.

## Tạo nội dung từ tài liệu trên máy

Các lệnh dưới đây cần bộ tài liệu riêng của chủ sở hữu; clone kho công khai không cung cấp các tệp đó. Chạy tại thư mục gốc, dùng Python trong `.venv`:

```powershell
.\.venv\Scripts\python.exe -X utf8 -B scripts/pipeline.py all --archive "duong-dan-tai-lieu.rar" --pdf "duong-dan-tai-lieu.pdf"
.\.venv\Scripts\python.exe -X utf8 -B scripts/author_content.py --module 1 --draft data/authoring/module-01.json
.\.venv\Scripts\python.exe -X utf8 -B scripts/validate_content.py --module 1
.\.venv\Scripts\python.exe -X utf8 -B scripts/sync_to_supabase.py --dry-run
```

Pipeline hiện gắn với bộ tài liệu có lộ trình và mười PDF học phần, cần UnRAR ở máy để giải nén RAR. Đầu ra xử lý nằm trong `data/`; pipeline còn tạo một số báo cáo trong `docs/`. Bước `build` tạo khung bài và văn bản trích xuất để biên tập tại máy, chưa tạo bài giảng hoàn chỉnh. `author_content.py` cần bản thảo đã được người biên tập chuẩn bị; không tự gọi AI để viết toàn bộ khóa học. Validator kiểm tra cấu trúc, nguồn/trang, chuỗi sao chép và chạy ví dụ Python với giới hạn.

`sync_to_supabase.py` chỉ gửi nội dung đã biên tập cùng metadata; bài chưa biên tập chỉ gửi khung định danh. Dry-run mặc định so với đích trống, không hỏi database thật. Chỉ chạy `--apply` sau khi đọc hướng dẫn cấu hình và kiểm tra số hàng trong [DEPLOYMENT.md](DEPLOYMENT.md).

## Tài liệu

- [Cài đặt Supabase, Vercel và vận hành](DEPLOYMENT.md).
- [Sao lưu và khôi phục](docs/BACKUP_RESTORE.md).
- [Kiến trúc và luồng dữ liệu](docs/ARCHITECTURE.md).
- [Bảo mật](docs/SECURITY_REPORT.md) và [cấu trúc database](docs/DATABASE_SCHEMA.md).
- [Kiểm thử thực tế trong worktree](docs/TEST_REPORT.md).
- [Trạng thái từng phần](docs/IMPLEMENTATION_STATUS.md) và [giới hạn đã biết](docs/KNOWN_LIMITATIONS.md).
