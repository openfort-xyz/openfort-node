import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EncryptionError } from '../errors'
import { APIError } from '../openapi-client/errors'

const { importPrivateKey } = vi.hoisted(() => ({ importPrivateKey: vi.fn() }))

vi.mock('../openapi-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../openapi-client')>()
  return { ...actual, importPrivateKey }
})

const { EvmClient } = await import('./evm/evmClient')
const { SolanaClient } = await import('./solana/solanaClient')

const privateKey = `0x${'11'.repeat(32)}`

describe.each([
  ['EvmClient', () => new EvmClient()],
  ['SolanaClient', () => new SolanaClient()],
])('%s.importAccount', (_name, makeClient) => {
  beforeEach(() => {
    importPrivateKey.mockReset()
  })

  it('surfaces API errors from the import call unchanged', async () => {
    const apiError = new APIError(403, 'forbidden', 'Access forbidden')
    importPrivateKey.mockRejectedValue(apiError)

    const result = makeClient().importAccount({ privateKey })

    await expect(result).rejects.toBe(apiError)
    await expect(result).rejects.not.toBeInstanceOf(EncryptionError)
  })

  it('sends an encrypted key to the import endpoint', async () => {
    importPrivateKey.mockResolvedValue({
      id: 'acc_1',
      address: '0x0000000000000000000000000000000000000001',
      walletId: 'wal_1',
    })

    await makeClient().importAccount({ privateKey })

    expect(importPrivateKey).toHaveBeenCalledTimes(1)
    const [body] = importPrivateKey.mock.calls[0]
    expect(typeof body.encryptedPrivateKey).toBe('string')
    expect(body.encryptedPrivateKey).not.toContain('11'.repeat(32))
  })
})
