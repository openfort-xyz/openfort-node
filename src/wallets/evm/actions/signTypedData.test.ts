import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ sign: vi.fn() }))

vi.mock('../../../openapi-client', () => ({ sign: mocks.sign }))

import { signTypedData } from './signTypedData'

const SIGNATURE = `0x${'11'.repeat(64)}1b`

const DOMAIN_TYPE = [
  { name: 'name', type: 'string' },
  { name: 'version', type: 'string' },
  { name: 'chainId', type: 'uint256' },
  { name: 'verifyingContract', type: 'address' },
]

const permit = {
  domain: {
    name: 'USD Coin',
    version: '2',
    chainId: 8453,
    verifyingContract: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  },
  types: {
    Permit: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
      { name: 'value', type: 'uint256' },
    ],
  },
  primaryType: 'Permit',
  message: {
    owner: '0x0000000000000000000000000000000000000001',
    spender: '0x0000000000000000000000000000000000000002',
    value: 2n ** 200n,
  },
} as const

describe('signTypedData', () => {
  beforeEach(() => {
    mocks.sign.mockReset()
    mocks.sign.mockResolvedValue({ signature: SIGNATURE })
  })

  it('sends the typed data as structure, with bigints as decimal strings', async () => {
    await signTypedData({
      address: '0x0000000000000000000000000000000000000001',
      accountId: 'acc_1',
      typedData: permit,
    })

    expect(mocks.sign).toHaveBeenCalledWith('acc_1', {
      typedData: {
        domain: permit.domain,
        types: { EIP712Domain: DOMAIN_TYPE, ...permit.types },
        primaryType: 'Permit',
        message: { ...permit.message, value: (2n ** 200n).toString() },
      },
    })
  })

  it('keeps a bigint chain id in the domain type it sends', async () => {
    await signTypedData({
      address: '0x0000000000000000000000000000000000000001',
      accountId: 'acc_1',
      typedData: { ...permit, domain: { ...permit.domain, chainId: 8453n } },
    })

    const { typedData } = mocks.sign.mock.calls[0][1]
    expect(typedData.domain.chainId).toBe('8453')
    expect(typedData.types.EIP712Domain).toEqual(DOMAIN_TYPE)
  })

  it('sends an empty domain and domain type when no domain is given', async () => {
    const { domain: _domain, ...withoutDomain } = permit

    await signTypedData({
      address: '0x0000000000000000000000000000000000000001',
      accountId: 'acc_1',
      typedData: withoutDomain,
    })

    const { typedData } = mocks.sign.mock.calls[0][1]
    expect(typedData.domain).toEqual({})
    expect(typedData.types.EIP712Domain).toEqual([])
  })

  it('returns the signature the API produced', async () => {
    const result = await signTypedData({
      address: '0x0000000000000000000000000000000000000001',
      accountId: 'acc_1',
      typedData: permit,
    })

    expect(result.signature).toBe(SIGNATURE)
  })
})
