import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { JoinCodeForm } from './JoinCodeForm'

describe('join-code form', () => {
  it('shows validation and does not submit malformed codes', async () => {
    const user = userEvent.setup(), onJoin = vi.fn()
    render(<JoinCodeForm onJoin={onJoin} />)
    await user.type(screen.getByLabelText('Mã mời nhóm'), 'wrong-code')
    await user.click(screen.getByRole('button', { name: 'Tham gia' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Mã mời gồm 64 ký tự')
    expect(onJoin).not.toHaveBeenCalled()
  })
  it('submits a trimmed code and clears the field on success', async () => {
    const user = userEvent.setup(), onJoin = vi.fn().mockResolvedValue('group')
    render(<JoinCodeForm onJoin={onJoin} />)
    await user.type(screen.getByLabelText('Mã mời nhóm'), ` ${'b'.repeat(64)} `)
    await user.click(screen.getByRole('button', { name: 'Tham gia' }))
    expect(onJoin).toHaveBeenCalledWith('b'.repeat(64))
    await waitFor(() => expect(screen.getByLabelText('Mã mời nhóm')).toHaveValue(''))
  })
  it('keeps the code and reports revoked or expired codes', async () => {
    const user = userEvent.setup(), onJoin = vi.fn().mockRejectedValue(new Error('Mã mời đã hết hạn.'))
    render(<JoinCodeForm onJoin={onJoin} />)
    await user.type(screen.getByLabelText('Mã mời nhóm'), 'c'.repeat(64))
    await user.click(screen.getByRole('button', { name: 'Tham gia' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Mã mời đã hết hạn.')
    expect(screen.getByLabelText('Mã mời nhóm')).toHaveValue('c'.repeat(64))
    expect(screen.getByRole('button', { name: 'Tham gia' })).toBeEnabled()
  })
})
