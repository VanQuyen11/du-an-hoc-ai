# Trạng thái thực hiện

Phạm vi: mã nguồn ở `codex1/ops-docs`, ngày 15/12/2026. Không có `prompt.txt` trong worktree; bảng bám theo các hạng mục được giao và mã hiện có. “Đã có” nghĩa là có triển khai trong mã, không chứng minh đã chạy production. Tài liệu và tính năng đang làm tại worktree khác chưa được tính là hoàn thành.

| Hạng mục | Trạng thái | Bằng chứng và phần còn thiếu |
| --- | --- | --- |
| Cấu trúc database, RLS, Storage policy | Một phần | Bốn migrations 0001–0004 và SQL tests có sẵn; chưa áp dụng/kiểm thử trên DB thật trong worktree này |
| Đăng nhập, đăng ký qua mã mời | Một phần | Giao diện, trigger profile, invitation RPC và `invite-user` có mã; 14 kiểm thử handler giả lập qua; chưa kiểm chứng hosted Auth và giới hạn request |
| Pipeline tài liệu cục bộ | Đã có | Giải nén có kiểm soát, băm chống trùng, phân tích và dựng khung theo bộ tài liệu; có kiểm thử Python, chưa chạy bộ nguồn thật tại worktree này |
| Authoring, nguồn/trang, validator | Đã có | Đọc bản thảo đã duyệt, provenance, kiểm tra cấu trúc/sao chép và chạy ví dụ Python; không phải công cụ tự viết toàn bộ khóa học |
| Toàn bộ nội dung khóa học | Một phần | Công cụ nhận diện khung và nội dung đã biên tập; không có bộ nội dung riêng trong checkout công khai để xác nhận độ phủ hiện tại |
| Đồng bộ nội dung | Một phần | Có dry-run và apply cho 11 bảng; kiểm thử giả lập qua; chưa chạy apply Supabase thật |
| Khóa học, trang học, Markdown/công thức | Đã có | Route và component hiện có; chưa xác nhận E2E với backend thật trong lượt này |
| Phát YouTube và tiến độ | Đã có | Trình phát cho video đã được gắn, lưu mốc video và trạng thái; cần dữ liệu video hợp lệ |
| Quiz, flashcard, ghi chú | Đã có | UI, schema, RPC chấm điểm/lập lịch ôn, ghi chú cá nhân; SQL tests thật chưa chạy |
| Dashboard, lộ trình, thống kê | Đã có | Route và truy vấn dữ liệu người học có sẵn; không phải analytics production đã đo |
| Trình đọc bản gốc trong ứng dụng | Một phần | Có danh sách nguồn và nút tải khi shareable; chưa có cầu nối đọc local. Chủ sở hữu đọc bản gốc bằng công cụ tại máy; không upload nguồn |
| Tìm kiếm toàn cục | Chưa hoàn thành | Có lọc trong danh sách hiện hành; tìm kiếm toàn cục thuộc công việc nhánh khác, chưa đánh dấu xong |
| Bảng quản trị người dùng/nội dung | Chưa hoàn thành | Không tính `admin-users`, migration 0005 hoặc frontend admin của nhánh khác là hoàn thành ở đây |
| AI tutor | Chưa bắt đầu | Chưa có dịch vụ hội thoại AI; phần giải thích bổ sung trong bài tĩnh không phải tutor tương tác |
| Tự tìm và xác minh video | Chưa bắt đầu | Có bảng/đầu phát, chưa có video finder hoàn chỉnh |
| Nhóm thảo luận | Chưa bắt đầu | Chưa có luồng nhóm/thảo luận trong App hiện hành |
| Sao lưu JSON, spec §26 | Đã có | REST phân trang/retry, offline, manifest checksum, opt-in cá nhân, metadata storage; fake REST và CLI offline đã qua |
| Khôi phục JSON, spec §26 | Một phần | Dry-run, checksum, upsert theo phụ thuộc, giữ tiến độ mới hơn và không chạm Auth; restore toàn lịch sử cá nhân bị quyền SQL 0004 chặn |
| Script Windows | Một phần | Có setup/start/stop/Start.bat; 0 parse errors cả ba PS1; đã thử stop khi không chạy. Chưa thực thi cài gói và vòng mở/dừng Vite bằng trình duyệt |
| Tài liệu vận hành tiếng Việt | Đã có | README, deployment, kiến trúc, bảo mật, backup/restore, kiểm thử và giới hạn; nêu rõ phần chưa xác minh |
| Triển khai Supabase / Vercel | Chưa hoàn thành | Có cấu hình và hướng dẫn; chưa deploy dịch vụ, migrations hoặc frontend trong lượt này |
| E2E và kiểm thử cạnh tranh backend thật | Chưa bắt đầu | Có unit tests/SQL scripts nhưng chưa chạy trình duyệt và nhiều kết nối DB thật |

Kết quả thực chạy và lệnh chính xác được lưu tại [TEST_REPORT.md](TEST_REPORT.md). Các giới hạn cần cân nhắc trước sử dụng thật ở [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).
