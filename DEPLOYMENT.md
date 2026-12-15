# Đưa AI Study Hub lên Supabase và Vercel

Hướng dẫn dành cho chủ sở hữu thao tác từ Windows PowerShell ở thư mục gốc dự án. Các bước cloud dưới đây chưa được thực thi trong worktree này. Không chạy lệnh triển khai trên dự án đang có dữ liệu nếu chưa sao lưu và kiểm tra đúng dự án đích.

Supabase giữ dữ liệu và tài khoản. Edge Function là đoạn mã chạy phía máy chủ, dùng để kiểm tra mã mời và tạo tài khoản. Vercel xây dựng và phục vụ giao diện. Không dịch vụ nào trong quy trình này cần nhận tài liệu gốc.

## 1. Chuẩn bị máy và dự án Supabase

1. Chạy `setup.ps1` theo [README](README.md). Script này cài Python/frontend, không tự tạo tài khoản dịch vụ.
2. Mở [Supabase Dashboard](https://supabase.com/dashboard), đăng ký hoặc đăng nhập, tạo organization miễn phí rồi chọn **New project**. Chọn gói Free, tên dự án và vùng gần người học. Lưu mật khẩu database vào trình quản lý mật khẩu. Đợi dự án báo sẵn sàng.
3. Trong **Connect** hoặc **Settings → API / API Keys**, lấy Project URL, khóa `anon` và khóa `service_role` trong mục khóa legacy. Mã hiện tại sử dụng các khóa legacy này. Không thay bằng mật khẩu database, access token CLI hoặc đặt khóa quản trị vào trường `VITE_`.
4. Điền hai biến `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` vào `frontend/.env.local` để chạy giao diện tại máy.
5. Nếu cần sao lưu, tạo `.env` ở thư mục gốc từ `.env.example`, chỉ điền các giá trị cần dùng. Tệp này bị Git bỏ qua. Hai script backup/restore đọc `.env` tự động; script sync hiện chỉ đọc biến môi trường.

| Nơi dùng | Biến | Quyền |
| --- | --- | --- |
| Trình duyệt / Vercel | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Công khai; quyền dữ liệu do đăng nhập, RLS và quyền cột quyết định |
| Python tại máy chủ sở hữu | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Quản trị, phải giữ kín |
| Edge Function hosted | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Do môi trường Supabase cung cấp; chỉ phía máy chủ |

## 2. Tạo bảng bằng Supabase CLI

CLI là công cụ dòng lệnh gửi migrations đến dự án. Migration là tệp SQL tạo bảng, quyền và hàm. Có thể cài CLI theo [hướng dẫn Windows chính thức](https://supabase.com/docs/guides/local-development/cli/getting-started), hoặc dùng `npx.cmd` bên dưới; lần đầu npx có thể hỏi tải CLI vào bộ nhớ đệm. Không cần thêm dependency vào dự án. Nếu đã cài CLI toàn cục, thay `npx.cmd supabase` bằng `supabase`.

```powershell
npx.cmd supabase --version
npx.cmd supabase login
npx.cmd supabase link --project-ref MA_DU_AN
npx.cmd supabase db push --dry-run
```

Thay `MA_DU_AN` bằng project reference trong URL Dashboard hoặc trang cài đặt, không phải tên hiển thị. Đăng nhập CLI bằng tài khoản chủ sở hữu; nếu được hỏi mật khẩu database, nhập mật khẩu đã lưu. Worktree này có bốn migrations `202612150001` đến `202612150004`; kiểm tra danh sách trước khi chạy:

```powershell
npx.cmd supabase db push
npx.cmd supabase migration list
```

CLI áp dụng các migration chưa chạy theo thứ tự. Không dùng `db reset` trên dữ liệu thật. Nếu lịch sử không khớp, dừng để đối chiếu, không tự đánh dấu migration đã chạy. Quy trình được mô tả trong [tài liệu migrations Supabase](https://supabase.com/docs/guides/deployment/database-migrations).

Migration `202612150005_search_admin.sql` do nhánh khác phụ trách, chưa thuộc trạng thái hoàn thành ở đây. Khi tích hợp nhánh đó, cần đánh giá và kiểm tra lại trước khi triển khai.

## 3. Thiết lập Auth và Edge Function

Trong Supabase Dashboard, vào phần **Authentication → Sign In / Providers** hoặc mục cài đặt đăng ký tương ứng, tắt đăng ký công khai (**Allow new users to sign up**). Kiểm tra cả Email provider. `supabase/config.toml` đã tắt signup cho môi trường local, nhưng không chứng minh project hosted đã tắt. Đăng ký của ứng dụng phải đi qua `invite-user`.

Trong **Authentication → URL Configuration**, đặt Site URL theo địa chỉ giao diện, ban đầu có thể là `http://127.0.0.1:5173`. Thêm địa chỉ phát triển vào Redirect URLs khi cần. Sau khi có Vercel, đổi Site URL sang URL production và cho phép URL đó.

Mở **Edge Functions → Secrets** để kiểm tra môi trường. Hàm hiện chỉ cần `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY`, vốn được Supabase hosted cấp sẵn. Không chạy `secrets set` với hai tên này: tiền tố `SUPABASE_` được dành riêng. Không đẩy toàn bộ `.env` của máy lên. Nếu tương lai thêm bí mật tùy chỉnh, dùng trang Secrets hoặc `npx.cmd supabase secrets set --env-file data/private-function.env` với tệp chỉ chứa biến tùy chỉnh được yêu cầu. Nhánh này chưa cần Gemini/YouTube key. Xem [quy tắc secrets chính thức](https://supabase.com/docs/guides/functions/secrets).

Triển khai đúng hàm đăng ký:

```powershell
npx.cmd supabase functions deploy invite-user --project-ref MA_DU_AN --no-verify-jwt
```

Hàm cần nhận người chưa đăng nhập nên không xác minh JWT ở gateway; mã mời được xác minh trong hàm. Cấu hình `verify_jwt=false` cũng có trong repo. Xem [hướng dẫn triển khai Edge Functions](https://supabase.com/docs/guides/functions/deploy). Không triển khai `admin-users` theo tài liệu nhánh này.

## 4. Tạo quản trị viên đầu tiên và mã mời

1. Vào **Authentication → Users → Add user**, tạo tài khoản của chủ sở hữu bằng email và mật khẩu mạnh. Chọn xác nhận email ngay nếu Dashboard có lựa chọn đó. Không bật lại public signup để tạo tài khoản.
2. Sao chép UUID của tài khoản vừa tạo. Trigger tạo profile mặc định có role `student`.
3. Vào **SQL Editor**, thay `UUID_CHU_SO_HUU` rồi chạy bằng quyền quản trị database:

   ```sql
   update public.profiles set role = 'admin'
   where id = 'UUID_CHU_SO_HUU'::uuid;
   select id, display_name, role from public.profiles
   where id = 'UUID_CHU_SO_HUU'::uuid;
   ```

   Kết quả phải có đúng tài khoản của chủ sở hữu với role `admin`. Không cấp quyền bằng metadata do trình duyệt gửi.
4. Đăng nhập ứng dụng bằng tài khoản này. Nhánh này chưa có bảng quản trị hoàn chỉnh, vì vậy tạo lời mời qua SQL Editor. Sinh mã ngẫu nhiên tại máy; lệnh sau giữ mã thô trong `data/` và chỉ in hash:

   ```powershell
   .\.venv\Scripts\python.exe -X utf8 -B -c "import hashlib,secrets; from pathlib import Path; p=Path('data/private-invite.txt'); p.parent.mkdir(parents=True,exist_ok=True); code=secrets.token_urlsafe(32); p.write_text(code,encoding='utf-8'); print(hashlib.sha256(code.encode()).hexdigest())"
   ```

   Trong SQL Editor, thay hai chỗ giữ chỗ:

   ```sql
   insert into public.invitations(code_hash, created_by, expires_at)
   values ('HASH_VUA_IN', 'UUID_CHU_SO_HUU'::uuid, now() + interval '7 days');
   ```

5. Lấy mã thô từ tệp riêng và gửi trực tiếp cho người được mời qua kênh riêng. Không đưa mã, mật khẩu hoặc email thật vào issue/log công khai. Mỗi lần chạy lại lệnh sinh mã sẽ thay tệp mã cũ; chuyển giao mã trước khi tạo mã tiếp theo.

Luồng mời có thể giữ mã ở trạng thái đã claim khi Auth bị timeout. Đối chiếu tài khoản trong Dashboard trước khi xử lý mã treo; xem [báo cáo bảo mật](docs/SECURITY_REPORT.md).

## 5. Đồng bộ nội dung đã kiểm tra

Chuẩn bị dữ liệu riêng theo README. Không chạy pipeline trên Vercel và không upload thư mục `data/` làm nguồn build. Trong PowerShell hiện tại, đặt URL và nhập service key qua hộp nhập kín để không lưu giá trị trực tiếp trong lịch sử lệnh:

```powershell
$env:SUPABASE_URL = 'https://MA_DU_AN.supabase.co'
$privateKey = Read-Host 'Nhập service_role key' -AsSecureString
$env:SUPABASE_SERVICE_ROLE_KEY = [System.Net.NetworkCredential]::new('', $privateKey).Password
.\.venv\Scripts\python.exe -X utf8 -B scripts/sync_to_supabase.py --dry-run
```

Dry-run này chạy offline, giả định đích trống nếu không có `--existing`; số inserts không phải số đo Supabase thật. Đối chiếu số lượng và validator trước khi áp dụng. Khi sẵn sàng:

```powershell
.\.venv\Scripts\python.exe -X utf8 -B scripts/sync_to_supabase.py --apply
Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY
$privateKey = $null
```

`--apply` đọc dữ liệu đích và chỉ upsert phần thay đổi, không xóa hàng, không đụng dữ liệu cá nhân, không tải tệp lên Storage. Giao diện mới đọc được nội dung sau bước này. Nếu lỗi giữa chừng, kiểm tra lỗi rồi chạy lại; nhiều bảng không nằm trong một transaction chung. Lệnh `--apply` chưa được chạy với Supabase thật trong worktree này.

## 6. Đưa giao diện lên Vercel

1. Đăng nhập [Vercel](https://vercel.com/), chọn **Add New → Project**, kết nối GitHub và chọn repo. Chỉ triển khai phiên bản đã được chủ sở hữu duyệt; tài liệu này không tự commit/push/publish.
2. Đặt **Root Directory** là `frontend`, **Framework Preset** là Vite, **Build Command** là `npm run build`, **Output Directory** là `dist`, bước cài đặt là `npm ci`.
3. Thêm đúng hai biến `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` cho môi trường cần dùng. Giá trị là URL và anon key của dự án đã tạo. Không thêm service key, `.env` gốc hoặc biến AI chưa sử dụng. Biến `VITE_` được nhúng vào JavaScript công khai.
4. Chọn **Deploy**, xem log build. `frontend/vercel.json` đã có quy tắc đưa đường dẫn SPA về `index.html`; mở trực tiếp `/courses` và tải lại trang để kiểm tra. Cấu hình Vite/SPA được giải thích trong [tài liệu Vercel](https://vercel.com/docs/frameworks/frontend/vite).
5. Cập nhật Auth Site URL và Redirect URLs theo URL HTTPS nhận được. Thử đăng nhập, mã mời mới, đọc bài, làm quiz, tạo ghi chú và đăng xuất bằng tài khoản kiểm thử. Kiểm tra tài khoản A không thấy ghi chú/tiến độ của B.
6. Sau khi đổi biến `VITE_`, triển khai lại để build dùng giá trị mới. Chưa có E2E hoặc xác nhận production trong nhánh này.

## 7. Hạn mức miễn phí và dự án bị tạm dừng

Theo [bảng giá Supabase](https://supabase.com/pricing) được đối chiếu ngày 15/12/2026, gói Free nêu 500 MB database, 1 GB file storage, 5 GB egress và 5 GB cached egress, 50.000 người dùng hoạt động mỗi tháng và tối đa hai dự án hoạt động. Theo dõi thêm số lượt gọi Edge Functions, dung lượng index, lịch sử quiz/review và tăng trưởng ghi chú trong trang Usage. Đây là hạn mức dịch vụ có thể đổi; kiểm tra Dashboard trước khi mời nhiều người học. Không coi giới hạn bucket 50 MiB/tệp trong migration là hạn mức gói.

Vercel Hobby dành cho dự án cá nhân phi thương mại; theo dõi lưu lượng, số build và giới hạn tài nguyên trong Dashboard. Chạm giới hạn có thể khiến phải chờ kỳ sử dụng tiếp theo; kiểm tra [điều kiện Hobby](https://vercel.com/docs/plans/hobby) và [giới hạn hiện hành](https://vercel.com/docs/limits) trước khi vận hành lâu dài.

Supabase Free có thể bị pause khi ít hoạt động trong bảy ngày. Khi ứng dụng không kết nối được:

1. Mở Dashboard, chọn đúng organization và project, tìm trạng thái paused.
2. Chọn **Resume project**, xác nhận và đợi database/API trở lại sẵn sàng. Kiểm tra lại đăng nhập và dữ liệu; không cần tự tạo lại bảng chỉ vì pause.
3. Nếu không resume được, xem thông báo dịch vụ và liên hệ hỗ trợ. Tài liệu hiện nêu cửa sổ khôi phục một năm sau khi pause; kiểm tra lại [chính sách pausing](https://supabase.com/docs/guides/platform/free-project-pausing) khi gặp sự cố.
4. Nếu phải tạo project mới, chạy migrations và khôi phục nội dung từ bản sao riêng. Tài khoản Auth, mật khẩu và toàn bộ dữ liệu cá nhân không được tái tạo đầy đủ bởi script JSON; xử lý theo giới hạn ở dưới. Cập nhật khóa/URL frontend và redeploy nếu đổi project.

## Sao lưu và khôi phục

Xem [hướng dẫn có lệnh đã kiểm thử ngoại tuyến](docs/BACKUP_RESTORE.md). Backup nằm trong `data/backups/<thời-gian-UTC>/`, chứa đáp án quiz nên luôn riêng tư. Mặc định không có dữ liệu cá nhân. Chạy `backup_data.py --include-personal` để lấy thêm dữ liệu học; backup không có email Auth, mật khẩu hay tệp nguồn.

`restore_data.py` mặc định chỉ xem trước; `--apply` mới ghi, không xóa hàng và không ghi đè tiến độ mới hơn. Migration 0004 chặn service role ghi `quiz_attempts`, `quiz_answers`, `flashcard_reviews`; nếu ba bảng này cần thay đổi, script dừng trước khi ghi bất cứ bảng nào. Khôi phục trọn vẹn lịch sử cá nhân cần quy trình quản trị database riêng, chưa được triển khai trong phạm vi nhánh này.
