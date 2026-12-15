# Báo cáo bảo mật

Đánh giá từ mã nguồn ngày 15/12/2026; đây không phải chứng nhận đã kiểm thử trên database production. Kết quả thực chạy riêng tại [TEST_REPORT.md](TEST_REPORT.md).

## RLS và quyền cột

Các bảng trong bốn migrations hiện có đều bật Row Level Security (RLS), tức giới hạn các hàng mà tài khoản được đọc/ghi. Người chưa đăng nhập không đọc nội dung qua các quyền đã cấp. Người học đã đăng nhập đọc nội dung chung; chỉ admin được sửa nội dung. `is_admin()` đọc profile qua hàm `SECURITY DEFINER` với `search_path` rỗng để tránh policy đệ quy.

Tiến độ, ghi chú, lịch ôn và lịch sử quiz giới hạn theo người sở hữu. Admin đăng nhập không mặc nhiên đọc dữ liệu học riêng của người khác. Thẻ `owner_id=NULL` là thẻ chung; thẻ cá nhân chỉ chủ sở hữu đọc/ghi. Service key có quyền quản trị vượt RLS, nhưng vẫn chịu quyền SQL và trigger; việc bảo vệ key là bắt buộc.

Trên `questions`, authenticated chỉ SELECT các cột công khai, không có `explanation`. Trên `question_options`, authenticated chỉ đọc `id`, `question_id`, `label`, `position`, không có `is_correct`. Không cấp SELECT toàn bảng rồi chỉ thu hồi một cột. Do đó `SELECT *` bị từ chối kể cả admin đăng nhập. Kết quả chấm trả đáp án và giải thích sau khi nộp qua RPC; đây là quiz luyện tập, không phải hệ thống thi bảo mật đáp án tuyệt đối.

`submit_quiz_attempt` kiểm tra question/option thuộc đúng quiz, tính điểm phía DB, ghi attempt/answers trong một transaction. Người dùng không có quyền ghi trực tiếp điểm. `review_flashcard` kiểm tra quyền đọc thẻ và tuần tự hóa cập nhật lịch ôn theo người/thẻ. Hàm RPC giới hạn quyền EXECUTE, có `search_path` rỗng. Trigger kiểm tra citation và ngăn đổi số trang làm vô hiệu nguồn tham chiếu hiện có.

## Storage và tài liệu gốc

Bucket `documents` là private. Migration 0003 chỉ cho người học đọc object có metadata khớp đường dẫn và `shareable=true`; admin có quyền đọc/ghi theo policy. Policy là khả năng kỹ thuật, không thay quyết định nội dung: tài liệu gốc không được upload hoặc phục vụ người học trong quy trình hiện hành. Script sync không gọi Storage và ép shareable false. Backup chỉ xuất metadata và bản kê, không tải bytes.

Giao diện ẩn nút tải với tài liệu chưa shareable. Hàm tạo signed URL vẫn phải qua Storage policy, không chỉ dựa vào việc ẩn nút. Khi một signed URL đã được cấp, người giữ URL có thể dùng đến khi hết hạn; không coi nó là cơ chế bảo vệ tài liệu gốc được phép upload. Bản gốc chỉ được chủ sở hữu đọc tại máy; chưa có cầu nối trình đọc local trong ứng dụng.

## Mã mời và chống tự nâng quyền

`invite-user` cho phép gọi trước đăng nhập. Hàm giới hạn body 16 KiB, kiểm tra định dạng input, băm mã bằng SHA-256 và không lưu mã thô vào bảng invitations. Mã phải ngẫu nhiên đủ mạnh; hash không làm mã dễ đoán trở nên an toàn.

RPC claim dùng UPDATE có điều kiện, đánh dấu sử dụng trước khi gọi Auth Admin. Finish và release so sánh ID với thời điểm claim. Lỗi Auth xác định như email đã có có thể giải phóng claim; timeout hoặc kết quả không chắc chắn giữ mã khóa để tránh tạo hai tài khoản. Nếu tạo user thành công nhưng finish lỗi, cần đối chiếu Auth thủ công. Kiểm thử HTTP giả lập không chứng minh tính đúng dưới cạnh tranh DB thật.

Trigger `create_signup_profile` gán role `student`, bỏ qua role tự khai trong user metadata. Authenticated chỉ có quyền cập nhật `display_name` của profile mình. Trigger `protect_profile_role` còn chặn thay role trừ service role hoặc tài khoản quản trị DB tin cậy (`postgres`, `supabase_admin`). Admin đăng nhập cũng không được tự thăng quyền qua REST. Quản trị viên đầu tiên được cấp bằng SQL Editor sau khi tạo tài khoản.

Public signup phải thực sự bị tắt trên project hosted. Cấu hình local không chứng minh điều đó đã xảy ra. CORS của function hiện cho phép mọi origin với POST/OPTIONS; mã mời là bằng chứng ủy quyền, CORS không thay xác thực.

## Bí mật, backup và repo công khai

Không commit `.env`, key, dữ liệu `data/`, bản thảo, lesson/quiz/thẻ sinh từ nguồn hoặc tài liệu `.rar`/`.pdf`. Chỉ hai biến `VITE_` công khai được dùng trong frontend; service role key không được vào Vercel frontend, browser, log hay ảnh chụp.

Backup/restore dùng danh sách bảng/cột đóng, không truy cập `auth.users` hoặc invitations. Profiles không xuất cột email; backup cá nhân vẫn có định danh, tên hiển thị và dữ liệu học nên phải giữ riêng. Mọi backup chứa đáp án `is_correct`, kể cả bản mặc định. Backup JSON chưa mã hóa; không chia sẻ thư mục này, cần bảo vệ bằng quyền tài khoản Windows và bản sao ngoại tuyến được mã hóa do chủ sở hữu quản lý.

Writer giới hạn đường dẫn trong `data/`, từ chối thư mục đích có sẵn và từ chối dữ liệu chứa giá trị key/secret/token/password đã biết trong môi trường hoặc `.env`. REST chỉ in tên bảng và mã lỗi HTTP, không in body lỗi có thể chứa bí mật. GET có tối đa ba lần thử; không tự retry ghi khi kết quả mạng không rõ.

Manifest có số hàng, dung lượng và SHA-256 của từng tệp dữ liệu. Restore xác minh trước khi kết nối. Đây là phát hiện hỏng tệp hoặc thay đổi không đi kèm manifest, không phải chữ ký xác thực: người sửa được cả dữ liệu và manifest vẫn có thể tính lại hash. Chỉ khôi phục backup từ nguồn riêng tin cậy. Dữ liệu nhiều bảng được đọc qua REST riêng, không phải snapshot DB nhất quán nguyên tử.

Restore không xóa hàng. Tiến độ mới hơn bị bỏ qua; khi PATCH còn kiểm tra timestamp để tránh ghi đè cập nhật cạnh tranh. Thẻ được kiểm tra owner, INSERT bỏ qua khóa trùng rồi PATCH theo owner, tránh đè thẻ cá nhân khi UUID đụng nhau. Mỗi request là một giao dịch riêng; lỗi giữa chừng có thể đã ghi một phần.

## Chạy ví dụ Python

Validator dùng subprocess riêng với `-I -B`, thư mục tạm, môi trường rút gọn không truyền key, backend biểu đồ Agg và timeout tối đa 10 giây. Nó kiểm tra import, so stdout với kết quả khai báo và đặt audit hook chặn mạng, tiến trình con, đọc ngoài thư mục tạm/runtime và ghi ngoài thư mục tạm. Ngoại lệ socket phục vụ TestClient nội bộ được giới hạn theo đường gọi của event loop.

Đây là lớp hạn chế cho ví dụ đã được người biên tập tin cậy kiểm tra, không phải sandbox hệ điều hành cho mã độc tùy ý. Thư viện native hoặc lỗ hổng runtime có thể vượt các giả định; giới hạn dung lượng output được kiểm tra sau khi tiến trình kết thúc, chưa phải quota CPU/RAM/disk ở mức OS. Không cho người học gửi mã tùy ý để chạy trên máy chứa tài liệu hoặc secrets.

## Khoảng trống cần xử lý

- Chưa có rate limiter phân tán trong `invite-user`; cần đánh giá chống dò mã/lạm dụng trước khi mở rộng truy cập Internet.
- Chưa chạy SQL RLS/Storage/Auth thật, kiểm thử cạnh tranh nhiều kết nối hoặc kiểm thử trình duyệt xuyên hệ thống trong worktree này.
- Migration 0004 thu hồi quyền ghi service role trên `quiz_attempts`, `quiz_answers`, `flashcard_reviews`. Script có thể backup/so sánh nhưng dừng trước ghi nếu lịch sử cần thay đổi; cần quy trình khôi phục DB được duyệt riêng.
- Backup không có Auth users, phiên, email, mật khẩu, schema, secrets, invitations hoặc object bytes. Không đủ để phục hồi toàn bộ dịch vụ trên project mới.
- Tìm kiếm toàn cục/bảng quản trị thuộc công việc nhánh khác; báo cáo này chưa đánh giá các thay đổi đó.
