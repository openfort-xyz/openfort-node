import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import Openfort, { ShieldAuthProvider } from './index'

type SeenRequest = { method?: string; url?: string; body: unknown }

let seen: SeenRequest[] = []
let server: Server
let baseUrl: string
let openfort: Openfort

const metadata = {
  acceptedTerms: true,
  acceptedTermsAt: '2026-11-18T12:00:00.000Z',
  termsVersion: null,
}

const storedMetadata = {
  acceptedTerms: true,
  acceptedTermsAt: '2026-11-18T12:00:00.000Z',
}

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
    })
    req.on('end', () => {
      seen.push({
        method: req.method,
        url: req.url,
        body: raw ? JSON.parse(raw) : undefined,
      })
      let body: unknown = {}
      if (req.url === '/v2/users/pregenerate') {
        body = {
          user: 'usr_1',
          metadata: storedMetadata,
          accounts: [
            {
              id: 'acc_1',
              address: '0x0000000000000000000000000000000000000001',
              chainType: 'EVM',
              recoveryShare: 'share_1',
              signer: 'sig_1',
            },
          ],
        }
      } else if (req.url?.startsWith('/v2/users/')) {
        body = { id: 'usr_1', metadata: storedMetadata }
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const { port } = server.address() as AddressInfo
  baseUrl = `http://127.0.0.1:${port}`
  openfort = new Openfort('sk_test_x', {
    basePath: baseUrl,
  })
})

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve())),
  )
})

beforeEach(() => {
  seen = []
})

describe('user metadata', () => {
  it('iam.users.update sends PATCH /v2/users/{id} with the metadata body', async () => {
    const user = await openfort.iam.users.update('usr_1', { metadata })

    expect(seen).toEqual([
      { method: 'PATCH', url: '/v2/users/usr_1', body: { metadata } },
    ])
    expect(user.metadata).toEqual(storedMetadata)
  })

  it.each([
    ['evm', () => openfort.accounts.evm.embedded],
    ['solana', () => openfort.accounts.solana.embedded],
  ])('%s embedded pregenerate forwards metadata and strips recoveryShare', async (_, embedded) => {
    const account = await embedded().pregenerate(
      { thirdPartyUserId: 'ext_1', metadata },
      {
        shieldApiKey: 'shield_key',
        shieldApiSecret: 'shield_secret',
        encryptionShare: 'enc_share',
        shieldAuthProvider: ShieldAuthProvider.OPENFORT,
        shieldApiBaseUrl: baseUrl,
      },
    )

    const pregenerate = seen.find((r) => r.url === '/v2/users/pregenerate')
    expect(pregenerate?.method).toBe('POST')
    expect(pregenerate?.body).toMatchObject({
      thirdPartyUserId: 'ext_1',
      metadata,
    })
    expect(account.id).toBe('acc_1')
    expect('recoveryShare' in account).toBe(false)
  })

  it('accounts.embedded.pregenerate forwards metadata and returns stored metadata', async () => {
    const result = await openfort.accounts.embedded.pregenerate(
      {
        email: 'user@example.com',
        accounts: [{ chainType: 'EVM' }],
        metadata,
      },
      {
        shieldApiKey: 'shield_key',
        shieldApiSecret: 'shield_secret',
        encryptionShare: 'enc_share',
        shieldAuthProvider: ShieldAuthProvider.OPENFORT,
        shieldApiBaseUrl: baseUrl,
      },
    )

    const pregenerate = seen.find((r) => r.url === '/v2/users/pregenerate')
    expect(pregenerate?.method).toBe('POST')
    expect(pregenerate?.body).toMatchObject({
      email: 'user@example.com',
      metadata,
    })
    expect(result.user).toBe('usr_1')
    expect(result.metadata).toEqual(storedMetadata)
    expect(result.accounts).toHaveLength(1)
    expect('recoveryShare' in result.accounts[0]).toBe(false)
  })
})
