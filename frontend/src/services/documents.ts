import { requireSupabaseClient } from '@/lib/supabase'

export async function createShareableDocumentSignedUrl(
  storagePath: string,
  expiresInSeconds = 60,
): Promise<string> {
  const client = requireSupabaseClient()

  const { data, error } = await client.storage
    .from('documents')
    .createSignedUrl(storagePath, expiresInSeconds)

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Không thể tạo liên kết tải xuống.')
  }

  return data.signedUrl
}
