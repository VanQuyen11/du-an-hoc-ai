# Giới hạn đã biết

Các giới hạn dưới đây áp dụng cho nhánh `codex1/ops-docs` ngày 15/12/2026.

## Nội dung và tài liệu nguồn

- Clone repo công khai không có `data/`, tài liệu gốc, bản thảo hoặc lesson/quiz/thẻ đã sinh. Cài phần mềm xong chưa tự có khóa học để sử dụng.
- Pipeline hiện dựa vào lộ trình và mười PDF học phần có cấu trúc được mong đợi. Không phải công cụ nhập mọi bộ tài liệu tùy ý. Giải nén RAR cần UnRAR tại máy.
- Khung bài từ pipeline có thể chứa bản trích xuất nguyên trạng để biên tập, không phải bài giảng đã hoàn tất. Sync bỏ trường sư phạm của bài chưa biên tập; backup offline dùng cùng mapping đó.
- Validator thực thi tập quy tắc schema nội bộ, kiểm tra trích dẫn và chuỗi sao chép; không thay người kiểm duyệt tính đúng, quyền sử dụng nguồn hoặc chất lượng dạy học. Không xác nhận số bài đã biên tập hiện nay từ một checkout không chứa nội dung riêng.
- Tài liệu gốc không upload cloud hoặc phục vụ người học. Có cơ chế tải đối tượng shareable nhưng không có cầu nối trình đọc local; chủ sở hữu tự mở nguồn tại máy. Không diễn giải policy Storage là cho phép tải bản gốc lên.

## Tính năng và triển khai

- Tìm kiếm toàn cục và bảng quản trị đang thuộc công việc nhánh khác, chưa hoàn thành ở đây. Lọc trong danh sách khóa học/bài không phải tìm kiếm toàn hệ thống.
- Chưa có AI tutor, bộ tìm/xác minh video tự động hoặc nhóm thảo luận. Trình phát cần video đã được gắn và YouTube còn cho phép nhúng.
- Chưa có xác nhận deploy Supabase/Vercel, SQL tests thực, E2E đăng nhập/học hoặc Storage thật trong worktree này. Hướng dẫn triển khai không phải nhật ký đã triển khai.
- Auth hosted phải tắt public signup thủ công và kiểm tra lại. `invite-user` chưa có rate limiter phân tán. Timeout Auth có thể để lại mã đã claim nhưng chưa gắn user; cần quản trị đối chiếu.
- Quiz luyện tập trả đáp án sau khi nộp; không phù hợp coi là kỳ thi cần giữ kín đáp án lâu dài.
- Vite chạy loopback phục vụ phát triển. Các script Windows đã kiểm tra cú pháp, nhưng chưa chạy cài gói hoặc vòng mở/dừng server và browser đầy đủ. Trạng thái `.run/` hỏng hoặc PID được dùng lại khiến script dừng có chủ ý để tránh dừng nhầm; người vận hành cần kiểm tra thủ công.
- Quy tắc Node tối thiểu là 20 theo yêu cầu dự án; dùng bản LTS còn được nhà cung cấp hỗ trợ và kiểm tra tương thích trước vận hành. Gói Python được ghim, cài đặt còn phụ thuộc wheel, mạng và hệ điều hành; lượt này không cài thêm gói.

## Sao lưu và khôi phục

- Backup luôn có nội dung riêng và đáp án. JSON không tự mã hóa. Chỉ `--include-personal` mới lấy dữ liệu học riêng; không có email Auth, mật khẩu, tài khoản, phiên, invitations, schema, secrets hoặc bytes tài liệu.
- Storage manifest là dữ liệu lấy từ documents, không quét bucket và không chứng minh object tồn tại hoặc có hash đúng trên cloud.
- REST đọc từng trang/bảng, không có transaction snapshot chung. Hoạt động đồng thời có thể gây trạng thái không nhất quán; giảm ghi khi backup.
- Công cụ giữ toàn bộ dữ liệu JSON trong bộ nhớ và ghi từng tệp; chưa tối ưu backup rất lớn. Thư mục ghi dở không được ghi đè; chọn output mới sau khi kiểm tra lỗi.
- Hash phát hiện hỏng tệp khi so với manifest; không bảo vệ trước người thay được cả manifest và tệp. Không khôi phục nguồn không tin cậy.
- Restore upsert, không xóa hàng dư. Trạng thái đích sau restore có thể khác hẳn snapshot nếu đích còn dữ liệu mới. Trigger cập nhật timestamp không giữ nguyên lịch sử sửa trên hàng hiện có.
- Tiến độ mới hơn và cập nhật cạnh tranh được bảo vệ. Các loại dữ liệu khác không có cơ chế so timestamp chung; hãy xem dry-run trước khi ghi.
- Service role không có quyền ghi `quiz_attempts`, `quiz_answers`, `flashcard_reviews` theo migration 0004. Nếu plan có thay đổi ở đó, apply dừng trước mọi ghi. Khôi phục đầy đủ lịch sử cá nhân cần quy trình DB quản trị riêng, chưa triển khai.
- Các Auth UUID phải tồn tại sẵn; tài khoản tạo lại cùng email có thể khác UUID. Công cụ không remap người dùng và không chạm `auth.users`.
- Nhiều request ghi không nguyên tử xuyên bảng; lỗi mạng có thể để lại thay đổi một phần. Không retry tự động lệnh ghi. Chạy dry-run lại để đối chiếu trước khi tiếp tục.

## Chạy mã ví dụ

Audit hook, subprocess, timeout và môi trường rút gọn là lớp hạn chế cho mã đã biên tập tin cậy. Chúng không phải sandbox mức hệ điều hành để nhận và chạy mã độc của người dùng. Chưa có quota RAM/disk ở mức OS; chỉ kiểm tra kích thước output sau chạy. Không triển khai chức năng chạy mã tùy ý dựa trên cơ chế này.
