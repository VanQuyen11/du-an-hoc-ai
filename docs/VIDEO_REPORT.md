# Báo cáo tìm kiếm video học tập

Tệp này được tạo tự động bởi `scripts/find_videos.py` sau khi chạy tìm kiếm video cục bộ.

Chưa chạy tìm kiếm với YouTube Data API v3 hoặc Gemini API. Sau khi cấu hình `YOUTUBE_API_KEY` (và tùy chọn `GEMINI_API_KEY`) trong `.env` ở thư mục gốc của kho lưu trữ, chạy:

```powershell
python scripts/find_videos.py
python scripts/validate_videos.py --dry-run
python scripts/sync_to_supabase.py --dry-run
```

Kết quả danh mục video được lưu tại `data/processed/videos.json` (bị Git bỏ qua) và báo cáo tổng hợp sẽ được ghi đè vào tệp này.
