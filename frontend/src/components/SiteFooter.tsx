import { BookOpen } from 'lucide-react'
import { Link } from 'react-router'

export function SiteFooter() {
  return (
    <footer className="site-footer bg-footer text-footer-foreground">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr] lg:gap-20">
        <div className="space-y-4">
          <Link to="/" className="inline-flex items-center gap-3 font-heading text-2xl font-bold">
            <BookOpen className="size-7" aria-hidden="true" />
            AI Study Hub
          </Link>
          <p className="max-w-sm text-sm leading-7">Học từng bước, hiểu sâu hơn và cùng nhau khám phá thế giới trí tuệ nhân tạo.</p>
        </div>
        <div className="space-y-4">
          <p className="font-heading text-lg font-bold">Khám phá</p>
          <ul className="space-y-3 text-sm">
            <li><Link to="/courses">Thư viện học tập</Link></li>
            <li><Link to="/roadmap">Hành trình kiến thức</Link></li>
            <li><Link to="/search">Tìm nội dung học tập</Link></li>
          </ul>
        </div>
        <div className="space-y-4">
          <p className="font-heading text-lg font-bold">Không gian của bạn</p>
          <ul className="space-y-3 text-sm">
            <li><Link to="/review">Luyện nhớ mỗi ngày</Link></li>
            <li><Link to="/stats">Tiến bộ của bạn</Link></li>
            <li><Link to="/groups">Cộng đồng học tập</Link></li>
          </ul>
        </div>
      </div>
    </footer>
  )
}
