# Triển khai và vận hành AI Study Hub

Trạng thái đã xác minh **16/12/2026**: frontend đang chạy trên Vercel, backend trên Supabase. Migrations 0001–0008 đã áp dụng vào database thật; `invite-user`, `admin-users`, `ai-tutor` đã deploy. Các lệnh dưới đây dùng để thiết lập dự án mới hoặc cập nhật có kiểm soát, không phải danh sách việc còn chưa triển khai.

Vercel kết nối repo công khai `VanQuyen11/du-an-hoc-ai`, nhánh production `master`; mỗi push lên nhánh này tự redeploy. Repo công khai là quyết định của chủ sở hữu, thay yêu cầu repo riêng tư trong spec. Tài liệu gốc RAR/PDF luôn ở máy cá nhân; không upload lên Git, Vercel hoặc Supabase Storage.

## Cấu hình máy và Supabase

1. Chạy `setup.ps1` theo [README](README.md) để chuẩn bị Python/frontend. Script không tạo tài khoản dịch vụ.
2. Với môi trường mới: đăng nhập [Supabase Dashboard](https://supabase.com/dashboard), tạo project, lưu mật khẩu database riêng và chờ sẵn sàng. Với môi trường hiện có: chọn đúng project, đối chiếu lịch sử migrations trước khi ghi.
3. Lấy Project URL và publishable key trong phần API Keys. Điền `frontend/.env.local`:

   ```dotenv
   VITE_SUPABASE_URL=https://PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=PUBLISHABLE_KEY
   ```

   Tên biến `ANON_KEY` được giữ để tương thích mã; production dùng publishable key. Không thay bằng service role key.
4. Trong hosted Auth, tắt đăng ký công khai; luồng đăng ký phải qua `invite-user`. Cấu hình local `enable_signup=false` không tự cập nhật hosted project. Đặt Site URL và Redirect URLs theo frontend production; thêm URL local khi cần thử luồng chuyển hướng.
5. Áp dụng migrations, đặt Gemini secret và deploy functions theo phần Vận hành bên dưới.

| Nơi dùng | Biến | Cách lưu |
| --- | --- | --- |
| Frontend local | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | `frontend/.env.local`, bị Git bỏ qua |
| Vercel | Chỉ hai biến `VITE_` trên | Environment Variables; publishable key công khai, RLS quyết định quyền dữ liệu |
| Scripts tại máy | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Môi trường PowerShell hoặc `.env` riêng theo hỗ trợ của script |
| Index / video finder tại máy | `GEMINI_API_KEY`; video cần thêm `YOUTUBE_API_KEY` | `.env` riêng ở gốc repo hoặc môi trường; không vào frontend |
| Supabase Functions | `GEMINI_API_KEY` | Function secret; `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` do hosted runtime cung cấp |

Không đặt Gemini/YouTube/service role key trên Vercel. Biến `VITE_` được nhúng vào JavaScript công khai. Backup/restore, index và video finder đọc `.env` gốc; sync hiện đọc `os.environ`, cần xuất biến vào phiên PowerShell.

## Quản trị viên và nội dung

Với project mới, tạo tài khoản chủ sở hữu qua **Authentication → Users → Add user**, xác nhận email theo cấu hình. Trigger tạo profile mặc định là `student`. Dùng SQL Editor quyền quản trị, thay UUID giữ chỗ:

```sql
update public.profiles set role = 'admin'
where id = 'UUID_CHU_SO_HUU'::uuid;
select id, role from public.profiles
where id = 'UUID_CHU_SO_HUU'::uuid;
```

Đăng nhập rồi mở Admin để tạo/thu hồi mã mời, quản lý người dùng và nội dung. Mã thô chỉ trả lúc tạo; chuyển cho người được mời qua kênh riêng. Không cần tạo mã bằng SQL thủ công như hướng dẫn cũ.

Đã sync 180 bài v3, 180 quiz, 1.776 câu hỏi, 5.813 lựa chọn và 1.788 flashcard. Clone repo không có bộ dữ liệu này. Nếu đồng bộ từ máy chủ sở hữu, cấu hình URL và nhập service key kín trong phiên PowerShell:

```powershell
$env:SUPABASE_URL = 'https://PROJECT_REF.supabase.co'
$syncKey = Read-Host 'Nhập service_role key' -AsSecureString
$env:SUPABASE_SERVICE_ROLE_KEY = [System.Net.NetworkCredential]::new('', $syncKey).Password
.\.venv\Scripts\python.exe -X utf8 -B scripts/sync_to_supabase.py --dry-run
```

Dry-run mặc định offline, giả định đích trống; số inserts không phải số đo database thật. `--apply` đọc đích và upsert thay đổi, không xóa hàng, không đụng hoạt động cá nhân hay upload Storage. Ghi nhiều bảng không nằm trong transaction chung; nếu lỗi, kiểm tra rồi đối chiếu trước khi chạy lại. Sau khi xong, xóa biến service key khỏi phiên và đặt `$syncKey = $null`.

## Cấu hình Vercel

Với dự án mới, chọn **Add New → Project**, kết nối GitHub và repo được phép triển khai. Đặt:

- **Root Directory:** `frontend`; **Framework Preset:** Vite.
- **Install Command:** `npm ci`; **Build Command:** `npm run build`; **Output Directory:** `dist`.
- **Production Branch:** `master`.
- **Environment Variables:** chỉ `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` (publishable key).

`frontend/vercel.json` đã rewrite các đường dẫn SPA về `index.html`. Sau deploy, mở trực tiếp và tải lại `/courses`, cập nhật Auth URLs, thử đăng nhập, lời mời, bài học/quiz/notes, search, nhóm và quyền admin. Giao diện đang redesign ở nhánh khác; E2E hiện **pending re-run after the redesign**.

## Vận hành

Chạy tại gốc repo bằng Supabase CLI đã cài hoặc `npx.cmd supabase`. Trước khi ghi, kiểm tra project đích và bản sao lưu. Với dự án hiện tại, 0001–0008 đã được áp dụng; CLI chỉ chạy migration chưa có trong lịch sử.

```powershell
npx.cmd supabase login
npx.cmd supabase link --project-ref PROJECT_REF
npx.cmd supabase migration list
npx.cmd supabase db push --dry-run
npx.cmd supabase db push
```

Không dùng `db reset` trên database thật. Nếu lịch sử lệch, đối chiếu trước khi tiếp tục. Xem [CLI db push](https://supabase.com/docs/reference/cli/supabase-db-push).

Đặt Gemini secret trong Dashboard → Edge Functions → Secrets, hoặc tạo tệp riêng `data/private-function.env` chỉ chứa `GEMINI_API_KEY=GIA_TRI_BI_MAT` rồi gửi bằng CLI. Không gửi toàn bộ `.env` gốc; không đặt lại các biến `SUPABASE_` được runtime cấp sẵn. Xem [quản lý secrets](https://supabase.com/docs/guides/functions/secrets).

```powershell
npx.cmd supabase secrets set --env-file data/private-function.env
npx.cmd supabase functions deploy invite-user --project-ref PROJECT_REF --no-verify-jwt
npx.cmd supabase functions deploy admin-users --project-ref PROJECT_REF --no-verify-jwt
npx.cmd supabase functions deploy ai-tutor --project-ref PROJECT_REF --no-verify-jwt
```

`verify_jwt=false` cũng có trong `supabase/config.toml`. `invite-user` nhận người chưa đăng nhập và kiểm tra mã; `admin-users` và `ai-tutor` tự kiểm tra JWT qua Auth trong hàm, rồi kiểm tra profile/quyền. Tắt gateway JWT không bỏ các bước này. Xem [deploy Functions](https://supabase.com/docs/guides/functions/deploy).

Sau khi cấu hình credentials riêng và kiểm tra nội dung, chạy các tác vụ cần thiết:

```powershell
.\.venv\Scripts\python.exe -X utf8 -B scripts/sync_to_supabase.py --apply
.\.venv\Scripts\python.exe -X utf8 -B scripts/build_search_index.py --apply
.\.venv\Scripts\python.exe -X utf8 -B scripts/find_videos.py
.\.venv\Scripts\python.exe -X utf8 -B scripts/validate_videos.py --dry-run
.\.venv\Scripts\python.exe -X utf8 -B scripts/sync_to_supabase.py --dry-run
```

Index đang xây 1.686 chunks, dùng `gemini-embedding-001` 768 chiều, khoảng 10 request/phút; cache `data/search_index/cache/` cho phép chạy tiếp, có thể quá một ngày. Sync bài trước index; sửa `content_md` sẽ vô hiệu chunks cũ. Nếu sửa bài trong admin, cần cập nhật bản biên tập tại máy trước khi sync/index để tránh ghi đè bằng bản cũ.

Finder dùng YouTube Data API + Gemini, cache `data/videos/cache/`, ghi `data/processed/videos.json` và sinh lại `docs/VIDEO_REPORT.md`. Khoảng 95 search/ngày nên tìm toàn khóa cần nhiều ngày. Chỉ học phần 1, bài 1–3 (9 video) đã duyệt; lượt toàn khóa đang chạy. Sau khi duyệt kết quả và dry-run, chạy lại sync với `--apply` để cập nhật video. Các lệnh này là hướng dẫn vận hành tại máy chủ sở hữu; không chạy pipeline trên Vercel.

Vercel tự redeploy khi có push được phép lên `master`; cũng có thể chọn **Redeploy** trong Dashboard. Sau đổi biến `VITE_`, cần build/deploy lại để nhận giá trị mới. Deploy frontend không áp dụng migrations hoặc triển khai lại Functions.

## Sao lưu và xử lý sự cố

`backup_data.py` xuất vào `data/backups/`; `--include-personal` mới lấy dữ liệu học riêng. Backup luôn có nội dung/đáp án, không tự mã hóa. `restore_data.py` mặc định dry-run, `--apply` mới ghi; không xóa hàng dư và giữ tiến độ mới hơn.

JSON backup chưa gồm nhóm, AI, video reports, `profiles.locked_at`, Auth users, invitations, schema, secrets hoặc bytes tài liệu. Migration 0004 chặn service role ghi lịch sử quiz/review; script dừng trước ghi nếu cần thay đổi các bảng đó. Chưa xác nhận khôi phục toàn bộ cloud bằng công cụ này. Xem [hướng dẫn backup/restore](docs/BACKUP_RESTORE.md) và [giới hạn hiện tại](docs/KNOWN_LIMITATIONS.md).

Theo dõi Usage của Supabase, Vercel và Gemini; tốc độ nêu trên là điều kiện của lượt chạy hiện tại, không phải cam kết hạn mức miễn phí cố định. Nếu Supabase bị pause, resume trong Dashboard rồi kiểm tra Auth/API/dữ liệu. Nếu phải tạo project mới, áp dụng migrations, xử lý Auth và phần dữ liệu chưa nằm trong JSON riêng, cập nhật frontend env/secrets và redeploy. Không khẳng định khôi phục thành công trước khi kiểm tra thực tế.
