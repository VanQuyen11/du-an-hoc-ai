# Cơ sở dữ liệu và phân quyền

Trạng thái bàn giao vòng 7: migrations 0001–0005 đã được áp dụng theo thông tin của chủ dự án; 0006 đang chuẩn bị áp dụng. Migration 0007 bên dưới mới được viết trong worktree, chưa áp dụng vào database thật. Các ghi chú trạng thái ở các vòng cũ được giữ làm lịch sử.

Trạng thái vòng 2: đã viết migration 0004, RPC quiz/SM-2, kiểm tra SQL, pilot nội dung 30 bài và sync mặc định dry-run. **Chưa áp dụng migration**, chưa tạo Supabase project, chưa liên hệ dịch vụ cloud. Máy chưa có Supabase CLI, PostgreSQL/psql hoặc Deno; không có credentials. Bộ SQL chưa được thực thi nên không khẳng định RLS/RPC đã qua kiểm tra tích hợp database. Python chạy bằng `.venv/Scripts/python.exe`; bộ scripts và 14 kiểm tra Node handler đã chạy thành công; kết quả kiểm tra mới nhất ghi trong báo cáo bàn giao.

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
| quizzes | id UUID, lesson_id NOT NULL → lessons CASCADE | title NOT NULL, kind practice/chapter_test mặc định practice, position |
| questions | id UUID, quiz_id → quizzes CASCADE; source_document_id → documents | type single/multiple/true_false, prompt NOT NULL, explanation, difficulty, page_start/page_end, position |
| question_options | id UUID, question_id → questions CASCADE | label NOT NULL, is_correct boolean NOT NULL, position |
| quiz_attempts | id UUID, user_id → auth.users CASCADE, quiz_id → quizzes | correct ≥ 0, total > 0, correct ≤ total, score 0–100, submitted_at mặc định now() |
| quiz_answers | PK(attempt_id, question_id); attempt_id → quiz_attempts CASCADE; question_id → questions | selected_option_ids UUID[] NOT NULL, is_correct boolean NOT NULL |
| flashcards | id UUID, lesson_id → lessons CASCADE; owner_id nullable → auth.users CASCADE; source_document_id nullable → documents | front/back NOT NULL; owner_id NULL là thẻ chung; citation nullable, created_at |
| flashcard_reviews | PK(user_id, flashcard_id); user_id → auth.users CASCADE; flashcard_id → flashcards CASCADE | ease ≥ 1,3 mặc định 2,5; interval_days/repetitions ≥ 0 mặc định 0; due_at NOT NULL mặc định now(); last_rating, reviewed_at |
| notes | id UUID, user_id → auth.users CASCADE, lesson_id → lessons CASCADE | video_seconds nullable ≥ 0; body_md NOT NULL mặc định rỗng; created_at, updated_at |

Không có bảng chapters. Thời lượng, timestamp video, dung lượng và vị trí không âm. page_count dương khi có giá trị; DOCX có thể null. Những trường chưa có bằng chứng để trích xuất để null/chuỗi rỗng/mảng rỗng theo kiểu dữ liệu. Đầu ra `data/processed/courses.json` có mảng theo bảng, UUID ổn định; timestamp mặc định DB cấp khi import. Chưa nhập dữ liệu hoặc upload tài liệu.

Index hỗ trợ thứ tự course/module/lesson/quiz/question/option, FK truy ngược, attempts theo user và submitted_at, reviews theo user và due_at, notes theo user/lesson và cards theo owner/lesson. updated_at tự cập nhật trên courses, learning_progress và notes. Trigger sau insert auth.users tạo profiles với role student, bỏ qua role trong user_metadata. Citation question/flashcard phải hoặc NULL cả document/start/end, hoặc đủ ba trường với 1 ≤ start ≤ end ≤ page_count đã biết. Trigger dùng khóa SHARE khi kiểm tra trang; không cho đổi page_count làm hỏng citation bài, câu hỏi hoặc thẻ hiện có.

## RLS và quyền SQL

Mọi bảng public trên đều bật RLS. Hàm is_admin() SECURITY DEFINER có search_path rỗng, đọc profile theo auth.uid() để tránh policy đệ quy; chỉ authenticated/service_role được gọi.

| Dữ liệu | Anonymous | Student | Admin |
| --- | --- | --- | --- |
| Nội dung courses/modules/lessons/documents/lesson_sources/videos/lesson_videos | Không đọc/ghi | Đọc | Đọc/ghi |
| Profile | Không | Đọc profile mình, cập nhật display_name của mình | Đọc profiles, cập nhật display_name của mình |
| learning_progress | Không | Chỉ hàng của chính mình, cả đọc/ghi/xóa | Chỉ hàng của chính mình |
| invitations | Không | Không | Đọc, tạo mã mới với created_by=self, thu hồi bằng revoked_at |
| quizzes | Không | Đọc | Đọc/ghi |
| questions | Không | Đọc mọi cột trừ explanation | Cùng quyền đọc, được INSERT/UPDATE/DELETE qua RLS admin |
| question_options | Không | Chỉ SELECT id, question_id, label, position | Cùng quyền đọc, được INSERT/UPDATE/DELETE qua RLS admin |
| quiz_attempts / quiz_answers | Không | Chỉ đọc attempt của mình và answers thuộc attempt đó | Cùng quy tắc owner; không đọc hoạt động sinh viên khác |
| flashcards | Không | Đọc thẻ chung/thẻ mình; tạo/sửa/xóa thẻ cá nhân mình | Thêm quyền quản lý thẻ chung; không đọc thẻ riêng người khác |
| flashcard_reviews | Không | Chỉ đọc review mình; ghi qua RPC | Cùng quy tắc owner/RPC |
| notes | Không | Chỉ hàng mình, mọi thao tác | Cùng quy tắc owner |

Authenticated chỉ được UPDATE cột display_name trên profiles. Trigger protect_profile_role còn chặn đổi role dù sau này có cấp quyền cột rộng hơn. Mọi đổi role chỉ qua service_role hoặc tài khoản quản trị DB postgres/supabase_admin; admin đăng nhập không tự đổi role hay thăng quyền người khác qua API. Cấp admin đầu tiên cần thao tác DB tin cậy sau khi tạo tài khoản, không lấy role từ client.

Mã mời chỉ lưu SHA-256 của mã ngẫu nhiên đủ entropy, không lưu mã thô. Admin không sửa code_hash, used_at, used_by qua UPDATE; chỉ service_role gọi được RPC claim/finish/release. Không dùng service role key trong trình duyệt. `.env.example` chỉ có tên biến rỗng; frontend chỉ dùng VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY.

## Storage riêng tư

Quyết định hiện hành của chủ sở hữu: **không upload tài liệu gốc**, kể cả khi sau này có cờ shareable. Chỉ đồng bộ nội dung giảng dạy mới bằng tiếng Việt cùng document id và trang tham chiếu. Repo GitHub công khai; toàn bộ data/ được Git bỏ qua, bài/quiz/thẻ sinh không được commit. Kế hoạch upload bản gốc là **0 file, 0 byte**; script sync không có API Storage và ép metadata documents.shareable=false.

Bucket documents có public=false, giới hạn cấu hình 50 MiB/file. Policy của migration 0003 giữ nguyên theo phạm vi được giao: student chỉ SELECT đối tượng có metadata storage_path khớp và shareable=true; admin đọc được đối tượng trong bucket. Policy đó không cấp phép upload theo quyết định nội dung hiện hành. Anonymous không có policy đọc; chỉ admin có policy ghi. Không tạo file hoặc signed URL bằng sync. Hạn mức dịch vụ cần kiểm tra trước triển khai; 50 MiB là cấu hình của dự án, không là xác nhận gói cloud.

## RPC vòng 2 và quyền cột

Migration 0004 thu hồi quyền bảng mặc định trước khi cấp SELECT theo danh sách cột trên questions và question_options. Không cấp SELECT toàn bảng rồi chỉ REVOKE một cột, vì quyền toàn bảng sẽ vẫn cho đọc. `SELECT *` hai bảng này bị từ chối đối với authenticated, kể cả admin đăng nhập. Client phải liệt kê các cột công khai. is_correct và explanation chỉ được đọc qua service role hoặc kết quả submit RPC; không dùng service role trong trình duyệt. Quyền admin INSERT/UPDATE/DELETE vẫn được kiểm soát bằng is_admin() trong RLS.

Ba hàm có SECURITY DEFINER, `set search_path = ''`, dùng auth.uid() và chỉ authenticated có EXECUTE; PUBLIC/anon/service_role không được EXECUTE. Mọi tên bảng đều chỉ rõ schema. quiz_attempts, quiz_answers, flashcard_reviews không có quyền ghi trực tiếp cho authenticated hoặc service_role và không có policy ghi. Các hàm ghi với quyền chủ sở hữu DB; chủ sở hữu DB vẫn có khả năng bảo trì tin cậy. Trigger bảo vệ page_count dùng SECURITY DEFINER để kiểm tra cả citation trên thẻ cá nhân không hiện qua RLS của admin.

`submit_quiz_attempt(p_quiz_id uuid, p_answers jsonb) returns jsonb` kiểm tra mảng input, question thuộc quiz, mỗi question xuất hiện tối đa một lần và mọi option thuộc đúng question. Option lặp được coi như một phần tử tập hợp; thứ tự không ảnh hưởng. Khóa SHARE quiz/questions/options hiện có trong lúc chấm. Từng question của quiz được ghi một quiz_answers, kể cả không trả lời (mảng rỗng và sai); phải chọn đúng toàn bộ tập đáp án, không có điểm một phần. Quiz rỗng hoặc question không có đáp án đúng bị từ chối. Một transaction tạo attempt/answers, tính score=round(100×correct/total,2), và trả attempt_id/correct/total/score/results. Mỗi result gồm question_id, is_correct, correct_option_ids, explanation và source_document_id/page_start/page_end, kể cả câu chưa trả lời. Client chỉ gửi question_id/option_ids; điểm do server tính.

`review_flashcard(p_flashcard_id uuid, p_rating text) returns public.flashcard_reviews` chỉ chấp nhận thẻ chung hoặc thẻ caller sở hữu. INSERT ON CONFLICT và khóa FOR UPDATE theo khóa user/card tuần tự hóa hai review đồng thời, tránh mất cập nhật. Interval được làm tròn gần nhất bằng PostgreSQL round(), tối thiểu 1 ngày; ease mới áp dụng cho các lần sau, tính interval lần này dùng ease cũ. hard/good/easy tăng repetitions một; again đặt về 0. good dùng 1 ngày ở repetitions cũ 0, 6 ngày ở 1, còn lại round(interval×ease). easy lấy interval của good rồi round(×1,3), ease +0,15; hard round(interval×1,2), ease −0,15; again 1 ngày, ease −0,2. Ease không dưới 1,3. due_at=now()+interval_days; reviewed_at và last_rating được cập nhật. Một easy ở lần đầu cho round(1×1,3)=1 ngày theo quy tắc làm tròn này; không dùng lịch 4 ngày của thuật toán khác.

| Chuỗi kiểm tra | repetitions | interval_days | ease |
| --- | ---: | ---: | ---: |
| Thẻ mới → again | 0 | 1 | 2,3 |
| Tiếp hard | 1 | 1 | 2,15 |
| Thẻ mới khác → good | 1 | 1 | 2,5 |
| Good lần 2 | 2 | 6 | 2,5 |
| Good lần 3 | 3 | 15 | 2,5 |
| Tiếp easy | 4 | 49 | 2,65 |
| Tiếp hard | 5 | 59 | 2,5 |

`get_review_queue(p_limit int default 20) returns setof public.flashcards` lọc bằng cùng điều kiện đọc; lấy review caller đến hạn trước theo due_at, rồi thẻ chưa review, với created_at/id làm thứ tự ổn định. Thẻ review trong tương lai bị loại. Limit phải 1–1000. Không đọc hoặc ghi lịch review của người khác.

## Authoring, validation và sync

`scripts/author_content.py` đọc bản thảo đã biên tập ở data/authoring/module-01.json, đọc lại các trang nguồn, gắn UUIDv5 và provenance SHA-256, tạo 30 JSON tại data/processed/content/module-01/. Nội dung bản thảo cũng chỉ nằm trong data/. `scripts/content_schema.json` mô tả cấu trúc theo JSON Schema 2020-12; validator không cần thư viện mới, triển khai đúng tập keyword schema này sử dụng ($ref nội bộ, type, enum, const, properties/required/additionalProperties, items/uniqueItems, bounds, pattern và UUID). Nó không phải trình JSON Schema tổng quát cho schema tùy ý. Validator còn kiểm tra identity/sources với courses.json, mọi loại page range, prerequisites sớm hơn trong cùng course, số đáp án đúng, citation cuối mục, bản kê trường trống, trùng ID và chuỗi sao chép dài nhất. Schema cho phép trường sư phạm rỗng khi nguồn không đủ; trường rỗng phải được ghi trong empty_fields. Báo cáo hiện có 150 câu, 150 thẻ, longest_copy=12, failures=0.

`scripts/sync_to_supabase.py` chỉ lập upsert cho 11 bảng nội dung: courses, modules, documents, lessons, lesson_sources, videos, lesson_videos, quizzes, questions, question_options, flashcards chung. Các PK ghép dùng on_conflict tương ứng, UUID giữ từ manifest/authoring. Không đọc/ghi profiles/invitations/learning_progress/quiz_attempts/quiz_answers/flashcard_reviews/notes; truy vấn flashcards từ xa luôn lọc owner_id IS NULL. Collision giữa UUID thẻ chung định import và thẻ cá nhân không ghi đè được thẻ cá nhân. Không xóa hàng; không gửi file. Lesson chưa biên tập chỉ gửi id/module_id/slug/title/position, bỏ trường sư phạm: không gửi raw extraction vòng 1, giữ nguyên nội dung server nếu đã có; hàng mới dùng mặc định DB. Các batch được nhóm theo cùng tập cột để PostgREST chấp nhận các lesson đã/chưa biên tập khác nhau.

Mặc định offline dry-run giả định target trống nếu không có `--existing <snapshot.json>`, nên số insert/update không phải số đo database thật. `--write-snapshot data/...json` xuất trạng thái nội dung dự kiến để kiểm tra lần hai. Chạy thực tế bắt buộc `--apply`, SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY; script đọc trạng thái các bảng nội dung, so sánh rồi POST upsert các hàng thay đổi theo lô 100, không phải transaction nguyên tử xuyên bảng. Riêng thẻ chung INSERT bỏ qua conflict rồi PATCH có điều kiện owner_id IS NULL, tránh ghi đè thẻ cá nhân được tạo cạnh tranh giữa preflight và write; không khớp điều kiện thì dừng. Có thể chạy lại sau lỗi vì khóa ổn định. Không retry tự động POST khi kết quả mạng không rõ; lần chạy sau đọc lại trạng thái rồi lập kế hoạch. Không ghi key ra log. **Chưa chạy --apply**.

Dry-run target trống: courses 1, modules 10, documents 49, lessons 180, lesson_sources 180, videos 0, lesson_videos 0, quizzes 30, questions 150, question_options 420, flashcards 150. Lần hai với projected snapshot: 0 insert, 0 update, 1.170 hàng không đổi. Kết quả là mô phỏng offline, không phải xác nhận import Supabase.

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

Áp dụng lần lượt migrations 0001–0004 trên Supabase PostgreSQL sạch đã có auth/storage schemas. Chạy `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls.sql` trong môi trường đã cấp quyền. Bộ kiểm tra chạy trong transaction và rollback: giữ kiểm tra vòng 1 và `\ir round2.sql` kiểm tra cột bí mật bị từ chối, attempt không thể ghi trực tiếp, chấm đúng/sai một phần/bỏ trống, thứ tự/lặp option theo tập hợp, option sai question, JSON null, isolation A/B cho notes/attempts/answers/reviews, note updated_at, CRUD thẻ cá nhân, cấm sửa/tạo thẻ chung, admin quản lý thẻ chung, các bước SM-2 ở bảng trên, ease floor, invalid rating, quyền đọc card, due/never/future queue và anonymous RPC. Cần thêm kiểm thử cạnh tranh với hai kết nối DB và Storage/HTTP trên Supabase trước triển khai; bộ SQL một kết nối không chứng minh kiểm thử race thật.

`node --test --test-isolation=none supabase/functions/invite-user/index.test.mjs` chạy 14 kiểm tra handler TypeScript bằng Node với Deno.env và toàn bộ HTTP được mock. Đã chạy thành công: hash server-side, ánh xạ lỗi, input, claim/finalize, timeout fail-closed và hai request đồng thời với claim giả lập. Đây không thay thế Deno check hoặc kiểm thử PostgreSQL/Auth/Storage thực tế. Chế độ không tạo child process dùng để tương thích sandbox Windows.

Strict TypeScript cũng đã kiểm tra thành công bằng compiler có sẵn ở frontend worktree (chỉ đọc), với lệnh `node "E:\dự án học AI-agy\frontend\node_modules\typescript\bin\tsc" --noEmit --strict --target es2022 --module esnext --lib es2023,dom supabase\tests\deno-env.d.ts supabase\functions\invite-user\index.ts`. File deno-env.d.ts chỉ khai báo các API runtime dùng trong bước kiểm tra tĩnh, không thay runtime Deno thật.

## Tìm kiếm và quản trị (migration 0005)

Migration `202612150005_search_admin.sql` bổ sung `profiles.locked_at timestamptz` (NULL là hoạt động), `is_active()` và cập nhật `is_admin()` để loại tài khoản bị khóa. Người dùng chỉ có quyền cập nhật `display_name`, không có quyền đổi `locked_at` hoặc `role`.

Các bảng lessons, modules, courses, documents, videos, notes và flashcards có hai cột generated: `search_vector tsvector` và `search_title text`, cùng GIN index full-text/trigram. `search_fold(text)` là wrapper IMMUTABLE quanh dictionary unaccent, chuyển về chữ thường; chỉ mục dùng cấu hình `simple`. Trường được tìm: title/summary/content_md của lessons; title/description của modules và courses; title của documents; title/channel của videos; body_md của notes; front/back của flashcards. Không lập chỉ mục câu hỏi, đáp án hoặc explanation. Không sửa dictionary unaccent khi chưa xây lại các cột generated và chỉ mục.

`search_all(q text, kinds text[] default null, limit_n int default 20)` là SECURITY INVOKER, áp dụng RLS của người gọi. Các kind: lesson, module, course, document, video, note, flashcard. Từ khóa sau trim dài 1–200 ký tự, limit được giới hạn 1–100; truy vấn tối đa 64 ký tự có fallback pg_trgm trên search_title. Kết quả gồm kind/id/title/snippet và course_slug/module_slug/lesson_slug. Snippet được bỏ dấu trước ts_headline, dùng marker `[[hit]]` / `[[/hit]]`; trình duyệt tách marker thành text và mark, không chèn HTML. Documents/videos gắn tới bài đầu tiên theo id khi có liên kết; nội dung chưa gắn bài được mở trong thư viện khóa học. Anonymous và tài khoản bị khóa nhận tập rỗng. Notes chỉ của caller, flashcards chỉ thẻ chung hoặc của caller, kể cả caller là admin.

| RPC quản trị | Hợp đồng |
| --- | --- |
| admin_create_invitation(days int default 7) | days nguyên 1–30; sinh code URL-safe 64 ký tự từ hai UUID ngẫu nhiên phía server, lưu SHA-256 hex; trả id/code/expires_at một lần |
| admin_revoke_invitation(invitation_id uuid) | Chỉ đặt revoked_at khi chưa used_at/used_by và chưa thu hồi; trả boolean |
| admin_list_invitations() | id, created_by, expires_at, revoked_at, used_at, used_by, status; status là active/used/expired/revoked; claim chưa finish được coi là used |
| admin_list_users() | id, display_name, role, created_at, locked_at, last_activity = max learning_progress.updated_at; có index user_id/updated_at |
| admin_overview() | Số courses/modules/lessons/quizzes/questions/flashcards/videos/documents, tổng metadata.size trong bucket documents, video_status theo status |

Tất cả RPC quản trị là SECURITY DEFINER với `set search_path = ''`, tự kiểm tra `is_admin()`; chỉ authenticated được EXECUTE, PUBLIC/anon/service_role bị thu hồi. authenticated không còn INSERT/UPDATE/DELETE invitations trực tiếp và chỉ SELECT các cột không chứa code_hash; thao tác mời đi qua RPC. Các RPC claim_invitation/finish_invitation/release_invitation vẫn chỉ service_role được gọi.

Policy RESTRICTIVE `active_account` yêu cầu `is_active()` cho mọi thao tác authenticated trên nội dung học, learning_progress, notes, flashcards, flashcard_reviews, quiz_attempts và quiz_answers. Policy `active_storage_account` thêm điều kiện này cho bucket documents. Các policy owner/admin hiện có tiếp tục áp dụng, không được mở rộng. submit_quiz_attempt, review_flashcard và get_review_queue được định nghĩa lại với kiểm tra active ngay đầu hàm vì SECURITY DEFINER không chịu RLS của caller. Quyền ghi trực tiếp attempts/answers/reviews vẫn bị thu hồi.

`admin-users` nhận POST JSON `{action: "lock" | "unlock", user_id: UUID}`, giới hạn body 16 KiB, timeout mỗi HTTP 15 giây, hỗ trợ OPTIONS và CORS giống invite-user. verify_jwt=false ở gateway vì handler tự xác minh Bearer JWT qua Auth /user, rồi đọc profiles bằng service role trong environment; yêu cầu caller là admin hoạt động. Không cho thao tác lên chính mình hoặc admin khác. Handler dùng GoTrue Admin PUT /users/:id với ban_duration=876000h khi khóa, "none" khi mở. Khóa ghi locked_at trước khi ban; mở gỡ ban trước khi xóa locked_at. HTTP lỗi/timeout không tự xóa khóa: caller nhận server_error, có thể thử lại thao tác để đồng bộ. Điều kiện PATCH role=student ngăn cập nhật profile admin. Hai dịch vụ không có transaction chung; một lỗi giữa chừng có thể cần admin chạy lại. Token cũ vẫn bị chặn bởi kiểm tra active trong PostgreSQL.

Frontend có /admin với 5 tab, guard và nav chỉ cho admin; server luôn kiểm tra quyền. Sửa lessons chỉ title/summary/content_md; preview dùng LessonMarkdown. Videos chỉ nhận HTTPS URL thuộc YouTube/youtu.be và chuẩn hóa thành youtube_id 11 ký tự; gắn bổ sung bằng lesson_videos, không đổi policy admin ghi nội dung. /register?code=... điền sẵn mã mời. /search?q=... và palette Ctrl+K/Cmd+K dùng debounce 250 ms, filter loại, marker highlight an toàn và điều hướng bàn phím.

`supabase/tests/round4.sql` là bộ kiểm tra riêng trong transaction/rollback, chạy sau migrations 0001–0005: isolation tìm kiếm student/admin, bỏ dấu và route, anonymous, quyền RPC quản trị, hash/expiry/revoke của lời mời, tài khoản khóa không ghi progress/notes/cards hoặc gọi RPC quiz/review. Chưa chạy bộ SQL vì môi trường chưa có PostgreSQL/Supabase. Handler có kiểm tra mock tại `supabase/functions/admin-users/index.test.mjs`; dùng `node --test --test-isolation=none` khi sandbox Windows chặn child process. Các kiểm tra mock không thay thế kiểm tra Auth/Postgres thực tế.

## Nhóm học tập (migration 0006)

Migration mới `202612150006_groups.sql` bổ sung các bảng dưới đây; không sửa migrations 0001–0005 đã áp dụng.

| Bảng | Dữ liệu và giới hạn |
| --- | --- |
| study_groups | id, owner_id, name (1–100 ký tự sau trim), description (tối đa 2.000), invite_code_hash (SHA-256 hex), invite_expires_at (NULL: không hết hạn), created_at |
| group_members | Khóa chính group_id/user_id; progress_shared mặc định false; joined_at |
| group_threads | group_id, lesson_id, author_id; title 1–200, body_md 1–20.000; is_question; accepted_comment_id; created_at/updated_at |
| group_comments | thread_id, author_id, parent_id; body_md 1–10.000; created_at/updated_at; chỉ một cấp trả lời |
| group_note_shares | Khóa chính group_id/note_id, user_id, created_at; chỉ chia sẻ ghi chú caller sở hữu |
| group_goals | group_id, title 1–300, module_id tùy chọn, due_date; module_id NULL tính trên tất cả bài học |

Tất cả bảng bật RLS và có policy RESTRICTIVE `active_account` cho mọi thao tác authenticated. `is_group_member(uuid)`, `is_group_owner(uuid)` và `can_read_group_thread(uuid)` là SECURITY DEFINER STABLE với `set search_path = ''`, kiểm tra tài khoản hoạt động. Các RPC SECURITY DEFINER cũng đặt search_path rỗng; chỉ authenticated được EXECUTE. Anonymous không có quyền đọc bảng hoặc gọi RPC nhóm.

Thành viên được đọc nhóm, danh sách thành viên, thảo luận, bình luận, liên kết chia sẻ ghi chú và mục tiêu trong nhóm. Tác giả đang là thành viên được sửa/xóa bài hoặc bình luận của mình. Chỉ cấp INSERT/UPDATE các cột nội dung cần thiết; client không được đổi tác giả, nhóm, bài học, quan hệ trả lời hay đáp án trực tiếp. Chủ nhóm quản lý mục tiêu và có thể xóa nhóm. Admin hoạt động được liệt kê/xóa bất kỳ nhóm, bài viết hoặc bình luận; quyền kiểm duyệt không mở quyền đọc ghi chú cá nhân hay lịch sử học tập. Các index phục vụ membership theo user, threads theo group/lesson/time, comments theo thread/time, shares theo note/member và goals theo group/date.

Khóa ngoại deferred `study_groups(id, owner_id)` tới `group_members(group_id,user_id)` bảo đảm chủ nhóm luôn có membership. Group, member và nội dung phụ thuộc được dọn bằng cascade khi xóa nhóm. Xóa membership cũng thu hồi mọi liên kết ghi chú người đó chia sẻ trong nhóm. Xóa bài viết xóa các bình luận; xóa bình luận cha xóa trả lời, và đáp án được chọn tự về NULL nếu bình luận đó bị xóa. Trigger kiểm tra parent thuộc cùng thread và chưa phải trả lời; grant chỉ cho sửa body nên không thể tạo chu trình bằng UPDATE.

| RPC | Hợp đồng |
| --- | --- |
| create_study_group(p_name, p_description default '') | Tạo nhóm và membership chủ nhóm trong cùng transaction; trả group_id/code một lần; mã mặc định hết hạn sau 7 ngày |
| join_study_group(p_code) | Nhận mã hex 64 ký tự, hash phía server; từ chối mã sai/thu hồi/hết hạn; tham gia lại khi đã là thành viên là idempotent |
| rotate_group_code(p_group_id, p_days default 7, p_revoke default false) | Chỉ chủ nhóm; p_days 1–30 hoặc NULL để không hết hạn; sinh mã mới và vô hiệu mã cũ; p_revoke=true đặt hash NULL, trả NULL |
| transfer_group_ownership(p_group_id, p_user_id) | Chỉ chủ nhóm; đích phải là thành viên hoạt động; chuyển quyền và thu hồi mã mời cũ |
| remove_group_member(p_group_id, p_user_id) | Thành viên tự rời hoặc chủ nhóm xóa thành viên; cấm xóa membership chủ nhóm trước khi chuyển quyền/xóa nhóm; khi chủ nhóm xóa người khác, thu hồi mã mời hiện tại để ngăn tham gia lại bằng mã cũ |
| mark_group_answer(p_thread_id, p_comment_id) | Tác giả thread hoặc chủ nhóm, đang là thành viên; chỉ thread câu hỏi; comment phải thuộc thread; NULL để bỏ chọn |
| get_group_members(p_group_id) | Chỉ thành viên; user_id/display_name/progress_shared/joined_at; không mở RLS profiles hoặc lộ email |
| get_group_shared_notes(p_group_id) | Chỉ thành viên; trả note_id/user_id/lesson_id/body_md/created_at của các ghi chú đã chủ động chia sẻ; bỏ qua tài khoản chia sẻ bị khóa |
| get_group_goal_progress(p_group_id) | Chỉ thành viên; goal_id/user_id/completed/total; chỉ đếm bài hoàn thành cho thành viên đang opt-in và hoạt động; không trả điểm quiz, lịch sử hoặc trạng thái từng bài |

Các thao tác join/rotate/transfer/remove khóa hàng nhóm để tuần tự hóa thay đổi membership và mã mời. Join kiểm tra hạn mã sau khi lấy khóa hàng. Mã ngẫu nhiên sinh phía server từ hai UUID; chỉ SHA-256 được lưu. Column grant SELECT trên study_groups chỉ cho metadata an toàn, không cho đọc invite_code_hash kể cả admin; SELECT * bị từ chối. UI giữ mã trong state tạm và cho ẩn mã.

RLS của notes và learning_progress không thay đổi. Việc chia sẻ ghi chú là INSERT rõ ràng vào group_note_shares, thu hồi bằng DELETE; RPC đọc nội dung hiện tại của đúng ghi chú đã chia sẻ và xác minh lại chủ sở hữu. Mỗi thành viên tự bật/tắt progress_shared bằng column grant UPDATE trên membership của mình; mặc định tắt. Chỉ tổng số bài hoàn thành trong phạm vi mục tiêu được công bố khi bật. Khi tắt hoặc bị xóa khỏi nhóm, RPC không trả tiến độ của người đó.

Frontend có /groups, /groups/:groupId, panel Thảo luận theo bài học/nhóm và tab Nhóm trong quản trị. Nội dung thảo luận/bình luận/ghi chú chia sẻ dùng LessonMarkdown hiện có, không bật raw HTML. `search_all` được giữ nguyên: chưa thêm group threads/comments vì cần mở rộng hợp đồng kind và điều hướng tìm kiếm ngoài phạm vi các file được sở hữu trong vòng này; mọi bảo đảm và cấu hình search_path của migration 0005 được giữ nguyên.

`supabase/tests/round6.sql` chạy riêng sau migrations 0001–0006 bằng `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/round6.sql`, dùng BEGIN/ROLLBACK. Bộ kiểm tra gồm isolation non-member/member, ghi chú chưa chia sẻ, thu hồi chia sẻ/opt-in, quyền cột hash, mã sai/rotate/revoke/expire, trả lời một cấp, quyền chọn đáp án, chủ nhóm không được rời, mất quyền sau khi bị xóa, kiểm duyệt admin và tài khoản bị khóa. Chưa chạy SQL trong môi trường này: thiếu psql/Supabase CLI và Docker daemon không chạy. Không áp dụng migration vào database thật trong phiên này.

## Gia sư AI (migrations 0007, 0009)

Nguồn tri thức duy nhất là nội dung bài học đã biên soạn trong `lessons.content_md`. `lesson_sources` và `documents` chỉ cung cấp tên tài liệu, định danh và khoảng trang. Không đọc, gửi hoặc lưu văn bản tài liệu gốc; không sử dụng Storage, File Search hay upload file vào Gemini. Câu hỏi và trích đoạn bài học được gửi đến Google Gemini, có thông báo hiển thị trong tab “Gia sư AI”. Dữ liệu quiz tùy chọn chỉ lấy điểm và tên quiz của chính caller trong bài đang mở, qua JWT caller và RLS; không gửi câu trả lời hay dữ liệu người khác.

| Bảng | Khóa, nội dung và quyền |
| --- | --- |
| lesson_chunks | UUIDv5 id, lesson_id → lessons CASCADE, unique(lesson_id, position), heading, text là trích đoạn bài học, search_vector generated từ search_fold(heading + text), embedding extensions.vector(768). GIN full-text, HNSW cosine và index lesson/position. Chỉ authenticated hoạt động đọc; ghi qua service role. Khi content_md đổi, trigger xóa chunk cũ để chờ lập lại chỉ mục. |
| ai_settings | Một hàng id=true. enabled=true, user_daily_limit=20, global_daily_limit=300, max_concurrent=1, max_input_chars=2000, max_output_tokens=1024. Không cấp quyền bảng cho authenticated; chỉ admin hoạt động đọc/sửa qua RPC. Giới hạn cứng tương ứng 1000, 10000, 5, 2000, 1024; token tối thiểu 64. |
| ai_usage | PK(user_id, day), questions, input_tokens, output_tokens; ngày UTC. Caller hoạt động chỉ đọc hàng mình, kể cả admin; không ghi trực tiếp. RPC quản trị trả tổng, không công khai hàng cá nhân. |
| ai_requests | Lease nội bộ service role: id, user_id, lesson_id, day, question, mode, expires_at sau 3 phút. Không cấp quyền authenticated/anon. Xóa khi hoàn tất; lease quá hạn được dọn ở lần giữ chỗ tiếp theo. |
| ai_messages | id, user_id, lesson_id, role user/assistant, mode, content, citations JSON, created_at. Owner hoạt động đọc/xóa; không được tạo/sửa câu trả lời. Admin cũng không đọc lịch sử của người khác. Index user/lesson/thời điểm. |

Mọi bảng mới bật RLS, thu hồi quyền mặc định và có policy RESTRICTIVE `active_account`. Quyền đọc chunks liệt kê cột rõ ràng. Các RPC SECURITY DEFINER đều có `set search_path = ''` và quyền EXECUTE tường minh; không lấy user_id do trình duyệt tự nhận để xác định caller.

| RPC | Hợp đồng |
| --- | --- |
| retrieve_lesson_chunks(p_lesson_id, p_query, p_embedding, p_limit=6) | SECURITY INVOKER; anon hoặc tài khoản khóa trả tập rỗng. Full-text plainto_tsquery(simple, search_fold(query)) và cosine lấy tối đa 30 ứng viên mỗi loại/mỗi phạm vi; RRF = tổng 1/(60+rank). Ưu tiên bài đang mở, các bài khác cùng module, rồi các module khác cùng khóa; không vượt khóa học. Embedding NULL chạy lexical-only; nếu bài hiện tại không có kết quả lexical thì lấy các chunk đầu theo position của bài đó. Embedding khác NULL vẫn kiểm tra 768 chiều và giữ nguyên tiering/RRF. Trả chunk, tên bài/module, route slugs, metadata nguồn và score; limit chặn ở 12. |
| replace_lesson_chunks(p_lesson_id, p_content_md, p_chunks) | Chỉ service role. Khóa bài, so sánh nguyên văn content_md với nội dung đã đồng bộ, xác minh từng text là substring của bài, position liên tiếp. Advisory lock theo lesson; UPSERT và DELETE chunk thừa trong cùng transaction. Lỗi giữ nguyên chunk cũ, không sửa/xóa chunk bài khác. |
| ai_quota() | Caller hoạt động nhận remaining, daily_limit, max_input_chars, enabled; không lộ quota hay hoạt động người khác. |
| begin_ai_request(p_user_id, p_lesson_id, p_question, p_mode) | Chỉ service role, sau khi Edge xác minh caller. Khóa hàng settings để tuần tự hóa kiểm tra tổng toàn hệ thống, kiểm tra profile, bài/input/mode, lease và quota. Giữ chỗ + tăng ai_usage trong cùng transaction. |
| finish_ai_request(p_request_id, p_answer, p_citations, p_input_tokens, p_output_tokens) | Chỉ service role. Xóa lease một lần, cộng token nếu biết, ghi cặp user/assistant nguyên tử khi có answer, lease còn hạn và profile còn hoạt động. Gọi lại không nhân đôi lịch sử hoặc token. Lỗi Gemini chỉ giải phóng lease. |
| admin_ai_overview() | Admin hoạt động nhận settings, tổng lượt/token hôm nay và 7 ngày UTC gần nhất. |
| admin_update_ai_settings(p_settings) | Admin hoạt động cập nhật đủ sáu trường cấu hình; CHECK/NOT NULL chặn giá trị ngoài giới hạn. |

Quota tính mỗi yêu cầu đã được giữ chỗ, kể cả lỗi nhà cung cấp; không hoàn lượt tự động để tránh việc thử lại vượt giới hạn. Lease đồng thời tính xuyên ngày, tự hết hạn nếu Edge dừng đột ngột. Token chỉ cộng khi Gemini trả usageMetadata; không suy đoán số liệu thiếu. Bộ SQL một kết nối không thay thế kiểm thử race với hai kết nối thật.

`scripts/build_search_index.py` chỉ đọc `data/processed/content/module-*/*.json`, lấy id và content_md. Tách H2/H3 ngoài code fence, gộp đoạn ngắn khi vừa, chia cân bằng tối đa 600 từ; đề mục hoặc phần cuối ngắn có thể dưới 300 từ. UUIDv5 theo lesson/position. Mặc định dry-run hoàn toàn offline, không ghi cache; `--apply` mới gọi embedding và RPC thay thế từng bài sau khi có đủ vector. Dùng `.env` cục bộ qua cùng loader với backup, môi trường ghi đè `.env`: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY. Không đưa các khóa vào log hoặc frontend.

Embedding cố định `gemini-embedding-001`, outputDimensionality=768, RETRIEVAL_DOCUMENT khi lập chỉ mục, RETRIEVAL_QUERY cho câu hỏi. Cache `data/search_index/cache/<SHA-256>.json` chứa vector, khóa hash bao gồm model/task/dimensions/heading/text. Cache hợp lệ không gọi mạng. Vector được kiểm tra kích thước, giá trị hữu hạn/khác zero và chuẩn hóa trước lưu cache. Tốc độ tối đa khoảng 10 yêu cầu/phút; retry 429/5xx và lỗi mạng tối đa 5 lần, backoff 5/10/20/40 giây hoặc Retry-After tối đa 120 giây. Hạn mức thực tế còn phụ thuộc project Google. Mỗi lần thay bài là một RPC nguyên tử, giới hạn payload theo batch_rows hiện có (100 chunk/512 KiB); bài vượt giới hạn dừng và giữ chỉ mục cũ. Không xóa nội dung của bài không có bản biên soạn hoặc bản rỗng. Worktree hiện không có thư mục dữ liệu thật nên chưa chạy lập chỉ mục thực tế.

`ai-tutor` đăng ký verify_jwt=false vì tự kiểm tra Bearer qua `/auth/v1/user`, sau đó kiểm tra profile hoạt động bằng service role. POST JSON tối đa 16 KiB: lesson_id UUID, question ≤2000 ký tự, mode explain/socratic/practice/exam/revision, include_weak_areas boolean tùy chọn. Không chấp nhận trường context/user_id tùy ý. CORS POST/OPTIONS, Cache-Control no-store; timeout tổng xử lý HTTP 110 giây, mỗi REST 15 giây, mỗi Gemini 45 giây, giải phóng lease tối đa thêm 15 giây. GEMINI_API_KEY chỉ lấy từ function secrets qua environment, gửi header x-goog-api-key, không ghi log. Chỉ dùng hai model sinh được cấu hình cố định bên dưới với cùng key; không thay đổi cấu hình thanh toán.

Khi embedding câu hỏi gặp 429, 5xx, timeout hoặc vector không hợp lệ, Edge tiếp tục truy xuất với p_embedding=NULL. Lập chỉ mục dùng chung hạn mức embedding hằng ngày của project. Hạn mức sinh câu trả lời được xử lý riêng: Gemini 429 trả HTTP 503 provider_quota và frontend hiển thị “Gia sư AI đã hết hạn mức miễn phí hôm nay, vui lòng thử lại sau.”; quota_exceeded chỉ dành cho hạn mức lượt hỏi do begin_ai_request kiểm tra. Yêu cầu lỗi vẫn được ghi token đã biết và giải phóng lease.

Context JSON giới hạn 14.000 ký tự, tối đa 6 chunk, mỗi chunk tối đa 5.000 ký tự và 4 metadata nguồn. System instruction cố định theo mode, coi mọi text/metadata truy xuất là dữ liệu không đáng tin cậy; không nội suy chunk vào system instruction. Gemini `gemini-3.5-flash` trả structured JSON, thinkingBudget=0, maxOutputTokens theo settings và không vượt 1024. Chỉ khi HTTP 503/quá tải mới chờ 500 ms và thử lại Flash một lần; nếu lần thử lại vẫn 503 thì gọi `gemini-3.5-flash-lite` đúng một lần, bỏ hoàn toàn thinkingConfig. Cả hai dùng cùng key free tier với hạn mức hằng ngày riêng; Flash 429 chuyển ngay sang Lite đúng một lần, không thử lại Flash và không gửi thinkingConfig, chỉ khi Lite cũng trả 429 mới trả HTTP 503 provider_quota; 400, lỗi mạng và các lỗi khác khi sinh câu trả lời không kích hoạt retry/fallback. Các model id tập trung trong constants của Edge Function. Câu trả lời có “Theo tài liệu” và “Kiến thức bổ sung”; Socratic chỉ gợi mở, không đáp án cuối cùng. Không có chunk thì server bắt buộc thông báo chưa đủ tài liệu. ID trích dẫn được server cấp từ rows đã truy xuất; chỉ ID được model sử dụng và khớp allowlist mới trả về/lưu. Tên tài liệu, trang và route lấy từ rows, không tin metadata model tạo. Link/HTML và marker trích dẫn ngoài allowlist được loại khỏi câu trả lời; Markdown hiển thị bằng LessonMarkdown hiện có.

| Kết quả | HTTP / error |
| --- | --- |
| Thành công | 200: content, citations, remaining; lịch sử được lưu trước khi trả thành công |
| Input không hợp lệ/vượt cấu hình | 400: invalid_request |
| Thiếu/sai JWT | 401: unauthorized |
| Profile thiếu/bị khóa | 403: forbidden |
| Quota cá nhân/toàn hệ thống | 429: quota_exceeded |
| Gemini 429 khi sinh câu trả lời | 503: provider_quota |
| Đang có đủ lease đồng thời | 429: concurrency_exceeded |
| AI tắt, thiếu secret, timeout, lỗi provider hoặc kết quả sai cấu trúc | 503: ai_unavailable |

Frontend giữ lịch sử theo user/bài, hiển thị quota, trạng thái chờ/lỗi, chip trích dẫn dẫn tới bài kèm tên tài liệu/trang, xóa lịch sử bài hiện tại và lưu câu trả lời thành flashcard cá nhân qua service hiện có. Page chỉ đổi import công cụ sang component trong features/ai-tutor để giữ đúng phạm vi sở hữu file. Tab “AI” trong quản trị hiển thị thống kê tổng và sửa cấu hình qua hai RPC admin; mọi quyền vẫn được kiểm tra trên server.

Kiểm tra SQL: sau migrations 0001–0007, chạy `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/round7.sql` (BEGIN/ROLLBACK). Bộ kiểm tra isolation history/usage, owner xóa history, cấm giả usage/assistant, quyền settings/admin/service RPC, active/locked/anon retrieval, quota/concurrency/idempotency/token, từ chối nội dung chưa đồng bộ và vô hiệu chunk cũ khi sửa bài. Sau migration 0009, chạy thêm `supabase/tests/round9.sql` (BEGIN/ROLLBACK) để kiểm tra lexical-only, fallback theo thứ tự chunk, tiering/RRF với vector, validation 768 chiều/query và quyền inactive/anon. Chưa thực thi SQL trong worktree vì không có PostgreSQL/psql/Supabase CLI/Deno. Các kiểm tra HTTP dùng mock, không gọi Gemini thật hoặc database thật.

## Báo cáo video lỗi (migration 0008)

`202612150008_video_reports.sql` tạo bảng `video_reports`: `id`, `reporter_id` (mặc định `auth.uid()`), `video_id`, `lesson_id`, `reason` (`unplayable`, `wrong_content`, `other`), `comment` tùy chọn tối đa 500 ký tự, `created_at`, `resolved_at`, `resolved_by`. Khóa ngoại giữ liên kết tới người báo cáo, video và bài học; policy INSERT yêu cầu video được gắn vào đúng bài học. Unique index có điều kiện bảo đảm mỗi người chỉ có một báo cáo chưa xử lý cho mỗi video, kể cả video xuất hiện ở nhiều bài học; có thể báo lại sau khi báo cáo trước đã được xử lý.

RLS cho người học gửi và đọc báo cáo của mình; admin hoạt động đọc tất cả và xử lý báo cáo đang mở. Policy RESTRICTIVE `active_account` chặn mọi thao tác của tài khoản khóa. Anonymous không có quyền. Column grants chỉ cho INSERT video/bài học/lý do/nhận xét và UPDATE `resolved_at`; client không thể giả danh người báo cáo, sửa nội dung hoặc tự gán người xử lý. Trigger kiểm tra admin và ghi thời gian xử lý cùng `auth.uid()` phía máy chủ; không mở lại báo cáo đã xử lý. Trạng thái video `unavailable` dùng quyền quản trị hiện có trên `videos`, độc lập với xử lý báo cáo.

Tab Video quản trị hiển thị báo cáo đang mở theo video, cho đánh dấu đã xử lý hoặc đặt video không khả dụng. Trình phát cho gửi báo cáo, giữ liên kết YouTube và đề xuất video đã xác minh khác của cùng bài khi không phát được. `supabase/tests/round8.sql` dùng BEGIN/ROLLBACK để kiểm tra isolation giữa người học, quyền xử lý của admin, tài khoản khóa, chống giả danh, giới hạn nhận xét và một báo cáo đang mở cho mỗi người/video.
