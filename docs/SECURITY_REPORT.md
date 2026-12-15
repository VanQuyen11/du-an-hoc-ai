# Báo cáo bảo mật

Cập nhật **16/12/2026**, đối chiếu mã nguồn và trạng thái đã xác minh: migrations 0001–0008 cùng ba Edge Functions đã triển khai; SQL tests đã pass trên database thật trong transaction rollback. Kết quả này có phạm vi cụ thể, không phải chứng nhận an toàn tuyệt đối; xem [TEST_REPORT.md](TEST_REPORT.md).

## Auth, lời mời và khóa tài khoản

`invite-user` nhận đăng ký trước đăng nhập, giới hạn body 16 KiB, kiểm tra input, băm mã SHA-256 và claim phía server. Database không lưu mã thô; admin RPC trả mã lúc tạo và hỗ trợ hết hạn/thu hồi. Claim dùng UPDATE có điều kiện, finish/release đối chiếu định danh và thời điểm claim. Auth timeout không chắc chắn giữ claim để tránh tái sử dụng; cần quản trị đối chiếu user trước khi xử lý mã treo.

Trigger tạo profile luôn gán `student`, bỏ qua role do client khai. Authenticated chỉ cập nhật cột profile được cấp; không tự đổi role/`locked_at`. Quản trị viên đầu tiên được tạo qua Auth rồi cấp role bằng quyền DB tin cậy. Hosted public signup phải tắt trong Dashboard; config local không tự áp dụng cài đặt này.

`admin-users` kiểm tra JWT qua Auth, profile admin còn hoạt động và chỉ cho khóa/mở khóa học viên; chặn tự khóa hoặc khóa admin. Khóa gồm `profiles.locked_at` rồi GoTrue ban, mở khóa gồm bỏ ban rồi xóa `locked_at`. `is_admin()` và `is_active()` kiểm tra trạng thái khóa; restrictive policies và RPC liên quan chặn tài khoản khóa ngay cả khi JWT cũ còn hạn. GoTrue/profile không có transaction chung; nếu lỗi giữa chừng, kiểm tra và chạy lại thao tác.

Cả `admin-users` và `ai-tutor` đã deploy với gateway `verify_jwt=false` nhưng xác minh JWT trong hàm. `invite-user` không yêu cầu JWT vì đăng ký dùng mã mời. CORS không thay việc xác thực; `invite-user` chưa có rate limiter phân tán.

## RLS, quyền cột và tìm kiếm

RLS bảo vệ nội dung, dữ liệu học riêng, nhóm, AI và báo cáo video theo các migrations đã áp dụng. Người chưa đăng nhập không đọc nội dung riêng. Người học đang hoạt động đọc nội dung chung; quyền sửa nội dung thuộc admin. `is_admin()` dùng `SECURITY DEFINER` với `search_path` rỗng; các RPC đặc quyền giới hạn EXECUTE và kiểm tra người gọi.

Notes, progress, quiz history và reviews được giới hạn theo chủ sở hữu. Flashcard `owner_id=NULL` là thẻ chung; thẻ riêng thuộc người tạo. Quyền quản trị nội dung không mặc nhiên cho phép đọc mọi ghi chú/hội thoại riêng. Service role vượt RLS nhưng vẫn chịu quyền SQL và trigger, nên không coi key này là cách bỏ qua mọi ràng buộc.

Authenticated không SELECT được `questions.explanation` hoặc `question_options.is_correct`; quyền cột được cấp riêng, không SELECT toàn bảng. `submit_quiz_attempt` kiểm tra question/option đúng quiz và tính điểm tại DB trong một transaction; client không tự ghi điểm. Đáp án/giải thích trả sau khi nộp vì đây là quiz luyện tập. `review_flashcard` kiểm tra chủ thẻ và tuần tự hóa cập nhật SRS.

`search_all` là `SECURITY INVOKER`, kiểm tra đăng nhập/tài khoản hoạt động, giữ RLS và lọc notes theo người gọi, flashcards theo quyền đọc. FTS/trigram bỏ dấu không mở rộng quyền dữ liệu. Kết quả chỉ chứa dữ liệu được phép đọc, không chứa khóa hoặc bytes tài liệu gốc.

## Nhóm và báo cáo video

Migration 0006 kiểm tra thành viên/chủ nhóm ở policy và RPC. Mã tham gia lưu hash, có xoay/thu hồi/hết hạn. Thành viên chỉ chia sẻ ghi chú của mình; RPC chỉ trả ghi chú đã chia sẻ cho thành viên được phép. Tiến độ mục tiêu chỉ trả cho người đã bật `progress_shared`; có thể thu hồi chia sẻ. Admin được kiểm duyệt threads/comments, không mặc nhiên nhận toàn bộ notes riêng.

Migration 0008 chỉ cho gửi báo cáo khi video gắn với bài, reporter là người gọi, một báo cáo đang mở cho mỗi người/video. Người học đọc báo cáo của mình; admin đọc/xử lý báo cáo. Quyền cột và trigger ngăn client tự gán người/thời điểm xử lý; tài khoản khóa bị chặn bởi `is_active()`.

## AI tutor

`ai-tutor` xác minh JWT, kiểm tra `locked_at`, giữ quota qua `begin_ai_request` trước khi gọi Gemini. Database kiểm soát giới hạn ngày theo người/toàn hệ thống, request đồng thời và ghi tokens. Client không tự ghi usage, assistant messages hoặc settings; chỉ admin RPC được đổi cấu hình. Người học chỉ đọc history/usage của mình và xóa history của mình.

Index chỉ chứa trích đoạn bài đã biên tập, kiểm tra khớp `lessons.content_md`; trigger xóa chunks khi nội dung thay đổi. Retrieval chạy bằng quyền người gọi. Câu hỏi và chunks liên quan được gửi đến Gemini để tạo câu trả lời; không gửi bytes RAR/PDF gốc. Nếu bật dùng điểm yếu, hàm chỉ lấy kết quả quiz liên quan của chính người gọi.

System instruction coi câu hỏi/chunks/metadata là dữ liệu, yêu cầu tách nội dung theo tài liệu và bổ sung. Server lọc citation `[S#]` theo nguồn đã truy xuất, bỏ URL/HTML và nói chưa đủ tài liệu khi thiếu nguồn hợp lệ. Đây là biện pháp giảm trích dẫn giả/prompt injection, không bảo đảm model luôn đúng. Index 1.686 chunks đang xây, chưa xác nhận hoàn tất.

`GEMINI_API_KEY` là Supabase function secret; không đặt trên Vercel hay trong biến `VITE_`. Model tutor là `gemini-3.5-flash`; HTTP 503 retry một lần rồi fallback `gemini-3.5-flash-lite`; embedding `gemini-embedding-001` 768 chiều. Quota vẫn có thể bị tính khi request thất bại; AI không khả dụng không chặn việc đọc bài/quiz/thẻ.

## Tài liệu, secrets và backup

Repo công khai theo quyết định chủ sở hữu. `data/`, nguồn RAR/PDF, nội dung đã sinh và `.env` bị Git bỏ qua; không đưa secrets hoặc dữ liệu cá nhân vào repo/log. Vercel chỉ giữ `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` (publishable key). Service role và API keys chỉ dùng phía server hoặc máy chủ sở hữu.

Bucket `documents` private; policy chỉ cho người học đọc đối tượng có metadata `shareable=true`. Sync hiện ép false, không gọi Storage; bản gốc không được upload/phát cho người học. Signed URL nếu được cấp vẫn dùng được tới hết hạn, nên việc ẩn nút tải không thay policy.

Backup JSON có nội dung/đáp án và có thể có dữ liệu cá nhân, chưa mã hóa. Writer giới hạn đường dẫn dưới `data/`, dùng danh sách bảng/cột và kiểm tra secrets đã biết; REST không in body lỗi. Manifest SHA-256 phát hiện hỏng tệp, không thay chữ ký tin cậy. Backup nhiều request không phải snapshot chung; restore không xóa hàng, bảo vệ tiến độ mới hơn nhưng có thể ghi một phần khi lỗi.

Backup chưa gồm nhóm, AI, video reports, trạng thái khóa tài khoản, Auth, invitations, secrets hoặc object bytes. Service role bị chặn ghi lịch sử quiz/review theo migration 0004; script dừng trước ghi nếu cần thay đổi các bảng này. Chưa xác nhận khôi phục toàn bộ dịch vụ; xem [giới hạn](KNOWN_LIMITATIONS.md).

## Ví dụ Python và phạm vi kiểm chứng

Validator dùng subprocess `-I -B`, thư mục tạm, môi trường rút gọn, audit hook và timeout cho ví dụ đã biên tập tin cậy. Cơ chế này chưa phải sandbox OS cho mã độc tùy ý và chưa có quota RAM/disk ở mức OS.

SQL RLS các vòng, unit tests functions và live smoke đã pass theo báo cáo xác minh. Mock không thay kiểm thử dịch vụ thật; SQL một kết nối không chứng minh mọi race nhiều kết nối hay mọi thao tác Storage HTTP. E2E 19 test/4 file: **pending re-run after the redesign**.
