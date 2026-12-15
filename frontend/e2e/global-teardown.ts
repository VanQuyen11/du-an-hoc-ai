import { cleanup } from './cleanup'

export default async function globalTeardown(): Promise<void> {
  await cleanup()
}
