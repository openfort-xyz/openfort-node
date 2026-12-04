import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EncryptionError } from '../errors'
import { APIError } from '../openapi-client/errors'

const { importPrivateKey, encryptForImport } = vi.hoisted(() => ({
  importPrivateKey: vi.fn(),
  encryptForImport: vi.fn(),
}))

vi.mock('../openapi-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../openapi-client')>()
  return { ...actual, importPrivateKey }
})

const realEncryption = await vi.importActual<
  typeof import('../utilities/encryption')
>('../utilities/encryption')

vi.mock('../utilities/encryption', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../utilities/encryption')>()
  return { ...actual, encryptForImport }
})

const { EvmClient } = await import('./evm/evmClient')
const { SolanaClient } = await import('./solana/solanaClient')

const privateKey = `0x${'11'.repeat(32)}`

describe.each([
  ['EvmClient', () => new EvmClient(), 'EVM'],
  ['SolanaClient', () => new SolanaClient(), 'SVM'],
] as const)('%s.importAccount', (_name, makeClient, expectedChainType) => {
  beforeEach(() => {
    importPrivateKey.mockReset()
    encryptForImport.mockReset()
    encryptForImport.mockImplementation(realEncryption.encryptForImport)
  })

  it('surfaces API errors from the import call unchanged', async () => {
    const apiError = new APIError(403, 'forbidden', 'Access forbidden')
    importPrivateKey.mockRejectedValue(apiError)

    const result = makeClient().importAccount({ privateKey })

    await expect(result).rejects.toBe(apiError)
    await expect(result).rejects.not.toBeInstanceOf(EncryptionError)
  })

  it('wraps local encryption failures in EncryptionError without calling the import API', async () => {
    encryptForImport.mockImplementationOnce(() => {
      throw new Error('invalid public key')
    })

    const result = makeClient().importAccount({ privateKey })

    await expect(result).rejects.toBeInstanceOf(EncryptionError)
    await expect(result).rejects.toThrow(
      /Failed to encrypt private key: invalid public key/,
    )
    expect(importPrivateKey).not.toHaveBeenCalled()
  })

  it('sends an encrypted key with the expected chainType to the import endpoint', async () => {
    importPrivateKey.mockResolvedValue({
      id: 'acc_1',
      address: '0x0000000000000000000000000000000000000001',
      walletId: 'wal_1',
    })

    await makeClient().importAccount({ privateKey })

    expect(importPrivateKey).toHaveBeenCalledTimes(1)
    const [body] = importPrivateKey.mock.calls[0]
    expect(body.chainType).toBe(expectedChainType)
    expect(typeof body.encryptedPrivateKey).toBe('string')
    expect(body.encryptedPrivateKey).not.toContain('11'.repeat(32))
  })
})
