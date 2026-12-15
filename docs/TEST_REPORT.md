# Báo cáo kiểm thử trong worktree

Ngày chạy: 15/12/2026. Thư mục: `E:\du-an-hoc-ai-codex1`, nhánh `codex1/ops-docs`. Chỉ ghi những kiểm tra thực sự chạy trong lượt này; không kế thừa kết quả kiểm thử từ nhánh khác. Không cài thêm package.

## Python: toàn bộ bộ kiểm thử

Lệnh tại thư mục gốc:

```powershell
& 'E:/dự án học AI/.venv/Scripts/python.exe' -X utf8 -B -m pytest -q -p no:cacheprovider --basetemp data/test_runs/pytest
```

Kết quả lượt cuối: **177 passed in 15.04s**, exit code 0. Gồm các kiểm thử pipeline, nội dung, vòng nội dung 3 và `tests/scripts/test_backup.py`. Thư mục tạm nằm dưới `data/test_runs/`; pytest cache bị tắt.

Các kiểm thử backup dùng REST giả lập: round trip không thay đổi; mặc định không đọc bảng cá nhân; opt-in lấy thẻ riêng/profile không cột email; không ghi giá trị key vào tệp; tamper checksum bị chặn trước mạng; đường dẫn ngoài data bị từ chối; phân trang khi server trả ít hơn limit; retry GET hữu hạn và không retry ghi; dựng offline không lộ raw extraction bài chưa biên tập; không ghi đè thư mục backup cũ; thứ tự upsert/không xóa; bảo vệ chủ thẻ khi đụng ID; bỏ qua tiến độ mới hơn cả khi có thay đổi giữa plan và apply; phát hiện quyền ghi lịch sử bị migration chặn trước mọi request ghi. Đây không phải bài kiểm tra REST thật.

## PowerShell: phân tích cú pháp

Đã gọi `System.Management.Automation.Language.Parser.ParseFile` trong Windows PowerShell cho từng tệp, tương đương:

```powershell
$failed = $false
foreach ($name in @('setup.ps1', 'start.ps1', 'stop.ps1')) {
    $tokens = $null
    $errors = $null
    [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PWD $name), [ref]$tokens, [ref]$errors) | Out-Null
    Write-Output ($name + ': ' + $errors.Count + ' parse errors')
    if ($errors.Count -gt 0) { $failed = $true }
}
if ($failed) { exit 1 }
```

Kết quả cuối:

```text
setup.ps1: 0 parse errors
start.ps1: 0 parse errors
stop.ps1: 0 parse errors
```

Exit code 0. Ba PS1 dùng UTF-8 có BOM để Windows PowerShell 5.1 đọc đúng tiếng Việt. Phân tích cú pháp ban đầu khi chưa thêm BOM báo lỗi do cách đọc encoding; đã sửa encoding rồi chạy lại thành công. Parse pass chưa chứng minh chạy đúng npm/Python/server thực tế.

Đã chạy riêng:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\stop.ps1
```

Kết quả `Không có máy chủ cần dừng.`, exit code 0. Chưa thử dừng một cây Vite đang chạy.

## Edge Function: handler dùng HTTP giả lập

```powershell
node --test --test-isolation=none supabase/functions/invite-user/index.test.mjs
```

Node `v26.13.1`. Kết quả: **14 tests, 14 pass, 0 fail, 0 skipped**, `duration_ms 92.316`, exit code 0. Bộ kiểm thử thay Deno.env và fetch bằng giả lập, bao gồm claim mã, lỗi input, lỗi Auth, timeout giữ mã khóa và hai yêu cầu cùng lúc dùng claim giả lập. Không dùng database/Auth thật và không thay thế Deno check.

## CLI sao lưu → khôi phục ngoại tuyến

Đã tạo fixture tự sinh dưới `data/test_runs/ops-cli/data/processed`, gồm một khóa học và các bảng khác rỗng, rồi chạy:

```powershell
& 'E:/dự án học AI/.venv/Scripts/python.exe' -X utf8 -B scripts/backup_data.py --offline --root data/test_runs/ops-cli --output data/test_runs/ops-cli/data/backups/cli-check
& 'E:/dự án học AI/.venv/Scripts/python.exe' -X utf8 -B scripts/restore_data.py data/test_runs/ops-cli/data/backups/cli-check --root data/test_runs/ops-cli --existing data/test_runs/ops-cli/data/backups/cli-check
```

Hai lệnh exit code 0. Backup xuất 11 bảng và storage manifest; một hàng courses. Restore in `DRY RUN: không ghi dữ liệu`, tổng **0 inserts, 0 updates, 1 unchanged**, không kết nối mạng. Lượt backup dùng các đường dẫn tuyệt đối tương ứng; các đường dẫn tương đối trên trỏ cùng fixture. Không đưa nội dung từ tài liệu nguồn vào fixture hoặc báo cáo.

## Git và phạm vi

`git diff --check` không có thông báo lỗi. `git check-ignore` xác nhận các đường dẫn mẫu dưới `data/backups/`, `.run/`, `pytest-cache-files-*/`, `.env`, `frontend/.env.local`, `.pdf`, `.rar` đều bị bỏ qua. Đối chiếu danh sách Git: 17 tệp thay đổi, 0 tệp ngoài phạm vi được giao. Kiểm tra các liên kết Markdown tương đối trong tài liệu mới: 0 liên kết hỏng. Không commit, push hoặc publish trong lượt này.

## Những phần chưa chạy

| Kiểm tra | Lý do / phạm vi còn thiếu |
| --- | --- |
| `setup.ps1` cài pip và npm ci | Yêu cầu lượt này không cài package; chỉ kiểm tra cú pháp, không ghi đè môi trường hiện có |
| `Start.bat`/`start.ps1` mở Vite, trình duyệt, từ chối hai phiên và dừng cây thực | Chưa thực hiện kiểm thử GUI/background đầy đủ trong sandbox; không khẳng định đã chạy qua |
| `supabase/tests/rls.sql` và `round2.sql` | Không có `supabase`, `psql`, `deno` trong PATH và chưa cấp database Supabase kiểm thử; không thực thi SQL |
| Migrations/Auth/Storage/Edge Function hosted | Chưa có dự án cloud kiểm thử và chưa triển khai; chỉ đọc mã và chạy handler giả lập |
| Backup/restore REST online, `--apply` thật | Chưa dùng credentials/database thật; fake REST không chứng minh quyền và ràng buộc trên server |
| Pipeline và authoring với bộ nguồn của chủ sở hữu | Bộ tài liệu và dữ liệu riêng không có trong worktree; chỉ dùng fixture tự tạo trong pytest |
| Frontend build/lint/unit tests | Chưa chạy trong lượt phụ trách ops/docs này; không sửa frontend và không nhận kết quả từ nhánh khác |
| E2E và nhiều kết nối DB cạnh tranh | Chưa có backend/browser integration; kiểm thử race hiện có là giả lập |
| Supabase/Vercel production và khôi phục sau pause | Chưa triển khai hoặc thao tác dịch vụ thật; hướng dẫn chỉ đối chiếu tài liệu nhà cung cấp |

Các lệnh kiểm tra được chọn đều thực thi được trong sandbox; không có lỗi sandbox nào bị bỏ qua rồi tuyên bố pass. Những hạng mục chưa chạy được nêu rõ bên trên.

## E2E (Playwright)

Bộ E2E trong `frontend/e2e/` chạy Chromium trên ứng dụng Vite tại `http://localhost:5174`, kết nối **dự án Supabase thật**. Chạy trong worktree `E:\dự án học AI`, nhánh `master`; dùng các package và Chromium đã cài, không cần cài thêm.

Chuẩn bị `frontend/.env.local` với `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY`. Tệp do `E2E_ENV_FILE` trỏ tới phải có `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_ANON_KEY` của cùng dự án. Setup dừng nếu thiếu biến hoặc hai cấu hình không khớp; không in hay ghi giá trị key.

Chạy từ PowerShell:

```powershell
Set-Location 'E:\dự án học AI\frontend'
$env:E2E_ENV_FILE="E:\dự án học AI\.env"; npm run e2e
```

Playwright tự chạy `npm run build && npm run preview -- --port 5174 --strictPort`; cổng 5174 cần trống. Chỉ dùng một worker, không retry vì các test dùng chung database thật. Không chạy đồng thời nhiều lượt E2E trên cùng dự án vì test quản trị tạm sửa một tiêu đề bài học.

Setup tạo hai học viên và một quản trị viên tạm bằng GoTrue admin API, xác nhận email và nâng quyền quản trị qua REST. Test đăng ký tạo thêm một học viên bằng mã mời do quản trị viên tạm cấp qua RPC. Email có dạng `e2e-<random>@example.com`, mật khẩu được sinh ngẫu nhiên; credentials chỉ nằm trong bộ nhớ hoặc tệp bị Git bỏ qua dưới `frontend/test-results/`.

Global teardown chạy cả khi test thất bại: xóa các lời mời được tạo hoặc sử dụng bởi tài khoản tạm trước, rồi xóa tài khoản để cascade profile, ghi chú, tiến độ, quiz attempts/answers và flashcard reviews. Teardown chỉ lọc theo các tài khoản của lượt chạy, kiểm tra dữ liệu còn sót và xóa tệp credentials. Setup thất bại giữa chừng cũng gọi cleanup. Nếu cleanup gặp lỗi kết nối/quyền, lượt chạy báo lỗi và lưu ID cần xử lý trong `frontend/test-results/cleanup-pending.json`, không lưu mật khẩu hoặc key. Việc cưỡng bức kết thúc tiến trình không bảo đảm teardown có cơ hội chạy.

14 test bao gồm đăng nhập, đăng ký bằng mã hợp lệ, mã sai, phân quyền `/admin`, mở khóa học/bài học, nguồn tài liệu không có nút/liên kết tải khi chưa được chia sẻ, hoàn thành và tiếp tục học, quiz/điểm/lịch sử, flashcard/lịch ôn, ghi chú sau reload và cách ly giữa hai học viên, tìm kiếm `hoc may` bằng Ctrl+K, sửa tiêu đề rồi khôi phục, khóa/mở khóa học viên. Tiêu đề gốc được đọc qua REST trước khi sửa, khôi phục trong `finally` và xác minh lại qua REST; teardown có bước khôi phục dự phòng. Test video tự `test.skip` với lý do khi database chưa có video khả dụng gắn với bài học và tự chạy khi có. Không kiểm thử AI tutor.

HTML report ở `frontend/playwright-report/`; kết quả và trace ở `frontend/test-results/`. Giữ trace ngay từ lượt thất bại đầu tiên dù retry bằng 0. Trace chỉ ghi thao tác, tắt network/DOM snapshots, ảnh và source để không ghi key; reporter che email/mật khẩu tạm trong báo cáo và trace trước khi xuất HTML.

Kiểm tra tĩnh và liệt kê test, không gọi backend hoặc tạo tài khoản:

```powershell
npx tsc --noEmit -p e2e/tsconfig.json
npx playwright test --list
```

Kết quả trong sandbox: TypeScript pass; `playwright test --list` liệt kê 14 test trong 3 spec. Đã kiểm tra riêng bằng HTTP giả lập: phạm vi và thứ tự cleanup, tìm lại tài khoản khi request tạo user timeout, khôi phục tiêu đề, xóa tệp credentials khi cleanup lỗi, che credentials trong report và ZIP trace; tất cả pass. Các kiểm tra giả lập này không chứng minh tích hợp backend thật.

**Chưa chạy suite với backend thật** vì cấu hình riêng của chủ sở hữu không có trong worktree và chưa xác minh truy cập mạng. Chủ sở hữu cần chạy lệnh E2E phía trên để xác nhận kết quả tích hợp.

Production-preview follow-up: the E2E branch is now merged into master in the main checkout. The server has a 180-second startup/build timeout, backend readiness assertions wait up to 30 seconds, and each test has a default 90-second budget. One worker and zero retries remain. The dashboard and lesson fixtures wait for the exact route heading inside main. No sleeps or automatic recovery reloads were added.

Admin investigation: /admin routes through AdminPanel to LessonsTab. fetchAdminLessons loads asynchronously, orders by title and limits the result to 1,000 rows. There is no module filter or pagination; the title filter operates on the loaded rows. This limit cannot exclude lessons from the current 180-lesson dataset. The owner's failure snapshot still shows the loading status and only the placeholder option at the 15-second deadline, supporting a slow query rather than proving an unreachable lesson. The test now waits for populated options and chooses an editable lesson actually offered by the UI; the admin-lessons annotation records UI and catalog counts. With more than 1,000 lessons, the current UI has no way to reach rows outside that limit. Application source was not changed.

Validation of this follow-up is blocked by workspace permissions: TypeScript on the existing checkout passes. The unchanged suite lists 14 tests but --list exits with EPERM when writing playwright-report. Both write-access escalation requests were rejected with "approval request failed". The production changes are prepared as a patch but have not been applied, and the production suite has not been run. The owner's earlier two real runs reported 11 passed, 1 skipped (no videos), and 2 failed; those results do not validate the production changes.

### E2E nhóm học tập

Nhánh `agy/groups-e2e` bổ sung 5 kiểm thử Playwright trong `frontend/e2e/groups.spec.ts` dùng các tài khoản tạm sẵn có (`student`, `otherStudent`, `admin`) và mở rộng teardown trong `frontend/e2e/cleanup.ts` để xóa toàn bộ `study_groups` do tài khoản tạm tạo (cùng xác minh dọn sạch `study_groups`, `group_members`, `group_threads`, `group_comments`, `group_note_shares` và `group_goals` của các nhóm đó). 5 test bao phủ: tạo nhóm, xoay mã mời, từ chối mã sai/mã cũ, tham gia nhóm, kiểm tra danh sách thành viên, xóa thành viên và chặn mở lại nhóm; mở mục "Thảo luận" trong bài học, tạo câu hỏi Markdown, trả lời, chọn đáp án và xác minh `<script>` hiển thị dưới dạng văn bản thuần không thực thi; chia sẻ và thu hồi ghi chú cùng cách ly ghi chú chưa chia sẻ trên UI và REST; đặt mục tiêu chung và chỉ hiển thị tiến độ của học viên sau khi tự nguyện bật chia sẻ; cách ly REST của người ngoài nhóm với `group_threads` và quản trị viên xóa bài viết từ tab "Nhóm". Đồng thời đã loại `e2e/**` khỏi `frontend/vitest.config.ts` (giữ `configDefaults.exclude`) và xử lý 3 lỗi lint ở `frontend/e2e/fixtures.ts` (đổi tham số `use` thành `provide` và giới hạn override `no-empty-pattern` cho `e2e/**/*.ts` trong `frontend/eslint.config.js`). Kiểm tra tĩnh đã chạy trong `frontend/`: `npm run lint` pass (0 lỗi), `npx vitest run` pass **22 test files / 101 tests** và không thu thập tệp `e2e/`, `npx tsc --noEmit -p e2e/tsconfig.json` và `npx tsc --noEmit -p tsconfig.node.json` pass, `npx playwright test --list` liệt kê **19 tests in 4 files**. Chưa chạy bộ E2E trực tiếp với backend Supabase thật trong lượt này.
