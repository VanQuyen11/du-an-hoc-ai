import { Backend } from './backend'
import { cleanup } from './cleanup'
import { checkFrontendEnvironment, readEnvironment } from './environment'
import { initializeState } from './state'

export default async function globalSetup(): Promise<void> {
  const env = readEnvironment()
  checkFrontendEnvironment(env)
  initializeState()
  try {
    const backend = new Backend(env)
    await backend.provision('student', 'student')
    await backend.provision('otherStudent', 'student')
    await backend.provision('admin', 'admin')
  } catch (error) {
    try {
      await cleanup()
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'E2E setup failed and cleanup needs attention.')
    }
    throw error
  }
}
