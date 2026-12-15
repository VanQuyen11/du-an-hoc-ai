import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthLayout } from '@/layouts/AuthLayout'
import { useAuth } from '@/features/auth/AuthContext'
import {
  inviteRegisterSchema,
  type InviteRegisterFormValues,
} from '@/features/auth/schemas'
import {
  InviteRegistrationError,
  mapInviteErrorToMessage,
  submitInviteRegistration,
} from '@/services/invite'

export default function RegisterPage() {
  const [searchParams] = useSearchParams()
  const { user, isLoading, signIn } = useAuth()
  const navigate = useNavigate()
  const [serverError, setServerError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<InviteRegisterFormValues>({
    resolver: zodResolver(inviteRegisterSchema),
    defaultValues: {
      code: (searchParams.get('code') ?? '').slice(0, 256),
      display_name: '',
      email: '',
      password: '',
    },
  })

  if (!isLoading && user) {
    return <Navigate to="/" replace />
  }

  const onSubmit = async (values: InviteRegisterFormValues) => {
    setServerError(null)
    try {
      await submitInviteRegistration({
        code: values.code,
        email: values.email,
        password: values.password,
        display_name: values.display_name,
      })
    } catch (err) {
      if (err instanceof InviteRegistrationError) {
        setServerError(err.message)
      } else {
        setServerError(mapInviteErrorToMessage('server_error', 500))
      }
      return
    }

    const { error: signInError } = await signIn(values.email, values.password)
    if (signInError) {
      toast.success('Đã tạo tài khoản. Vui lòng đăng nhập để tiếp tục.')
      navigate('/login', { replace: true })
      return
    }

    toast.success('Đăng ký tài khoản thành công.')
    navigate('/', { replace: true })
  }

  return (
    <AuthLayout
      title="Đăng ký bằng mã mời"
      subtitle="Nền tảng chỉ mở đăng ký cho thành viên được quản trị viên cấp mã mời."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError ? (
          <div
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
          >
            {serverError}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="register-code">Mã mời</Label>
          <Input
            id="register-code"
            type="text"
            autoComplete="off"
            placeholder="Nhập mã mời từ quản trị viên"
            aria-invalid={Boolean(errors.code)}
            {...register('code')}
          />
          {errors.code ? (
            <p className="text-xs text-destructive">{errors.code.message}</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="register-display-name">Tên hiển thị</Label>
          <Input
            id="register-display-name"
            type="text"
            autoComplete="name"
            placeholder="Nguyễn Văn A"
            aria-invalid={Boolean(errors.display_name)}
            {...register('display_name')}
          />
          {errors.display_name ? (
            <p className="text-xs text-destructive">{errors.display_name.message}</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="register-email">Email</Label>
          <Input
            id="register-email"
            type="email"
            autoComplete="email"
            placeholder="ban@example.com"
            aria-invalid={Boolean(errors.email)}
            {...register('email')}
          />
          {errors.email ? (
            <p className="text-xs text-destructive">{errors.email.message}</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="register-password">Mật khẩu</Label>
          <Input
            id="register-password"
            type="password"
            autoComplete="new-password"
            placeholder="Tối thiểu 8 ký tự"
            aria-invalid={Boolean(errors.password)}
            {...register('password')}
          />
          {errors.password ? (
            <p className="text-xs text-destructive">{errors.password.message}</p>
          ) : null}
        </div>

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Đang tạo tài khoản...' : 'Tạo tài khoản'}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Đã có tài khoản?{' '}
        <Link
          to="/login"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Đăng nhập
        </Link>
      </p>
    </AuthLayout>
  )
}
