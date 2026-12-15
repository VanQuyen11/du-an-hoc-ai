# Báo cáo kiểm thử

Cập nhật **16/12/2026**. Bảng dưới ghi các lượt chạy thật mới nhất do chủ sở hữu xác nhận; đợt chỉnh tài liệu này chỉ đọc code/migrations, không tự chạy lại các suite hoặc gọi production. Không suy diễn kết quả từ việc test tồn tại trong repo.

## Kết quả đã xác minh

| Bộ kiểm thử | Kết quả mới nhất | Phạm vi / lưu ý |
| --- | --- | --- |
| Python pytest | **274 passed** | Pipeline, nội dung, backup/restore, search index, video; các HTTP mocks không thay thử dịch vụ thật |
| Frontend Vitest | **157 passed, 31 files** | Unit/component/service tests |
| Function `admin-users` (node) | **19 passed** | Handler và HTTP giả lập |
| Function `ai-tutor` (node) | **34 passed** | Handler, AI/retrieval/quota/citation và lỗi qua mocks |
| Function `invite-user` (node) | **14 passed** | Input, claim/finalize và xử lý lỗi Auth qua mocks |
| SQL `rls.sql` + `round2.sql` | **Pass trên database thật** | `rls.sql` include `round2.sql`; transaction rollback |
| SQL `round4.sql` | **Pass trên database thật** | Search/admin/tài khoản khóa; transaction rollback |
| SQL `round6.sql` | **Pass trên database thật** | Nhóm, chia sẻ/opt-in, phân quyền; transaction rollback |
| SQL `round7.sql` | **Pass trên database thật** | AI isolation, quota, retrieval/index; transaction rollback |
| SQL `round8.sql` | **Pass trên database thật** | Báo cáo video, quyền người gửi/admin; transaction rollback |
| Live smoke | **21/21 pass** | Kiểm tra tích hợp trực tiếp; không thay E2E hoặc kiểm thử tải |
| Playwright E2E | **pending re-run after the redesign** | 19 test trong 4 file; chờ kết quả đầy đủ sau redesign |

Migrations 0001–0008 đã áp dụng, ba functions đã deploy và frontend đã chạy trên Vercel. Chưa có kết quả build/lint/đo hiệu năng mới trong bảng xác minh này để bổ sung.

## Chạy lại unit và SQL tests

Từ gốc repo, dùng môi trường đã cài:

```powershell
.\.venv\Scripts\python.exe -X utf8 -B -m pytest -q
node --test --test-isolation=none supabase/functions/admin-users/index.test.mjs supabase/functions/ai-tutor/index.test.mjs supabase/functions/invite-user/index.test.mjs
Set-Location frontend
npm test
```

Các function tests dùng Node với Deno.env/fetch giả lập; không gọi Gemini/Auth thật và không thay Deno check. Kết quả SQL được xác nhận riêng trên Supabase thật; mỗi script ngoài `round2.sql` có BEGIN/ROLLBACK. Chạy từ gốc repo bằng `psql`, với `DATABASE_URL` đã cấu hình riêng cho đúng database:

```powershell
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls.sql
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/round4.sql
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/round6.sql
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/round7.sql
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/round8.sql
```

Bộ SQL một kết nối và mock cạnh tranh không chứng minh mọi race nhiều kết nối. Không suy ra đã kiểm thử toàn bộ Storage HTTP, backup/restore cloud hoặc khôi phục sau pause từ các lượt pass trên.

## Playwright E2E

Bộ `frontend/e2e/` gồm **19 test trong 4 file**: `auth.spec.ts`, `learning.spec.ts`, `admin.spec.ts`, `groups.spec.ts`. Đã có lượt thực thi kết nối Supabase thật trên **production build** chạy qua Vite preview; đây không phải chạy trực tiếp vào URL Vercel. Kết quả đầy đủ mới nhất sẽ được chủ sở hữu bổ sung sau; trạng thái hiện tại là **pending re-run after the redesign**, chưa ghi số pass/fail cho lượt đó.

Chuẩn bị `frontend/.env.local` với URL/publishable key. Tệp `.env` gốc do `E2E_ENV_FILE` trỏ tới cần `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_ANON_KEY` của cùng project; setup kiểm tra khớp cấu hình, không in key. Từ gốc repo trong PowerShell:

```powershell
$env:E2E_ENV_FILE = (Resolve-Path .\.env).Path
Set-Location frontend
npx playwright test
```

Playwright tự chạy `npm run build && npm run preview -- --port 5174 --strictPort`, dùng Chromium, một worker, không retry. Cổng 5174 cần trống. Không chạy nhiều suite đồng thời trên cùng database vì admin test tạm sửa tiêu đề bài học rồi khôi phục. Chỉ chạy với project và credentials được phép kiểm thử.

Global setup tạo hai học viên và một admin tạm; test đăng ký tạo thêm user qua mã mời. Global teardown xóa lời mời, nhóm và users thuộc lượt chạy, kiểm tra dữ liệu còn sót; có cleanup khi setup lỗi. Credentials ngẫu nhiên chỉ ở bộ nhớ hoặc tệp bị Git bỏ qua. Nếu cleanup thất bại, xem `frontend/test-results/cleanup-pending.json` để xử lý; cưỡng bức kết thúc tiến trình có thể ngăn teardown.

Phạm vi gồm đăng nhập/mã mời, phân quyền, đọc bài/nguồn, tiến độ, quiz, flashcard/SRS, notes và cách ly người học, search Ctrl+K không dấu, admin sửa bài/khóa tài khoản, tạo/tham gia nhóm, mã nhóm, thảo luận/trả lời/chọn đáp án, notes chia sẻ/thu hồi và mục tiêu opt-in. Test video có thể skip kèm lý do khi thiếu video khả dụng gắn với bài. Bộ E2E này không kiểm thử AI tutor.

HTML report ở `frontend/playwright-report/`, artifacts ở `frontend/test-results/`; đều Git-ignored. Cấu hình trace tắt snapshots, screenshots và sources; reporter che credentials tạm trước khi xuất. Sau redesign cần chạy lại toàn bộ suite để xác nhận selectors, hành vi và layout mới.

## Những phần chưa thể kết luận hoàn tất

- Index AI đang xây cho 1.686 chunks; không lấy kết quả unit/retrieval tests để tuyên bố toàn bộ index đã sẵn sàng.
- Chỉ video thử học phần 1, bài 1–3 (9 video) đã duyệt; chưa xác nhận video cho toàn khóa.
- Backup/restore JSON có kiểm thử offline/mock, nhưng chưa có bằng chứng khôi phục đầy đủ cloud; công cụ chưa bao phủ nhóm, AI, video reports, Auth và một số trạng thái quản trị.
- Chưa có kết quả E2E sau redesign hoặc kết quả đo hiệu năng/accessibility mới trong đợt xác minh này.
