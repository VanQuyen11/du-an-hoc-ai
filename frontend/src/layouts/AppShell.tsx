import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import {
  BarChart3,
  BookOpen,
  GraduationCap,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Menu,
  User as UserIcon,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { ThemeToggle } from '@/components/ThemeToggle'
import { SiteFooter } from '@/components/SiteFooter'
import { useAuth } from '@/features/auth/AuthContext'
import { ChangePasswordDialog } from '@/features/auth/ChangePasswordDialog'
import { SearchPalette } from '@/features/search/SearchPalette'
import { FocusModeProvider } from '@/features/learning/FocusModeContext'
import { cn } from '@/lib/utils'

const NAV_ITEMS = [
  { to: '/', label: 'Tổng quan', icon: LayoutDashboard, end: true },
  { to: '/courses', label: 'Khóa học', icon: BookOpen, end: false },
  { to: '/roadmap', label: 'Lộ trình', icon: MapIcon, end: false },
  { to: '/review', label: 'Ôn tập', icon: Layers, end: false },
  { to: '/stats', label: 'Thống kê', icon: BarChart3, end: false },
  { to: '/groups', label: 'Nhóm học tập', icon: Users, end: false },
]

export function AppShell() {
  const { user, profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false)

  const displayName = profile?.display_name?.trim() || user?.email || 'Học viên'
  const navItems = profile?.role === 'admin' && !profile.locked_at
    ? [...NAV_ITEMS, { to: '/admin', label: 'Quản trị', icon: KeyRound, end: false }]
    : NAV_ITEMS

  const handleSignOut = async () => {
    await signOut()
    toast.success('Đã đăng xuất.')
    navigate('/login', { replace: true })
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="site-header sticky top-0 z-30 border-b border-border">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-5">
            <div className="flex items-center gap-2">
              <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="xl:hidden"
                    aria-label="Mở menu điều hướng"
                  >
                    <Menu className="size-4" aria-hidden="true" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="w-72 overflow-y-auto p-0">
                  <SheetHeader className="border-b border-border px-4 py-4">
                    <SheetTitle className="flex items-center gap-2 text-base">
                      <GraduationCap className="size-5 text-primary" aria-hidden="true" />
                      <span>AI Study Hub</span>
                    </SheetTitle>
                  </SheetHeader>
                  <nav aria-label="Điều hướng chính" className="flex flex-col gap-1 p-3">
                    {navItems.map((item) => {
                      const Icon = item.icon
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.end}
                          onClick={() => setMobileMenuOpen(false)}
                          className={({ isActive }) =>
                            cn(
                              'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                              isActive
                                ? 'bg-accent text-accent-foreground'
                                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                            )
                          }
                        >
                          <Icon className="size-4" aria-hidden="true" />
                          <span>{item.label}</span>
                        </NavLink>
                      )
                    })}
                  </nav>
                  <div className="px-4 pb-6">
                    <Button asChild className="w-full">
                      <Link to="/courses" onClick={() => setMobileMenuOpen(false)}>Học ngay</Link>
                    </Button>
                  </div>
                </SheetContent>
              </Sheet>

              <Link
                to="/"
                className="flex shrink-0 items-center gap-2 whitespace-nowrap font-heading text-lg font-bold tracking-tight text-primary sm:text-xl"
              >
                <GraduationCap className="size-5 text-primary" aria-hidden="true" />
                <span>AI Study Hub</span>
              </Link>
            </div>

            <nav aria-label="Điều hướng chính" className="hidden items-center gap-0.5 xl:flex">
              {navItems.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-2 text-xs font-bold transition-colors',
                        isActive
                          ? 'bg-accent text-accent-foreground'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                      )
                    }
                  >
                    <Icon className="hidden size-4 2xl:block" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                )
              })}
            </nav>
          </div>

          <div className="flex items-center gap-1.5">
            <SearchPalette />
            <ThemeToggle />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="max-w-36 gap-2 px-2"
                  aria-label="Tài khoản người dùng"
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs font-medium text-foreground">
                    <UserIcon className="size-3.5" aria-hidden="true" />
                  </span>
                  <span className="hidden truncate text-sm font-medium 2xl:inline">
                    {displayName}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col gap-0.5">
                    <span className="truncate text-sm font-medium text-foreground">
                      {displayName}
                    </span>
                    {user?.email ? (
                      <span className="truncate text-xs text-muted-foreground">
                        {user.email}
                      </span>
                    ) : null}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setPasswordDialogOpen(true)}>
                  <KeyRound className="size-4" aria-hidden="true" />
                  <span>Đổi mật khẩu</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void handleSignOut()}>
                  <LogOut className="size-4" aria-hidden="true" />
                  <span>Đăng xuất</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button asChild size="sm" className="hidden sm:inline-flex">
              <Link to="/courses">Học ngay</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <FocusModeProvider>
          <Outlet />
        </FocusModeProvider>
      </main>

      <SiteFooter />

      <ChangePasswordDialog
        open={passwordDialogOpen}
        onOpenChange={setPasswordDialogOpen}
      />
    </div>
  )
}
