import { z } from 'zod'

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập email.')
    .email('Địa chỉ email không hợp lệ.'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu.'),
})

export type LoginFormValues = z.infer<typeof loginSchema>

export const inviteRegisterSchema = z.object({
  code: z
    .string()
    .trim()
    .min(4, 'Mã mời cần có ít nhất 4 ký tự.')
    .max(128, 'Mã mời quá dài.'),
  display_name: z
    .string()
    .trim()
    .min(2, 'Tên hiển thị cần có ít nhất 2 ký tự.')
    .max(80, 'Tên hiển thị tối đa 80 ký tự.'),
  email: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập email.')
    .email('Địa chỉ email không hợp lệ.'),
  password: z
    .string()
    .min(8, 'Mật khẩu cần có ít nhất 8 ký tự.')
    .max(128, 'Mật khẩu tối đa 128 ký tự.'),
})

export type InviteRegisterFormValues = z.infer<typeof inviteRegisterSchema>

export const changePasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'Mật khẩu mới cần có ít nhất 8 ký tự.')
      .max(128, 'Mật khẩu tối đa 128 ký tự.'),
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu xác nhận không khớp.',
  })

export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>
