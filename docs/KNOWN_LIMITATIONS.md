# Giới hạn đã biết

Cập nhật **16/12/2026**. Search, admin, nhóm, AI tutor và báo cáo video đã triển khai; các giới hạn còn lại dưới đây không có nghĩa các tính năng đó chưa tồn tại.

## Nội dung, index và video

- Đã sync 180 bài v3, 180 quiz, 1.776 câu hỏi, 5.813 lựa chọn và 1.788 flashcard. Số lượng không tự chứng minh độ phủ toàn bộ tài liệu hoặc mọi đáp án đều đúng; validator không thay người duyệt nội dung.
- Clone repo công khai không có `data/`, tài liệu gốc, bản thảo hoặc nội dung đã sinh. Project Supabase mới cần bộ nội dung riêng để đồng bộ. Repo công khai là quyết định của chủ sở hữu, thay yêu cầu repo riêng tư của spec.
- Pipeline dựa vào lộ trình và mười PDF học phần, không phải bộ nhập mọi tài liệu tùy ý. Giải nén RAR cần UnRAR. Khung/trích xuất chưa phải bài giảng hoàn chỉnh; authoring cần bản thảo đã biên tập.
- Bản gốc RAR/PDF không upload hoặc phát cho người học. Giao diện chỉ có tên tài liệu/trang tham chiếu; chưa có trình đọc PDF gốc trong ứng dụng. Policy Storage cho đối tượng shareable không thay quyết định này.
- Index phục vụ tutor đang xây cho 1.686 chunks, chưa xác nhận hoàn tất. Embedding khoảng 10 request/phút, có cache/chạy tiếp và có thể kéo dài hơn một ngày. Search toàn cục `search_all` dùng FTS/trigram riêng, không bị coi là chưa hoàn thành vì index này.
- Sửa nội dung bài sẽ xóa chunks cũ; phải cập nhật bản biên tập, sync rồi chạy lại index. Nếu chỉ sửa trong admin, sync từ bản local cũ có thể ghi đè thay đổi.
- Video mới duyệt thử học phần 1, bài 1–3 (9 video). Lượt toàn khóa đang chạy; khoảng 95 search/ngày nên cần nhiều ngày. Đánh giá metadata/Gemini không đồng nghĩa đã xem trọn mọi video. Video YouTube có thể bị xóa, chặn nhúng hoặc không có phụ đề/tốc độ mong muốn.

## AI, quyền và trải nghiệm

- Tutor cần Gemini secret và quota khả dụng. Generation HTTP 503 được retry một lần rồi fallback model lite; không bảo đảm thành công khi nhà cung cấp tiếp tục lỗi. Các chức năng học cơ bản vẫn dùng được khi AI không khả dụng.
- Citation `[S#]` được giới hạn theo nguồn server cung cấp; không bảo đảm model suy luận đúng hoặc hết rủi ro prompt injection. Người học cần kiểm tra lại nội dung quan trọng.
- Model tutor hiện đặt trong mã function, chưa đổi model qua admin; admin chỉnh bật/tắt và giới hạn. Chưa có streaming. Quota được giữ trước khi gọi AI; request lỗi vẫn có thể tiêu tốn lượt.
- `invite-user` chưa có rate limiter phân tán. Auth timeout có thể giữ mã đã claim; cần đối chiếu tài khoản trước khi xử lý. Hosted public signup phải tắt đúng trong Dashboard, không chỉ trong config local.
- Khóa/mở khóa gồm thao tác GoTrue và cập nhật profile riêng, không phải transaction chung. Cách sắp thứ tự giữ chặn truy cập khi lỗi; quản trị cần kiểm tra lại trạng thái và chạy lại thao tác nếu cần.
- Quiz luyện tập trả đáp án sau khi nộp, không phù hợp kỳ thi cần giữ bí mật đáp án lâu dài.
- Một số danh sách admin hiện giới hạn 1.000 hàng, chưa phân trang đầy đủ. Giới hạn này chưa loại bài trong bộ 180 bài hiện tại, nhưng cần xem lại khi dữ liệu tăng.
- Redesign đang thực hiện ở nhánh khác. Playwright có 19 test trong 4 file; **pending re-run after the redesign**. Chưa dùng kết quả cũ để xác nhận giao diện mới. Study Planner đầy đủ, leaderboard, quiz challenge và đề xuất nâng cao chưa được xác nhận hoàn thành theo spec.

## Sao lưu và khôi phục

- JSON backup có nội dung và đáp án, không tự mã hóa. Chỉ `--include-personal` mới lấy dữ liệu học riêng. Không xuất Auth users/email/mật khẩu/phiên, invitations, schema, secrets hoặc bytes tài liệu.
- Danh sách bảng/cột hiện chưa gồm dữ liệu nhóm, AI, video reports và `profiles.locked_at`. Không coi JSON này là backup toàn bộ Supabase.
- Storage manifest lấy metadata từ documents, không quét bucket hoặc chứng minh object/hash thật trên cloud.
- REST đọc từng trang/bảng không có snapshot chung; hoạt động đồng thời có thể làm backup không nhất quán. Công cụ giữ JSON trong bộ nhớ; thư mục ghi dở không được ghi đè.
- Checksum không phải chữ ký; người sửa cả manifest và tệp có thể tính lại hash. Chỉ restore từ nguồn tin cậy.
- Restore upsert, không xóa hàng dư; ngoài tiến độ, không có cơ chế so timestamp chung. Trigger có thể đổi timestamp trên hàng hiện có. Các request xuyên bảng không nguyên tử; lỗi có thể để lại thay đổi một phần.
- Service role không được ghi `quiz_attempts`, `quiz_answers`, `flashcard_reviews` theo migration 0004. Nếu cần thay đổi các bảng này, apply dừng trước mọi ghi; phục hồi đầy đủ lịch sử cần quy trình DB quản trị riêng.
- Auth UUID phải tồn tại sẵn; công cụ không tạo lại Auth hoặc remap UUID. Chưa xác nhận khôi phục đầy đủ trên cloud hoặc sau pause chỉ bằng scripts JSON.

## Công cụ tại máy và kiểm thử

Scripts Windows phục vụ phát triển; kiểm tra cú pháp trước đây không chứng minh mọi vòng cài đặt/mở/dừng trình duyệt đã chạy thành công. SQL tests đã chạy trên database thật trong transaction rollback, nhưng bộ SQL một kết nối và các mock không chứng minh mọi tình huống cạnh tranh nhiều kết nối hoặc mọi thao tác Storage HTTP.

Validator chạy ví dụ Python bằng subprocess, audit hook, timeout và môi trường rút gọn cho mã đã biên tập tin cậy. Đây không phải sandbox OS cho mã độc tùy ý; chưa có quota RAM/disk ở mức OS. Không dùng cơ chế này để nhận mã tùy ý từ người học.
