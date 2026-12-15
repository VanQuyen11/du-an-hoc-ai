# Sao lưu và khôi phục

Bản sao lưu luôn riêng tư: chứa nội dung bài, đáp án quiz (`is_correct`) và có thể chứa dữ liệu học từng người. Không commit, không gửi vào issue hoặc upload lên Vercel. Toàn bộ đầu ra ở `data/`, được Git bỏ qua. Script không đọc hoặc gửi bytes của tài liệu gốc.

## Phạm vi dữ liệu

| Chế độ | Có trong bản sao |
| --- | --- |
| Mặc định | courses, modules, lessons gồm nội dung, documents metadata, lesson_sources, videos, lesson_videos, quizzes, questions, question_options và flashcards chung |
| Thêm `--include-personal` | Toàn bộ phần trên; profiles không có cột email, learning_progress, notes, flashcards cá nhân, flashcard_reviews, quiz_attempts, quiz_answers |
| `--offline` | Phần nội dung được dựng từ `data/processed/courses.json` và `data/processed/content/module-*/*.json`; không có dữ liệu cá nhân |

Mỗi bảng nằm trong một tệp JSON. `storage_manifest.json` lấy id tài liệu, `storage_path`, `size_bytes`, `sha256` từ documents. Đây là bản kê metadata, không xác nhận object thật đang có trên Storage và không tải object xuống. `manifest.json` ghi phiên bản công cụ, thời gian UTC, nguồn online/offline, cờ dữ liệu cá nhân, số hàng từng bảng, dung lượng và SHA-256 của từng tệp dữ liệu.

Không sao lưu `auth.users`, email/mật khẩu Auth, phiên đăng nhập, invitations, schema SQL, Edge Function secrets hoặc tệp tài liệu. Profile vẫn có tên hiển thị và role, nên không phải dữ liệu ẩn danh. Định dạng này không thay thế bản backup PostgreSQL đầy đủ.

## Chuẩn bị và sao lưu thật

Tại thư mục gốc dự án, dùng Python đã cài bởi `setup.ps1`. Đặt `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` trong môi trường hoặc `.env` riêng ở thư mục gốc. Nếu cả hai nơi có cùng tên biến, môi trường được ưu tiên. `.env` hỗ trợ mỗi dòng `TEN=gia_tri`, có thể bọc giá trị bằng dấu nháy; không thực thi lệnh shell, không nội suy biến và không hỗ trợ giá trị nhiều dòng. Không đặt chú thích sau giá trị.

```powershell
.\.venv\Scripts\python.exe -X utf8 -B scripts/backup_data.py
.\.venv\Scripts\python.exe -X utf8 -B scripts/backup_data.py --include-personal
```

Mỗi lần tạo thư mục mới `data/backups/<thời-gian-UTC>/`. Có thể chỉ định `--output data/backups/ten-rieng`, nhưng thư mục đó phải chưa tồn tại. Mọi đường dẫn đầu ra ra ngoài `data/` bị từ chối trước khi đọc Supabase. `--root` dùng cho fixture kiểm thử nằm dưới `data/`; không dùng để chuyển hoạt động sang worktree khác.

Client dùng REST có phân trang theo khóa, tiếp tục đến trang rỗng, kể cả khi server trả ít hàng hơn số yêu cầu. GET được thử tối đa ba lần khi lỗi mạng hoặc HTTP 429/500/502/503/504. Không tự retry POST/PATCH vì kết quả ghi có thể đã thành công trước khi mất kết nối. Writer chỉ lấy các cột cho phép và từ chối ghi nếu thấy giá trị bí mật đã biết trong dữ liệu. Thiếu dung lượng hoặc lỗi ghi có thể để lại thư mục chưa hoàn chỉnh; giữ nguyên để kiểm tra và chọn thư mục mới cho lần tiếp theo.

Backup qua REST không khóa tất cả bảng cùng lúc. Nên chọn thời gian ít hoạt động và tạm dừng biên tập/đồng bộ để giảm thay đổi giữa các trang. Lưu thêm một bản sao riêng được mã hóa do chủ sở hữu quản lý; không chuyển tài liệu gốc vào cloud để bổ sung bản backup này.

## Khôi phục có xem trước

Thay đường dẫn bên dưới bằng thư mục backup thực tế. Nếu không có `--existing`, dry-run cũng cần kết nối Supabase để đọc dữ liệu đích:

```powershell
.\.venv\Scripts\python.exe -X utf8 -B scripts/restore_data.py data/backups/THOI_GIAN_UTC
```

Script xác minh checksum, số hàng, danh sách bảng/cột và bản kê storage trước khi kết nối. Tệp bị sửa không khớp manifest sẽ bị từ chối. Mỗi bảng in `inserts`, `updates`, `unchanged`, `newer_skipped`. Hàng tiến độ mới hơn được tính vào unchanged và newer_skipped; không bị lùi lại.

Sau khi xác nhận đúng project đích và xem kế hoạch:

```powershell
.\.venv\Scripts\python.exe -X utf8 -B scripts/restore_data.py data/backups/THOI_GIAN_UTC --apply
```

Thứ tự ghi đi từ khóa học/học phần/tài liệu/bài đến liên kết, quiz, question, option, profile, thẻ và hoạt động cá nhân. Chỉ upsert theo khóa, không xóa hàng dư và không chạm `auth.users`. Thẻ không được đổi chủ sở hữu. Khi ghi tiến độ, INSERT bỏ qua khóa trùng rồi PATCH kiểm tra `updated_at` ở database; một cập nhật cạnh tranh không bị ghi đè bằng bản cũ. Trigger của database tự cấp thời điểm cập nhật mới cho courses, notes và learning_progress khi UPDATE, vì vậy không hứa giữ nguyên timestamp lịch sử trên hàng đã có.

Kế hoạch là kết quả đọc trước lúc ghi; số ghi thực tế có thể ít hơn nếu tiến độ đổi trong thời gian đó. Request ghi không nằm trong một transaction chung. Nếu mất mạng, dừng, kiểm tra và chạy dry-run lại trước khi tiếp tục.

## Giới hạn khôi phục dữ liệu cá nhân

Migration `202612150004_quiz_flashcards_notes.sql` thu hồi quyền INSERT/UPDATE/DELETE của service role đối với `quiz_attempts`, `quiz_answers`, `flashcard_reviews`. Không có RPC khôi phục tin cậy cho ba bảng này. Script vẫn backup và dry-run được, nhưng nếu `--apply` cần thay đổi bất kỳ bảng nào trong ba bảng trên thì dừng **trước khi ghi bất cứ bảng nào** và liệt kê bảng bị chặn. Không tự cấp thêm quyền hoặc đổi migration để vượt giới hạn.

Khôi phục trọn lịch sử cần người quản trị database xây dựng và duyệt quy trình riêng. Với profiles, tiến độ, ghi chú, thẻ cá nhân, mọi Auth UUID tham chiếu phải tồn tại sẵn. Tạo tài khoản mới cùng email thường sinh UUID mới, không tự nối lại các hàng cũ. Script không khôi phục tài khoản hoặc remap UUID. Bản cá nhân có lịch sử cần thay đổi vì vậy chưa thể phục hồi đầy đủ chỉ bằng REST hiện hành.

Checksum không phải chữ ký: người sửa được cả manifest lẫn dữ liệu có thể tạo checksum mới. Chỉ nhận backup từ nguồn riêng tin cậy, không chạy bản tải từ người lạ.

## Lệnh ngoại tuyến đã kiểm thử

Kiểm thử tự động tạo dữ liệu giả dưới `data/test_runs/`, dùng REST giả lập và dọn fixture sau chạy. Nó kiểm tra round trip không thay đổi, opt-in cá nhân, chống sửa tệp, giữ kín key, chặn đường dẫn, phân trang, retry giới hạn, thứ tự ghi, va chạm chủ thẻ và cập nhật tiến độ cạnh tranh.

Ngoài pytest, đã chạy hai lệnh sau trong worktree này bằng Python có sẵn ở máy chủ sở hữu. Fixture `data/test_runs/ops-cli/data/processed/courses.json` là dữ liệu tự tạo, gồm một khóa học và các bảng khác rỗng; không sử dụng tài liệu gốc:

```powershell
& 'E:/dự án học AI/.venv/Scripts/python.exe' -X utf8 -B scripts/backup_data.py --offline --root data/test_runs/ops-cli --output data/test_runs/ops-cli/data/backups/cli-check
& 'E:/dự án học AI/.venv/Scripts/python.exe' -X utf8 -B scripts/restore_data.py data/test_runs/ops-cli/data/backups/cli-check --root data/test_runs/ops-cli --existing data/test_runs/ops-cli/data/backups/cli-check
```

Kết quả backup: 11 bảng, một hàng courses, các bảng khác không có hàng. Restore: `DRY RUN`, tổng 0 inserts, 0 updates, 1 unchanged. `--existing` nhận một thư mục backup đã xác minh để so sánh ngoại tuyến, không nhận snapshot JSON của sync và không kết hợp được với `--apply`. Chạy lại lệnh backup cần một thư mục output mới; script từ chối ghi đè bản cũ.

Khi có dữ liệu đã xử lý thật tại máy, có thể kiểm tra định dạng mà không kết nối bằng `backup_data.py --offline`. Chế độ này dùng mapping của sync, bỏ văn bản trích xuất thô của bài chưa biên tập, không xác nhận nội dung đã lên database và không có dữ liệu học cá nhân.
