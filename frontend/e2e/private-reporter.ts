import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { Readable } from 'node:stream'
import type { EventEmitter } from 'node:events'
import type { Reporter, TestCase, TestError, TestResult, TestStep } from '@playwright/test/reporter'
import { readState } from './state'

interface ZipEntry { fileName: string }
interface ReadZip extends EventEmitter {
  readEntry(): void
  close(): void
  openReadStream(entry: ZipEntry, callback: (error: Error | null, stream: Readable) => void): void
}
interface WriteZip {
  outputStream: Readable
  addBuffer(buffer: Buffer, name: string): void
  end(): void
}

const require = createRequire(import.meta.url)
const zipTools = require('playwright-core/lib/utilsBundle') as {
  yauzl: { open(path: string, options: { lazyEntries: boolean }, callback: (error: Error | null, zip: ReadZip) => void): void }
  yazl: { ZipFile: new () => WriteZip }
}

async function zipEntries(path: string): Promise<Array<{ name: string; body: Buffer }>> {
  return new Promise((resolve, reject) => {
    zipTools.yauzl.open(path, { lazyEntries: true }, (error, zip) => {
      if (error) { reject(error); return }
      const entries: Array<{ name: string; body: Buffer }> = []
      const fail = (failure: unknown) => { zip.close(); reject(failure) }
      zip.on('error', fail)
      zip.on('end', () => resolve(entries))
      zip.on('entry', (entry: ZipEntry) => {
        if (entry.fileName.endsWith('/')) { zip.readEntry(); return }
        zip.openReadStream(entry, (streamError, stream) => {
          if (streamError) { fail(streamError); return }
          void (async () => {
            const chunks: Buffer[] = []
            for await (const chunk of stream) chunks.push(Buffer.from(chunk))
            entries.push({ name: entry.fileName, body: Buffer.concat(chunks) })
            zip.readEntry()
          })().catch(fail)
        })
      })
      zip.readEntry()
    })
  })
}

function redactBuffer(body: Buffer, secrets: Set<string>): Buffer {
  for (const secret of secrets) {
    const needle = Buffer.from(secret)
    const chunks: Buffer[] = []
    let offset = 0
    let match = body.indexOf(needle)
    if (match < 0) continue
    while (match >= 0) {
      chunks.push(body.subarray(offset, match), Buffer.from('[REDACTED]'))
      offset = match + needle.length
      match = body.indexOf(needle, offset)
    }
    chunks.push(body.subarray(offset))
    body = Buffer.concat(chunks)
  }
  return body
}

async function redactTrace(path: string, secrets: Set<string>): Promise<void> {
  const entries = await zipEntries(path)
  const zip = new zipTools.yazl.ZipFile()
  const chunks: Buffer[] = []
  const done = (async () => {
    for await (const chunk of zip.outputStream) chunks.push(Buffer.from(chunk))
  })()
  for (const entry of entries) zip.addBuffer(redactBuffer(entry.body, secrets), entry.name)
  zip.end()
  await done
  writeFileSync(path, Buffer.concat(chunks))
}

export default class PrivateReporter implements Reporter {
  private readonly secrets = new Set<string>()
  private readonly traces = new Set<string>()

  private refresh(): void {
    if (!process.env.E2E_STATE_FILE || !existsSync(process.env.E2E_STATE_FILE)) return
    for (const value of Object.values(readState().accounts)) {
      this.secrets.add(value.email)
      this.secrets.add(value.password)
    }
  }

  private redact(value: string): string {
    return redactBuffer(Buffer.from(value), this.secrets).toString('utf8')
  }

  private redactError(error?: TestError): void {
    if (!error) return
    for (const key of ['message', 'stack', 'snippet', 'value'] as const) {
      if (error[key]) error[key] = this.redact(error[key]!)
    }
  }

  private redactStep(step: TestStep): void {
    step.title = this.redact(step.title)
    const details = step as TestStep & { subtitle?: string; params?: Record<string, unknown> }
    if (details.subtitle) details.subtitle = this.redact(details.subtitle)
    if (details.params) details.params = JSON.parse(this.redact(JSON.stringify(details.params))) as Record<string, unknown>
    this.redactError(step.error)
  }

  onStepBegin(_test: TestCase, _result: TestResult, step: TestStep): void {
    this.refresh()
    this.redactStep(step)
  }

  onStepEnd(_test: TestCase, _result: TestResult, step: TestStep): void {
    this.redactStep(step)
  }

  onTestEnd(_test: TestCase, result: TestResult): void {
    this.refresh()
    for (const error of result.errors) this.redactError(error)
    const visit = (step: TestStep) => {
      this.redactStep(step)
      for (const child of step.steps) visit(child)
    }
    for (const step of result.steps) visit(step)
    for (const attachment of result.attachments) {
      if (attachment.name === 'trace' && attachment.path) this.traces.add(attachment.path)
      else if (attachment.path && existsSync(attachment.path)) {
        writeFileSync(attachment.path, redactBuffer(readFileSync(attachment.path), this.secrets))
      }
      if (attachment.body) attachment.body = redactBuffer(attachment.body, this.secrets)
    }
  }

  async onEnd(): Promise<void> {
    let failed = false
    for (const path of this.traces) {
      try { await redactTrace(path, this.secrets) } catch {
        writeFileSync(path, Buffer.alloc(0))
        failed = true
      }
    }
    if (failed) throw new Error('E2E: trace redaction failed; unsafe traces were cleared.')
  }
}
