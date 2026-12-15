import { supabaseEnv } from '@/lib/supabase'

export type InviteErrorCode =
  | 'invalid_request'
  | 'invalid_or_expired_code'
  | 'email_taken'
  | 'server_error'

export interface InviteRegistrationPayload {
  code: string
  email: string
  password: string
  display_name: string
}

export interface InviteRegistrationResponse {
  ok?: boolean
  error?: string
}

export class InviteRegistrationError extends Error {
  readonly code: string
  readonly status: number

  constructor(code: string, status: number) {
    super(mapInviteErrorToMessage(code, status))
    this.name = 'InviteRegistrationError'
    this.code = code
    this.status = status
  }
}

export function mapInviteErrorToMessage(errorCode?: string | null, status?: number): string {
  switch (errorCode) {
    case 'invalid_request':
      return 'Thông tin đăng ký chưa hợp lệ. Vui lòng kiểm tra lại các trường đã nhập.'
    case 'invalid_or_expired_code':
      return 'Mã mời không hợp lệ, đã hết hạn hoặc đã được sử dụng.'
    case 'email_taken':
      return 'Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác.'
    case 'server_error':
      return 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau ít phút.'
    default:
      break
  }

  if (status === 400) {
    return 'Thông tin đăng ký chưa hợp lệ. Vui lòng kiểm tra lại các trường đã nhập.'
  }
  if (status === 403) {
    return 'Mã mời không hợp lệ, đã hết hạn hoặc đã được sử dụng.'
  }
  if (status === 409) {
    return 'Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác.'
  }
  if (status && status >= 500) {
    return 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau ít phút.'
  }
  return 'Không thể hoàn tất đăng ký lúc này. Vui lòng kiểm tra kết nối mạng và thử lại.'
}

export async function submitInviteRegistration(
  payload: InviteRegistrationPayload,
  env = supabaseEnv,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  if (!env.isConfigured) {
    throw new InviteRegistrationError('server_error', 500)
  }

  const endpoint = `${env.url.replace(/\/+$/, '')}/functions/v1/invite-user`
  let response: Response

  try {
    response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.anonKey,
        Authorization: `Bearer ${env.anonKey}`,
      },
      body: JSON.stringify(payload),
    })
  } catch {
    throw new InviteRegistrationError('network_error', 0)
  }

  let body: InviteRegistrationResponse | null = null
  try {
    body = (await response.json()) as InviteRegistrationResponse
  } catch {
    body = null
  }

  if (!response.ok || body?.ok !== true) {
    throw new InviteRegistrationError(body?.error ?? 'unknown_error', response.status)
  }
}
