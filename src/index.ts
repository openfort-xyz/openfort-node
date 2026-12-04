import { createHmac, timingSafeEqual } from 'node:crypto'
import {
  entropy,
  type Share,
  type ShieldAuthOptions,
  ShieldAuthProvider,
  ShieldSDK,
} from '@openfort/shield-js'
import {
  InvalidAPIKeyFormatError,
  InvalidPublishableKeyFormatError,
  MissingAPIKeyError,
  UserInputValidationError,
} from './errors'
import * as api from './openapi-client'
import {
  configure,
  type OpenfortRequestInfo,
} from './openapi-client/openfortApiClient'
import { EvmClient } from './wallets/evm/evmClient'
import { SolanaClient } from './wallets/solana/solanaClient'

// Re-export ShieldAuthProvider for convenience
export { ShieldAuthProvider } from '@openfort/shield-js'

import { sendTransaction, update } from './wallets/evm/actions/'
import {
  sendRawTransaction as sendRawSolanaTransaction,
  sendTransaction as sendSolanaTransaction,
  transfer as solanaTransfer,
} from './wallets/solana/actions/'

/**
 * Configuration options for the Openfort client
 */
export interface OpenfortOptions {
  /** API base URL (optional) */
  basePath?: string
  /** Wallet secret for X-Wallet-Auth header (optional) */
  walletSecret?: string
  /** Enable debug logging (optional) */
  debugging?: boolean
  /** Publishable key for client-side auth endpoints (pk_live_... or pk_test_...) */
  publishableKey?: string
  /** Webhook signing secret (whsec_...) from the dashboard, used by constructWebhookEvent (optional) */
  webhookSecret?: string
  /**
   * Observability callback invoked after every API request (successful or not)
   * with its request id, method, path, status, and duration. The request id is
   * also sent as `x-request-id` and adopted by the Openfort API as its own
   * request/trace id, so it joins your logs to Openfort's.
   */
  onRequest?: (info: OpenfortRequestInfo) => void
}

/**
 * Input for pregenerating a single embedded account for a user
 * via `accounts.evm.embedded.pregenerate` / `accounts.solana.embedded.pregenerate`.
 *
 * For multi-account pregeneration in a single call (e.g. EVM + SVM), use the
 * lower-level `pregenerateUserV2` from the generated client and pass an `accounts` array.
 */
export type EmbeddedPregenerateInput = Pick<
  api.PregenerateUserRequestV2,
  'email' | 'thirdPartyUserId' | 'thirdPartyProvider' | 'metadata'
> &
  Omit<api.PregenerateAccountConfig, 'chainType'>

/**
 * Configuration for pre-generating embedded accounts with Shield
 */
export interface ShieldConfiguration {
  /** Shield API key */
  shieldApiKey: string
  /** Shield API secret */
  shieldApiSecret: string
  /** Encryption share for the recovery share */
  encryptionShare: string
  /** Shield auth provider type */
  shieldAuthProvider: ShieldAuthProvider
  /** Shield API base URL (optional, defaults to https://shield.openfort.io) */
  shieldApiBaseUrl?: string
}

/**
 * Validates that a string is a valid Openfort secret API key format.
 * @param key - The key to validate
 * @returns true if valid
 */
function isValidSecretKey(key: string): boolean {
  return key.startsWith('sk_test_') || key.startsWith('sk_live_')
}

/**
 * Validates that a string is a valid Openfort publishable key format.
 * @param key - The key to validate
 * @returns true if valid
 */
function isValidPublishableKey(key: string): boolean {
  return key.startsWith('pk_test_') || key.startsWith('pk_live_')
}

/**
 * The Openfort SDK client.
 * Provides access to all Openfort API endpoints and wallet functionality.
 *
 * Environment variables (all optional, constructor options take precedence):
 * - `OPENFORT_SECRET_KEY` - Secret API key (sk_test_... or sk_live_...)
 * - `OPENFORT_WALLET_SECRET` - Wallet secret for backend wallet operations
 * - `OPENFORT_PUBLISHABLE_KEY` - Publishable key for auth endpoints (pk_test_... or pk_live_...)
 * - `OPENFORT_BASE_URL` - Custom API base URL
 *
 * @example
 * ```typescript
 * import Openfort from '@openfort/openfort-node';
 *
 * // Using environment variables
 * const openfort = new Openfort();
 *
 * // Or with explicit API key
 * const openfort = new Openfort('sk_test_...');
 *
 * // Or with options
 * const openfort = new Openfort('sk_test_...', {
 *   walletSecret: 'your-wallet-secret',
 *   publishableKey: 'pk_test_...',
 * });
 *
 * // Create a player
 * const player = await openfort.players.create({ name: 'Player-1' });
 *
 * // Get an account (V2)
 * const account = await openfort.accounts.get('acc_...');
 *
 * // Create an account (V1 legacy)
 * const newAccount = await openfort.accounts.v1.create({ player: player.id, chainId: 1 });
 * ```
 */
class Openfort {
  private readonly _webhookSecret: string | undefined
  private _evmClient?: EvmClient
  private _solanaClient?: SolanaClient

  constructor(apiKey?: string, options?: string | OpenfortOptions) {
    // Resolve API key: explicit parameter > environment variable
    const resolvedApiKey = apiKey || process.env.OPENFORT_SECRET_KEY

    // Resolve options
    const resolvedBasePath =
      typeof options === 'string'
        ? options
        : options?.basePath || process.env.OPENFORT_BASE_URL

    const resolvedWalletSecret =
      typeof options === 'object'
        ? options.walletSecret || process.env.OPENFORT_WALLET_SECRET
        : process.env.OPENFORT_WALLET_SECRET

    const resolvedPublishableKey =
      typeof options === 'object'
        ? options.publishableKey || process.env.OPENFORT_PUBLISHABLE_KEY
        : process.env.OPENFORT_PUBLISHABLE_KEY

    const resolvedWebhookSecret =
      typeof options === 'object'
        ? options.webhookSecret || process.env.OPENFORT_WEBHOOK_SECRET
        : process.env.OPENFORT_WEBHOOK_SECRET

    const debugging =
      typeof options === 'object' ? options.debugging : undefined

    // Validate API key presence
    if (!resolvedApiKey) {
      throw new MissingAPIKeyError()
    }

    // Validate API key format
    if (!isValidSecretKey(resolvedApiKey)) {
      throw new InvalidAPIKeyFormatError(resolvedApiKey)
    }

    // Validate publishable key format if provided
    if (
      resolvedPublishableKey &&
      !isValidPublishableKey(resolvedPublishableKey)
    ) {
      throw new InvalidPublishableKeyFormatError(resolvedPublishableKey)
    }

    this._webhookSecret = resolvedWebhookSecret

    // Configure the API client
    configure({
      apiKey: resolvedApiKey,
      basePath: resolvedBasePath,
      walletSecret: resolvedWalletSecret,
      debugging,
      publishableKey: resolvedPublishableKey,
      onRequest: typeof options === 'object' ? options.onRequest : undefined,
    })
  }

  // ============================================
  // Accounts API
  // ============================================

  /**
   * Unified accounts namespace for managing wallets across chains.
   *
   * @example
   * ```typescript
   * // Create a backend wallet (Developer custody)
   * const wallet = await openfort.accounts.evm.backend.create({ name: 'Treasury' })
   *
   * // Pregenerate an embedded wallet (User custody)
   * const embedded = await openfort.accounts.evm.embedded.pregenerate(
   *   { email: 'user@example.com' },
   *   shieldConfig
   * )
   *
   * // List all accounts
   * const all = await openfort.accounts.list()
   *
   * // List with filters
   * const evmBackend = await openfort.accounts.list({
   *   chainType: 'EVM',
   *   custody: 'Developer',
   * })
   *
   * // V1 API
   * await openfort.accounts.v1.create({ player: 'pla_...', chainId: 1 })
   * ```
   */
  public get accounts() {
    // Lazily initialize clients
    if (!this._evmClient) {
      this._evmClient = new EvmClient()
    }
    if (!this._solanaClient) {
      this._solanaClient = new SolanaClient()
    }
    const evmClient = this._evmClient
    const solanaClient = this._solanaClient

    return {
      /** List all accounts across chains */
      list: api.getAccountsV2,
      /** Chain-agnostic embedded wallet operations (User custody) */
      embedded: {
        /**
         * Pregenerate one or more embedded accounts for a user in a single call.
         * Each entry in `req.accounts` produces its own key material. All recovery
         * shares are pre-registered with Shield (entropy: project) before this
         * resolves; on any failure the created user is rolled back.
         *
         * @example
         * ```typescript
         * const { user, accounts } = await openfort.accounts.embedded.pregenerate(
         *   {
         *     email: 'user@example.com',
         *     accounts: [{ chainType: 'EVM' }, { chainType: 'SVM' }],
         *   },
         *   shieldConfig,
         * )
         * ```
         */
        pregenerate: (
          req: api.PregenerateUserRequestV2,
          shieldConfig: ShieldConfiguration,
        ) => this.pregenerateUserMulti(req, shieldConfig),
      },
      /** EVM accounts */
      evm: {
        /** List EVM accounts */
        list: (params?: Omit<api.GetAccountsV2Params, 'chainType'>) =>
          api.getAccountsV2({ ...params, chainType: 'EVM' }),
        /** Backend wallet operations (Developer custody) */
        backend: {
          /** Create EVM backend wallet */
          create: evmClient.createAccount.bind(evmClient),
          /** List EVM backend wallets */
          list: evmClient.listAccounts.bind(evmClient),
          /** Get backend wallet by ID or address */
          get: evmClient.getAccount.bind(evmClient),
          /** Delete backend wallet */
          delete: api.deleteBackendWallet,
          /** Sign data */
          sign: evmClient.signData.bind(evmClient),
          /** Import private key (with E2E encryption) */
          import: evmClient.importAccount.bind(evmClient),
          /** Export private key (with E2E encryption) */
          export: evmClient.exportAccount.bind(evmClient),
          /** Update EOA to delegated account */
          update: update,
          /** Delegate + create + sign + submit a gasless transaction in one call */
          sendTransaction: sendTransaction,
        },
        /** Embedded wallet operations (User custody) */
        embedded: {
          /** Pregenerate embedded account */
          pregenerate: (
            req: EmbeddedPregenerateInput,
            shieldConfig: ShieldConfiguration,
          ) => this.pregenerateUser(req, 'EVM', shieldConfig),
          /** List embedded accounts */
          list: (
            params?: Omit<api.GetAccountsV2Params, 'chainType' | 'custody'>,
          ) =>
            api.getAccountsV2({ ...params, chainType: 'EVM', custody: 'User' }),
        },
      },
      /** Solana accounts */
      solana: {
        /** List Solana accounts */
        list: (params?: Omit<api.GetAccountsV2Params, 'chainType'>) =>
          api.getAccountsV2({ ...params, chainType: 'SVM' }),
        /** Backend wallet operations (Developer custody) */
        backend: {
          /** Create Solana backend wallet */
          create: solanaClient.createAccount.bind(solanaClient),
          /** List Solana backend wallets */
          list: solanaClient.listAccounts.bind(solanaClient),
          /** Get backend wallet by ID or address */
          get: solanaClient.getAccount.bind(solanaClient),
          /** Delete backend wallet */
          delete: api.deleteBackendWallet,
          /** Sign data */
          sign: solanaClient.signData.bind(solanaClient),
          /** Import private key (with E2E encryption) */
          import: solanaClient.importAccount.bind(solanaClient),
          /** Export private key (with E2E encryption) */
          export: solanaClient.exportAccount.bind(solanaClient),
          /** Send a gasless transaction via Kora */
          sendTransaction: sendSolanaTransaction,
          /** Send a pre-built base64 transaction via Kora gasless flow */
          sendRawTransaction: sendRawSolanaTransaction,
          /** Transfer SOL or SPL tokens (high-level) */
          transfer: solanaTransfer,
        },
        /** Embedded wallet operations (User custody) */
        embedded: {
          /** Pregenerate embedded account */
          pregenerate: (
            req: EmbeddedPregenerateInput,
            shieldConfig: ShieldConfiguration,
          ) => this.pregenerateUser(req, 'SVM', shieldConfig),
          /** List embedded accounts */
          list: (
            params?: Omit<api.GetAccountsV2Params, 'chainType' | 'custody'>,
          ) =>
            api.getAccountsV2({ ...params, chainType: 'SVM', custody: 'User' }),
        },
      },
      /** V1 legacy API */
      v1: {
        list: api.getAccounts,
        create: api.createAccount,
        get: api.getAccount,
      },
    }
  }

  // ============================================
  // Players API
  // ============================================

  /**
   * Player management endpoints.
   * @deprecated Use `openfort.iam.users` for V2 user management.
   */
  public get players() {
    return {
      /** List players */
      list: api.getPlayers,
      /** Create a player */
      create: api.createPlayer,
      /** Get a player by ID */
      get: api.getPlayer,
      /** Update a player */
      update: api.updatePlayer,
      /** Delete a player */
      delete: api.deletePlayer,
    }
  }

  // ============================================
  // Contracts API
  // ============================================

  /**
   * Contract management endpoints
   */
  public get contracts() {
    return {
      /** List contracts */
      list: api.getContracts,
      /** Create a contract */
      create: api.createContract,
      /** Get a contract by ID */
      get: api.getContract,
      /** Update a contract */
      update: api.updateContract,
      /** Delete a contract */
      delete: api.deleteContract,
    }
  }

  // ============================================
  // Policies API
  // ============================================

  /**
   * Policy management endpoints for criteria-based access control.
   *
   * Policies define rules that govern what operations accounts can perform,
   * including transaction signing, message signing, and gas sponsorship.
   * Each policy has a scope (project, account, or transaction), a priority,
   * and an ordered list of rules. Each rule specifies an action (accept/reject),
   * an operation, and criteria that must all match (AND logic).
   *
   * **Supported operations:**
   * - EVM: `signEvmTransaction`, `sendEvmTransaction`, `signEvmTypedData`, `signEvmMessage`, `signEvmHash`, `sponsorEvmTransaction`
   * - Solana: `signSolTransaction`, `sendSolTransaction`, `signSolMessage`, `sponsorSolTransaction`
   *
   * **Supported criteria types:**
   * - EVM: `evmAddress`, `ethValue`, `evmNetwork`, `evmData`, `evmMessage`, `evmTypedDataVerifyingContract`, `evmTypedDataField`
   * - Solana: `solAddress`, `solValue`, `splAddress`, `splValue`, `mintAddress`, `programId`, `solNetwork`, `solMessage`, `solData`
   *
   * Policies are evaluated in priority order (highest first). The first matching rule determines the outcome.
   * If policies exist but no rule matches, the operation is rejected (fail-closed).
   *
   * @example
   * ```typescript
   * // Create a policy that only allows transactions to specific addresses on certain chains
   * const policy = await openfort.policies.create({
   *   scope: 'project',
   *   rules: [{
   *     action: 'accept',
   *     operation: 'sponsorEvmTransaction',
   *     criteria: [
   *       { type: 'evmNetwork', operator: 'in', chainIds: [1, 137] },
   *       { type: 'evmAddress', operator: 'in', addresses: ['0x...'] },
   *     ],
   *   }],
   * });
   *
   * // Evaluate whether an operation would be allowed
   * const result = await openfort.policies.evaluate({
   *   operation: 'signEvmTransaction',
   *   accountId: 'acc_...',
   * });
   * ```
   */
  public get policies() {
    return {
      /** List policies, optionally filtered by scope, enabled status, or account */
      list: api.listPolicies,
      /** Create a policy with scope, priority, and criteria-based rules */
      create: api.createPolicyV2,
      /** Get a policy by ID (ply_...) */
      get: api.getPolicyV2,
      /** Update a policy's description, priority, enabled status, or rules */
      update: api.updatePolicyV2,
      /** Soft-delete a policy */
      delete: api.deletePolicyV2,
      /** Pre-flight check: evaluate whether an operation would be allowed without executing it */
      evaluate: api.evaluatePolicyV2,
    }
  }

  // ============================================
  // Fee Sponsorship API
  // ============================================

  /**
   * Fee sponsorship endpoints for sponsoring gas costs on behalf of users.
   *
   * A fee sponsorship links a strategy (how gas is paid) to a policy (which
   * transactions qualify). Create a policy first via `openfort.policies.create()`,
   * then create a fee sponsorship referencing it.
   *
   * **Strategies (`sponsorSchema`):**
   * - `pay_for_user` — Developer fully sponsors gas costs
   * - `charge_custom_tokens` — User pays in ERC-20 tokens (fixed or dynamic exchange rate)
   * - `fixed_rate` — User pays a fixed token amount per transaction
   *
   * **Workflow:**
   * 1. Create a policy via `openfort.policies.create()` with criteria rules
   * 2. Create a fee sponsorship via `openfort.feeSponsorship.create()` linking to that policy
   *
   * When a transaction is submitted without an explicit policy, project-scoped fee
   * sponsorships are auto-discovered and the first matching one is applied.
   *
   * @example
   * ```typescript
   * // 1. Create a policy to sponsor transactions on Polygon
   * const policy = await openfort.policies.create({
   *   scope: 'project',
   *   rules: [{
   *     action: 'accept',
   *     operation: 'sponsorEvmTransaction',
   *     criteria: [{ type: 'evmNetwork', operator: 'in', chainIds: [137] }],
   *   }],
   * });
   *
   * // 2. Create a fee sponsorship with pay_for_user strategy
   * const sponsorship = await openfort.feeSponsorship.create({
   *   name: 'Polygon Gas Sponsorship',
   *   strategy: { sponsorSchema: 'pay_for_user' },
   *   policyId: policy.id,
   * });
   * ```
   */
  public get feeSponsorship() {
    return {
      /** List fee sponsorships, optionally filtered by name, chainId, or enabled status */
      list: api.listFeeSponsorships,
      /** Create a fee sponsorship linked to a policy (policyId required) */
      create: api.createFeeSponsorship,
      /** Get a fee sponsorship by ID (pol_...) */
      get: api.getFeeSponsorship,
      /** Update a fee sponsorship's name, strategy, or linked policy */
      update: api.updateFeeSponsorship,
      /** Soft-delete a fee sponsorship */
      delete: api.deleteFeeSponsorship,
      /** Disable a fee sponsorship (stops it from being applied to transactions) */
      disable: api.disableFeeSponsorship,
      /** Enable a previously disabled fee sponsorship */
      enable: api.enableFeeSponsorship,
    }
  }

  // ============================================
  // Transactions API (v2)
  // ============================================

  /**
   * `/v2/transactions` endpoints for creating and managing on-chain transactions.
   *
   * A transaction represents a desired on-chain action (contract calls, transfers) executed by an
   * account (`acc_`). Gas can be paid by a fee sponsorship (`pol_`, see `/v2/fee-sponsorship`);
   * `waitForReceipt: false` returns at broadcast instead of holding the request until the receipt.
   * Poll `get` until `status` is terminal (`succeeded`, `reverted`, `failed`, `expired`); pass
   * `expand` values (`timeline`, `userOperation`, `logs`, `account`, `user`, `feeSponsorship`)
   * for the heavier payloads, which are omitted by default.
   */
  public get transactions() {
    return {
      /** List transactions (filters: accountId, userId, walletId, feeSponsorshipId, chainId, status) */
      list: api.listTransactionsV2,
      /** Create a transaction from `calls`, executed by the `accountId` account */
      create: api.createTransactionV2,
      /** Get a transaction by ID */
      get: api.getTransactionV2,
      /** Submit the signature of `nextAction.hash` and broadcast the transaction */
      signature: api.submitTransactionSignatureV2,
      /** Estimate gas cost for a transaction before creating it */
      estimateCost: api.estimateTransactionV2,
    }
  }

  // ============================================
  // Transaction Intents API
  // ============================================

  /**
   * Transaction intent endpoints for creating and managing on-chain transactions.
   *
   * Transaction intents represent a desired on-chain action (contract calls, transfers).
   * When a fee sponsorship policy is provided (or auto-discovered from project-scoped policies),
   * gas costs are sponsored according to the policy's strategy.
   *
   * @deprecated Use {@link transactions} (`/v2/transactions`): `policy` is `feeSponsorship` there,
   * `interactions` are `calls`, the receipt is `receipt` and the lifecycle is a single `status` field.
   */
  public get transactionIntents() {
    if (!this._evmClient) {
      this._evmClient = new EvmClient()
    }
    const _evmClient = this._evmClient

    return {
      /** List transaction intents */
      list: api.getTransactionIntents,
      /** Create a transaction intent with contract interactions. */
      create: api.createTransactionIntent,
      /** Get a transaction intent by ID */
      get: api.getTransactionIntent,
      /** Sign a transaction intent */
      signature: api.signature,
      /** Estimate gas cost for a transaction before creating it */
      estimateCost: api.estimateTransactionIntentCost,
    }
  }

  // ============================================
  // Sessions API
  // ============================================

  /**
   * Session management endpoints
   */
  public get sessions() {
    return {
      /** List sessions */
      list: api.getPlayerSessions,
      /** Create a session */
      create: api.createSession,
      /** Get a session by ID */
      get: api.getSession,
      /** Revoke a session */
      revoke: api.revokeSession,
      /** Sign a session */
      signature: api.signatureSession,
    }
  }

  // ============================================
  // Subscriptions API
  // ============================================

  /**
   * Subscription management endpoints
   */
  public get subscriptions() {
    return {
      /** List subscriptions */
      list: api.getSubscriptions,
      /** Create a subscription */
      create: api.createSubscription,
      /** Get a subscription by ID */
      get: api.getSubscription,
      /** Delete a subscription */
      delete: api.deleteSubscription,
    }
  }

  // ============================================
  // Triggers API
  // ============================================

  /**
   * Trigger management endpoints
   */
  public get triggers() {
    return {
      /** List triggers */
      list: api.getTriggers,
      /** Create a trigger */
      create: api.createTrigger,
      /** Get a trigger by ID */
      get: api.getTrigger,
      /** Delete a trigger */
      delete: api.deleteTrigger,
    }
  }

  // ============================================
  // Auth API
  // ============================================

  /**
   * Authentication endpoints
   *
   * @example
   * ```typescript
   * await openfort.auth.verifyThirdParty({ provider: 'firebase', token: '...' });
   * ```
   */
  public get auth() {
    return {
      /** Verify third-party auth provider token (Supabase, Firebase, etc.) */
      verifyThirdParty: api.thirdPartyV2,
    }
  }

  // ============================================
  // IAM API (V2 default, V1 legacy)
  // ============================================

  /**
   * Identity and access management endpoints (V2 default)
   *
   * @example
   * ```typescript
   * // V2 (default) - Users
   * const users = await openfort.iam.users.list();
   * const user = await openfort.iam.users.get('usr_...');
   * await openfort.iam.users.update('usr_...', { metadata: { acceptedTerms: true } });
   *
   * // V1 - Players
   * const players = await openfort.iam.v1.players.list();
   * await openfort.iam.v1.players.create(request, shieldConfig);
   * ```
   */
  public get iam() {
    return {
      /** Get session from access token */
      getSession: this.getSession.bind(this),
      /** User management (V2) */
      users: {
        /** List authenticated users */
        list: api.getAuthUsers,
        /** Get an authenticated user by ID */
        get: api.getAuthUser,
        /**
         * Update a user's metadata. Top-level keys are merged into the stored
         * object: a value replaces that key and `null` removes it.
         */
        update: api.updateUser,
        /** Delete a user */
        delete: api.deleteUser,
      },
      /** OAuth configuration */
      authProvidersConfig: {
        /** Create OAuth config */
        create: api.createOAuthConfig,
        /** Get OAuth config */
        get: api.getOAuthConfig,
        /** List OAuth configs */
        list: api.listOAuthConfig,
        /** Delete OAuth config */
        delete: api.deleteOAuthConfig,
      },
      /** V1 IAM methods */
      v1: {
        /** Auth player management (V1) */
        players: {
          /**
           * Create an auth player with optional embedded account pre-generation.
           * @param req - The create auth player request
           * @param shieldConfig - Optional Shield configuration for storing the recovery share
           * @returns The auth player response
           */
          create: this.createAuthPlayerWithShield.bind(this),
          /** List auth players */
          list: api.getAuthPlayers,
          /** Get an auth player by ID */
          get: api.getAuthPlayer,
          /** Delete an auth player */
          delete: api.deleteAuthPlayer,
        },
        /** Verify auth token */
        verifyToken: api.verifyAuthToken,
        /** Verify OAuth token */
        verifyOAuthToken: api.verifyOAuthToken,
      },
    }
  }

  /**
   * Get session from access token.
   *
   * Resolves to `null` when the access token is missing, malformed, expired or
   * otherwise unusable: `GET /iam/v2/auth/get-session` answers `200` with a
   * `null` body in all of those cases rather than a 4xx, so a caller has to
   * check the result before reading `session` or `user` off it.
   *
   * ```ts
   * const result = await openfort.iam.getSession({ accessToken })
   * if (!result) throw new Error('Invalid or expired session')
   * const { session, user } = result
   * ```
   * @internal
   */
  private getSession(options: {
    accessToken: string
    disableCookieCache?: boolean
  }): Promise<api.authSchemas.GetGetSession200 | null> {
    const { accessToken, disableCookieCache } = options
    return api.authApi.getGetSession(
      disableCookieCache !== undefined ? { disableCookieCache } : undefined,
      { accessToken },
    )
  }

  /**
   * Pre-generate a user with a single embedded account (V2) on the given chain type.
   * If Shield pre-registration fails, the created user will be deleted.
   * @internal
   */
  private async pregenerateUser(
    req: EmbeddedPregenerateInput,
    chainType: api.PregenerateAccountConfigChainType,
    shieldConfig: ShieldConfiguration,
  ): Promise<api.AccountV2Response> {
    const {
      email,
      thirdPartyUserId,
      thirdPartyProvider,
      metadata,
      accountType,
      chainId,
      implementationType,
    } = req

    const response = await api.pregenerateUserV2({
      email,
      thirdPartyUserId,
      thirdPartyProvider,
      metadata,
      accounts: [{ chainType, accountType, chainId, implementationType }],
    })

    const [account] = response.accounts

    try {
      await this.preRegisterWithShield(
        account.recoveryShare,
        response.user,
        thirdPartyUserId,
        shieldConfig,
        account.signer,
      )

      // Return without recoveryShare (it's been stored in Shield)
      const { recoveryShare: _, ...accountResponse } = account
      return accountResponse
    } catch (error) {
      // If anything fails after user creation, delete the created user
      try {
        await api.deleteUser(response.user)
      } catch {
        // Cleanup failed — user may be orphaned, but re-throw original error
      }
      throw error
    }
  }

  /**
   * Create an auth player with optional Shield pre-registration (V1).
   * @internal
   */
  private async createAuthPlayerWithShield(
    req: api.CreateAuthPlayerRequest,
    shieldConfig?: ShieldConfiguration,
  ): Promise<api.AuthPlayerResponse> {
    if (req.preGenerateEmbeddedAccount && !shieldConfig) {
      throw new Error(
        'Pre-generating embedded account requires Shield configuration.',
      )
    }

    const response = await api.createAuthPlayer(req)

    if (response.recoveryShare && shieldConfig) {
      await this.preRegisterWithShield(
        response.recoveryShare,
        response.id,
        req.thirdPartyUserId,
        shieldConfig,
      )
    }

    // Return without recoveryShare (it's been stored in Shield)
    const { recoveryShare: _, ...playerResponse } = response
    return playerResponse as api.AuthPlayerResponse
  }

  /**
   * Pre-generate a user with multiple embedded accounts (V2) in a single call.
   * Pre-registers each account's recovery share with Shield.
   * If Shield pre-registration fails on ANY account, the created user is deleted.
   * @internal
   */
  private async pregenerateUserMulti(
    req: api.PregenerateUserRequestV2,
    shieldConfig: ShieldConfiguration,
  ): Promise<{
    user: string
    accounts: api.AccountV2Response[]
    metadata: api.UserMetadata
  }> {
    const response = await api.pregenerateUserV2(req)

    try {
      const accounts: api.AccountV2Response[] = []
      for (const account of response.accounts) {
        await this.preRegisterWithShield(
          account.recoveryShare,
          response.user,
          req.thirdPartyUserId,
          shieldConfig,
          account.signer,
        )
        // Strip recoveryShare from the returned account (now stored in Shield)
        const { recoveryShare: _, ...accountWithoutShare } = account
        accounts.push(accountWithoutShare)
      }
      return { user: response.user, accounts, metadata: response.metadata }
    } catch (error) {
      // If anything fails after user creation, delete the created user.
      // Shield shares already registered before the failure remain orphaned,
      // but the Castle-side user/account/device rows are rolled back.
      try {
        await api.deleteUser(response.user)
      } catch {
        // Cleanup failed — user may be orphaned, but re-throw original error
      }
      throw error
    }
  }

  /**
   * Pre-register a recovery share with Shield.
   *
   * If `reference` is provided, the share is stored under that reference
   * (typically the signer UUID `sig_<uuid>`), which is what the API uses
   * when resolving an account's recovery method via the signer-reference
   * lookup. Omitting it falls back to user-id based matching only.
   *
   * @internal
   */
  private async preRegisterWithShield(
    recoveryShare: string,
    openfortUserId: string,
    thirdPartyUserId: string | undefined,
    config: ShieldConfiguration,
    reference?: string,
  ): Promise<void> {
    if (
      !config.shieldApiKey ||
      !config.shieldApiSecret ||
      !config.encryptionShare
    ) {
      throw new Error(
        'Shield configuration requires shieldApiKey, shieldApiSecret, and encryptionShare',
      )
    }

    let externalUserId: string

    if (config.shieldAuthProvider === ShieldAuthProvider.OPENFORT) {
      externalUserId = openfortUserId
    } else if (config.shieldAuthProvider === ShieldAuthProvider.CUSTOM) {
      if (!thirdPartyUserId) {
        throw new Error(
          'thirdPartyUserId is required when using CUSTOM Shield auth provider.',
        )
      }
      externalUserId = thirdPartyUserId
    } else {
      throw new Error('Invalid Shield auth provider.')
    }

    const authOptions: ShieldAuthOptions = {
      authProvider: config.shieldAuthProvider,
      encryptionPart: config.encryptionShare,
      externalUserId,
      apiKey: config.shieldApiKey,
      apiSecret: config.shieldApiSecret,
    }

    const share: Share = {
      secret: recoveryShare,
      entropy: entropy.project,
      reference,
    }

    const shieldSDK = new ShieldSDK({
      apiKey: config.shieldApiKey,
      baseURL: config.shieldApiBaseUrl,
    })

    await shieldSDK.preRegister(share, authOptions)
  }

  // ============================================
  // Paymasters API
  // ============================================

  /**
   * Paymaster endpoints for managing ERC-4337 paymasters.
   *
   * Paymasters handle gas payment on-chain for account abstraction (ERC-4337).
   * Fee sponsorships reference a paymaster to determine how user operations are sponsored.
   */
  public get paymasters() {
    return {
      /** Create a paymaster */
      create: api.createPaymaster,
      /** Get a paymaster by ID (pay_...) */
      get: api.getPaymaster,
      /** Update a paymaster */
      update: api.updatePaymaster,
      /** Delete a paymaster */
      delete: api.deletePaymaster,
    }
  }

  // ============================================
  // Utility Methods
  // ============================================

  /**
   * Verifies a webhook's `openfort-signature` header and returns the parsed event.
   *
   * The signature is an HMAC-SHA256 hex digest of the raw body, keyed with the
   * environment's webhook signing secret (`whsec_...`). Pass it as the
   * `webhookSecret` option or set `OPENFORT_WEBHOOK_SECRET`.
   * @param body - The raw request body
   * @param signature - The `openfort-signature` header value
   * @returns The verified webhook event
   */
  public async constructWebhookEvent<T = unknown>(
    body: string,
    signature: string,
  ): Promise<T> {
    if (!this._webhookSecret) {
      throw new UserInputValidationError(
        'Webhook secret is required: pass webhookSecret (the whsec_... value from the dashboard) or set OPENFORT_WEBHOOK_SECRET',
      )
    }
    if (!/^[\da-f]{64}$/i.test(signature)) {
      throw new Error('Invalid signature')
    }
    const expected = createHmac('sha256', this._webhookSecret)
      .update(body, 'utf8')
      .digest()
    if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) {
      throw new Error('Invalid signature')
    }
    try {
      return JSON.parse(body) as T
    } catch {
      throw new Error('Failed to parse webhook payload')
    }
  }

  /**
   * Creates an encryption session with Shield.
   * This is a setup step for configuring encryption before using pregenerate.
   *
   * @param shieldApiKey - Shield API key
   * @param shieldApiSecret - Shield API secret
   * @param encryptionShare - Encryption share for the recovery share
   * @param shieldApiBaseUrl - Shield API base URL (defaults to https://shield.openfort.io)
   * @returns The encryption session ID
   *
   * @example
   * ```typescript
   * const sessionId = await openfort.createEncryptionSession(
   *   'shield_api_key',
   *   'shield_api_secret',
   *   'encryption_share',
   * );
   * ```
   */
  public async createEncryptionSession(
    shieldApiKey: string,
    shieldApiSecret: string,
    encryptionShare: string,
    shieldApiBaseUrl = 'https://shield.openfort.io',
  ): Promise<string> {
    const response = await fetch(
      `${shieldApiBaseUrl}/project/encryption-session`,
      {
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': shieldApiKey,
          'x-api-secret': shieldApiSecret,
        },
        method: 'POST',
        body: JSON.stringify({
          encryption_part: encryptionShare,
        }),
      },
    )

    if (!response.ok) {
      throw new Error('Failed to create encryption session')
    }

    const jsonResponse = await response.json()
    return jsonResponse.session_id
  }
}

// Export both as default and named export for better CommonJS/ESM interop
export { Openfort }
export default Openfort

// Constants
export { IMPORT_ENCRYPTION_PUBLIC_KEY } from './constants'
// Error classes
export {
  AccountNotFoundError,
  DelegationError,
  EncryptionError,
  InvalidAPIKeyFormatError,
  InvalidPublishableKeyFormatError,
  InvalidWalletSecretFormatError,
  MissingAPIKeyError,
  MissingPublishableKeyError,
  MissingWalletSecretError,
  TimeoutError,
  UserInputValidationError,
} from './errors'
// Re-export all types from the generated API
export * from './openapi-client'
// Export the configure function for advanced use cases
export { configure, getConfig } from './openapi-client/openfortApiClient'
// Re-export policy Zod schemas and types
export {
  type CreatePolicyBody,
  CreatePolicyBodySchema,
  // EVM criterion schemas
  EthValueCriterionSchema,
  EvmAddressCriterionSchema,
  EvmDataCriterionSchema,
  EvmMessageCriterionSchema,
  EvmNetworkCriterionSchema,
  EvmTypedDataFieldCriterionSchema,
  EvmTypedDataVerifyingContractCriterionSchema,
  MintAddressCriterionSchema,
  ProgramIdCriterionSchema,
  // Types
  type Rule,
  // Composed schemas
  RuleSchema,
  // EVM rule schemas
  SendEvmTransactionRuleSchema,
  // Solana rule schemas
  SendSolTransactionRuleSchema,
  SignEvmHashRuleSchema,
  SignEvmMessageRuleSchema,
  SignEvmTransactionRuleSchema,
  SignEvmTypedDataRuleSchema,
  SignSolMessageRuleSchema,
  SignSolTransactionRuleSchema,
  // Solana criterion schemas
  SolAddressCriterionSchema,
  SolDataCriterionSchema,
  SolMessageCriterionSchema,
  SolNetworkCriterionSchema,
  SolValueCriterionSchema,
  SplAddressCriterionSchema,
  SplValueCriterionSchema,
  SponsorEvmTransactionRuleSchema,
  SponsorSolTransactionRuleSchema,
  type UpdatePolicyBody,
  UpdatePolicyBodySchema,
} from './policies'
// RSA encryption utilities for key import/export
export {
  decryptExportedPrivateKey,
  encryptForImport,
  generateRSAKeyPair,
  type RSAKeyPair,
} from './utilities/encryption'
// Re-export wallet types
export * from './wallets'
