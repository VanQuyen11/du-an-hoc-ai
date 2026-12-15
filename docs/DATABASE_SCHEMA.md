# Cơ sở dữ liệu và phân quyền

Trạng thái vòng 1: chỉ tạo migration/config/Edge Function và bộ kiểm tra SQL; **chưa áp dụng migration**, chưa tạo Supabase project, chưa liên hệ dịch vụ cloud. Máy chưa có Supabase CLI, PostgreSQL/psql hoặc Deno. Không có thông tin xác thực. Không thể khẳng định RLS đã chạy thành công trên database trước khi chạy bộ SQL thực tế.

## Cấu trúc theo hợp đồng chung

| Bảng | Khóa và liên kết | Nội dung / ràng buộc |
| --- | --- | --- |
| profiles | id → auth.users | display_name, role admin/student mặc định student, created_at |
| courses | id UUID, slug unique | title, description, level beginner/intermediate/advanced, estimated_minutes, position, created_at, updated_at |
| modules | id UUID, course_id → courses CASCADE; unique(course_id, slug) | title, description, position |
| lessons | id UUID, module_id → modules CASCADE; unique(module_id, slug) | title, summary, objectives[], prerequisites[], content_md, key_takeaways[], estimated_minutes, difficulty, position |
| documents | id UUID, sha256 unique | title, storage_path, mime_type, size_bytes, page_count, shareable mặc định false |
| lesson_sources | PK(lesson_id, document_id, page_start); FK lessons/documents CASCADE | page_start ≥ 1, page_end ≥ page_start; trigger yêu cầu page_count đã biết và page_end không vượt nguồn |
| videos | id UUID, youtube_id unique (11 ký tự) | title, channel, duration_seconds, language, status verified/unverified/unavailable, verified_at; verified cần thời điểm xác minh |
| lesson_videos | PK(lesson_id, video_id); FK lessons/videos CASCADE | role primary/supplementary, score, reason; tối đa một primary/bài |
| learning_progress | PK(user_id, lesson_id); FK auth.users/lessons CASCADE | status not_started/in_progress/completed, last_video_seconds, updated_at |
| invitations | id UUID, code_hash unique; created_by/used_by → auth.users | expires_at, revoked_at, used_at; SHA-256 64 ký tự hex, used_by cần used_at |

Không có bảng chapters. Thời lượng, timestamp video, dung lượng và vị trí không âm. page_count dương khi có giá trị; DOCX có thể null. Những trường chưa có bằng chứng để trích xuất để null/chuỗi rỗng/mảng rỗng theo kiểu dữ liệu. Đầu ra `data/processed/courses.json` có mảng theo bảng, UUID ổn định; timestamp mặc định DB cấp khi import. Chưa nhập dữ liệu hoặc upload tài liệu.

Index hỗ trợ thứ tự course/module/lesson, FK truy ngược từ source/video/progress và người tạo/người dùng invitation. updated_at tự cập nhật trên courses và learning_progress, là hai bảng có trường này theo hợp đồng. Trigger sau insert auth.users tạo profiles với role student, bỏ qua role trong user_metadata. Trigger nguồn dùng khóa SHARE trên tài liệu khi kiểm tra page range; trigger tài liệu không cho giảm/xóa page_count nếu làm sai citation hiện có.

## RLS và quyền SQL

Mọi bảng public trên đều bật RLS. Hàm is_admin() SECURITY DEFINER có search_path rỗng, đọc profile theo auth.uid() để tránh policy đệ quy; chỉ authenticated/service_role được gọi.

| Dữ liệu | Anonymous | Student | Admin |
| --- | --- | --- | --- |
| Nội dung courses/modules/lessons/documents/lesson_sources/videos/lesson_videos | Không đọc/ghi | Đọc | Đọc/ghi |
| Profile | Không | Đọc profile mình, cập nhật display_name của mình | Đọc profiles, cập nhật display_name của mình |
| learning_progress | Không | Chỉ hàng của chính mình, cả đọc/ghi/xóa | Chỉ hàng của chính mình |
| invitations | Không | Không | Đọc, tạo mã mới với created_by=self, thu hồi bằng revoked_at |

Authenticated chỉ được UPDATE cột display_name trên profiles. Trigger protect_profile_role còn chặn đổi role dù sau này có cấp quyền cột rộng hơn. Mọi đổi role chỉ qua service_role hoặc tài khoản quản trị DB postgres/supabase_admin; admin đăng nhập không tự đổi role hay thăng quyền người khác qua API. Cấp admin đầu tiên cần thao tác DB tin cậy sau khi tạo tài khoản, không lấy role từ client.

Mã mời chỉ lưu SHA-256 của mã ngẫu nhiên đủ entropy, không lưu mã thô. Admin không sửa code_hash, used_at, used_by qua UPDATE; chỉ service_role gọi được RPC claim/finish/release. Không dùng service role key trong trình duyệt. `.env.example` chỉ có tên biến rỗng; frontend chỉ dùng VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY.

## Storage riêng tư

Quyết định của chủ sở hữu: không upload tài liệu gốc lên cloud hoặc phục vụ cho người dùng, ngoại trừ tài liệu được đánh dấu rõ `shareable=true` trong public.documents. Nội dung chia sẻ mặc định chỉ gồm bài học dẫn xuất cùng tên tài liệu và số trang tham chiếu. Hiện mọi tài liệu đều shareable=false, nên kế hoạch upload tài liệu gốc là **0 file, 0 byte**.

Bucket documents có public=false, giới hạn cấu hình 50 MiB/file. Migration 202612150003_shareable_documents.sql thay policy documents_private_read: student chỉ SELECT đối tượng khi có hàng public.documents với storage_path khớp chính xác storage.objects.name và shareable=true; admin được đọc mọi đối tượng trong bucket. Anonymous không có policy đọc; chỉ admin INSERT/UPDATE/DELETE. Quyền admin đọc đối tượng hiện có không thay thế yêu cầu duyệt shareable=true trước upload tài liệu gốc. Signed URL phải có thời hạn và chỉ cấp cho người dùng đã đăng nhập có quyền đọc tài liệu tương ứng; không cấp URL tài liệu chưa shareable cho student. Chưa có script upload vòng này. Hạn mức dịch vụ cần kiểm tra trước triển khai; 50 MiB là cấu hình của dự án, không là xác nhận gói cloud.

## Đăng ký qua invitation

`supabase/config.toml` tắt auth.enable_signup và auth.email.enable_signup; invite-user đặt verify_jwt=false để người chưa đăng nhập có thể dùng mã. Khi triển khai project có sẵn, phải kiểm tra cấu hình Auth trên project đích thực sự tắt public signup; file local không tự thay đổi cấu hình project từ xa.

POST /functions/v1/invite-user nhận JSON code/email/password/display_name. Body tối đa 16 KiB, mã dài 16–256 ký tự không có khoảng trắng ngoài, password 8–128 ký tự, email tối đa 254 ký tự, display_name không rỗng và tối đa 100 ký tự. Hàm tính SHA-256 bằng Web Crypto rồi gọi claim_invitation bằng service role lấy từ environment. RPC dùng một UPDATE có điều kiện used_at/used_by IS NULL, expires_at còn hiệu lực và revoked_at IS NULL. PostgreSQL khóa hàng và kiểm tra lại điều kiện khi hai request cạnh tranh, chỉ một request nhận mã thành công.

Claim đánh dấu used_at **trước** gọi Auth Admin API; sau tạo user, finish_invitation gắn used_by bằng điều kiện ID + thời điểm claim. Như vậy cùng mã không tạo được hai user đồng thời. Không thể có một transaction ACID bao trùm HTTP Auth và PostgreSQL: nếu timeout/crash hoặc kết quả tạo user không chắc chắn, mã giữ trạng thái đã claim (used_at có giá trị, used_by null), không tự mở lại để tránh tạo trùng. Quản trị viên cần đối chiếu Auth users trước khi khôi phục mã bị treo. Lỗi chắc chắn email_exists/weak_password/email_address_invalid giải phóng claim bằng compare-and-set; không xóa user tự động. Nếu tạo user thành công nhưng bước finish lỗi, user có thể đã tồn tại và mã vẫn bị khóa; trả server_error và cần đối chiếu quản trị. Không tuyên bố rollback giao dịch qua HTTP.

Hàm không ghi code/password/key/email vào log. CORS cho phép POST/OPTIONS không kèm credentials; code là bằng chứng ủy quyền phía server. Không có rate limiter phân tán vòng này; cần cấu hình giới hạn request tại gateway trước mở Internet và dùng mã ngẫu nhiên đủ mạnh. Timeout HTTP mỗi lệnh 15 giây. Không bật email công khai; Auth Admin tạo user email_confirm=true theo hợp đồng để client đăng nhập ngay sau thành công.

| Kết quả | HTTP / JSON |
| --- | --- |
| Thành công | 200 {"ok":true} |
| Input sai | 400 {"error":"invalid_request"} |
| Mã không hợp lệ/hết hạn/thu hồi/đã dùng | 403 {"error":"invalid_or_expired_code"} |
| Email đã tồn tại | 409 {"error":"email_taken"} |
| Thiếu cấu hình/lỗi server/kết quả HTTP không rõ | 500 {"error":"server_error"} |

## Kiểm tra sau khi có môi trường local

Áp dụng lần lượt 202612150001_initial_schema.sql, 202612150002_invitation_claim.sql và 202612150003_shareable_documents.sql trên Supabase PostgreSQL sạch đã có auth/storage schemas. Chạy `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls.sql` trong môi trường đã cấp quyền. Bộ kiểm tra chạy trong transaction và rollback: metadata không gán admin, A không đọc/sửa progress B, cập nhật progress/name chính mình thành công, student không tự đổi role cả khi được grant cột rộng, anonymous không đọc nội dung, student không sửa nội dung, admin có quyền nội dung nhưng không đọc progress người khác, student không đọc Storage khi tài liệu chưa shareable nhưng đọc được tài liệu shareable, admin đọc được cả hai và có quyền ghi, RPC claim chỉ service_role, mã chỉ claim một lần và không nhận mã hết hạn. Cần thêm kiểm thử cạnh tranh với hai kết nối DB và kiểm thử Storage/HTTP trên Supabase local trước triển khai; bộ SQL một kết nối không chứng minh kiểm thử race thật.

`node --test --test-isolation=none supabase/functions/invite-user/index.test.mjs` chạy 14 kiểm tra handler TypeScript bằng Node với Deno.env và toàn bộ HTTP được mock. Đã chạy thành công: hash server-side, ánh xạ lỗi, input, claim/finalize, timeout fail-closed và hai request đồng thời với claim giả lập. Đây không thay thế Deno check hoặc kiểm thử PostgreSQL/Auth/Storage thực tế. Chế độ không tạo child process dùng để tương thích sandbox Windows.

Strict TypeScript cũng đã kiểm tra thành công bằng compiler có sẵn ở frontend worktree (chỉ đọc), với lệnh `node "E:\dự án học AI-agy\frontend\node_modules\typescript\bin\tsc" --noEmit --strict --target es2022 --module esnext --lib es2023,dom supabase\tests\deno-env.d.ts supabase\functions\invite-user\index.ts`. File deno-env.d.ts chỉ khai báo các API runtime dùng trong bước kiểm tra tĩnh, không thay runtime Deno thật.
