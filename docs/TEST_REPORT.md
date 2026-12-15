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
