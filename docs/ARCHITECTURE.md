# Kiến trúc AI Study Hub

Mô tả theo mã nguồn của nhánh `codex1/ops-docs` ngày 15/12/2026. Chưa xác nhận một hệ thống cloud đang chạy.

## Các thành phần

| Thành phần | Nơi chạy | Trách nhiệm |
| --- | --- | --- |
| Pipeline Python | Máy chủ sở hữu | Tìm tệp, giải nén có kiểm soát, băm chống trùng, trích xuất PDF/DOCX và xây khung khóa học |
| Authoring và validator | Máy chủ sở hữu | Đóng gói bản thảo đã biên tập, kiểm tra nguồn/trang, cấu trúc và ví dụ Python |
| Sync / backup / restore | Máy chủ sở hữu | Gọi REST bằng service key; chỉ các bảng được liệt kê trước |
| React + Vite + TypeScript | Trình duyệt; Vercel phục vụ bản build | Đăng nhập, đọc bài, video, tiến độ, quiz, thẻ, ghi chú, lộ trình và thống kê |
| Supabase Auth | Supabase | Tài khoản, phiên đăng nhập và JWT |
| PostgreSQL + REST/RPC | Supabase | Nội dung chung, dữ liệu từng người, phân quyền, chấm quiz và lập lịch ôn |
| Edge Function `invite-user` | Supabase | Kiểm tra mã mời, claim mã và gọi Auth Admin để tạo người dùng |
| Bucket `documents` | Supabase Storage | Cấu hình riêng tư đã có trong migration; quy trình hiện hành không tải tài liệu gốc vào bucket |

## Luồng nội dung tại máy

```mermaid
flowchart LR
  A[Tài liệu riêng tại máy] --> B[Pipeline cục bộ]
  B --> C[data/raw và data/extracted]
  C --> D[Khung khóa học trong data/processed]
  D --> E[Người biên tập chuẩn bị bản thảo]
  E --> F[Authoring và validator]
  F --> G[Bài giảng, quiz, thẻ có nguồn/trang]
  G --> H[Sync REST]
  H --> I[Database Supabase]
  I --> J[Ứng dụng trong trình duyệt]
```

`pipeline.py` dùng UUID ổn định và SHA-256 để nhận diện dữ liệu. Bản trích xuất nguyên trạng trong khung bài là dữ liệu làm việc tại máy. `author_content.py` đọc bản thảo riêng, gắn định danh, thông tin nguồn và dấu vết băm. `validate_content.py` kiểm tra tập quy tắc của schema nội bộ, trích dẫn, độ dài, sao chép và chạy ví dụ Python. Đây không phải một dịch vụ tự sinh toàn bộ khóa học bằng AI.

`sync_to_supabase.py` nhập 11 bảng nội dung, chỉ thẻ có `owner_id IS NULL`. Bài chưa biên tập chỉ gửi id, học phần, slug, tiêu đề và vị trí, tránh gửi bản trích xuất thô. Script không có API tải tệp Storage, ép `documents.shareable=false`, không đồng bộ hoạt động học cá nhân. ID và khóa ghép giúp chạy lại không tạo hàng trùng; mỗi đợt ghi không phải một transaction xuyên tất cả bảng.

## Luồng học và đăng ký trên cloud

Trình duyệt dùng URL và anon key công khai để khởi tạo Supabase client. Sau đăng nhập, JWT xác định người học. REST chịu RLS và quyền cột. Quiz gửi lựa chọn đến RPC `submit_quiz_attempt`, điểm được tính tại database; client không được tự ghi attempt. Review dùng RPC `review_flashcard`, hàng đợi dùng `get_review_queue`. Tiến độ và ghi chú thuộc tài khoản đang đăng nhập.

Đăng ký gửi mã/email/mật khẩu đến `invite-user`. Hàm băm mã, gọi RPC claim chỉ cho service role, sau đó Auth Admin tạo tài khoản. Trigger tạo profile luôn gán `student`. Bước finish gắn người dùng với mã đã claim. Vì Auth và database được gọi qua HTTP riêng, lỗi mạng có thể để lại mã treo; không có rollback nguyên tử xuyên hai hệ thống.

Giao diện nguồn hiển thị tên tài liệu và trang. Nó chỉ đề nghị signed URL khi `shareable=true`; không có trình đọc bản gốc từ máy chủ sở hữu qua Internet. Bản gốc được chủ sở hữu mở bằng công cụ cục bộ. Không tải bản gốc lên cloud trong quy trình được phép, kể cả khi policy Storage có khả năng phục vụ một đối tượng shareable.

## Ranh giới bảo mật và vận hành

`data/`, `.env*` và `.run/` nằm ngoài Git; `.env.example` chỉ là danh sách tên biến rỗng. Kho công khai chỉ có mã và hướng dẫn, không có bộ bài học riêng. Không đóng gói `data/` vào frontend hoặc Vercel. Service key chỉ dùng tại máy chủ sở hữu hoặc trong Edge Function; người học không nhận khóa này.

`backup_data.py` xuất JSON theo danh sách cột, metadata tài liệu và bản kê đường dẫn/kích thước/hash, không sao chép file bytes. `restore_data.py` kiểm tra manifest trước khi đọc Supabase, so sánh rồi upsert theo khóa ngoại. Bảo vệ tiến độ bằng timestamp và điều kiện PATCH; quyền ghi lịch sử vẫn chịu giới hạn migration. Chi tiết tại [sao lưu/khôi phục](BACKUP_RESTORE.md).

Script Windows phục vụ phát triển tại máy: `setup.ps1` chuẩn bị môi trường, `start.ps1` chạy Vite trên loopback, `stop.ps1` kiểm tra dấu nhận dạng rồi dừng cây PID đã ghi. Đây không phải máy chủ production. Các phần đang được phát triển ở nhánh khác không được coi là thành phần đã hoàn tất ở đây.
