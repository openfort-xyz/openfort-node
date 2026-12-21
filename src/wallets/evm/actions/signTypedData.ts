/**
 * @module Wallets/EVM/Actions/SignTypedData
 * Sign EIP-712 typed data
 */

import { UserInputValidationError } from '../../../errors'
import { type SignTypedDataRequest, sign } from '../../../openapi-client'
import type { Address, Hex, TypedData, TypedDataDefinition } from '../types'
import { normalizeSignature } from './normalizeSignature'

/**
 * Options for signing typed data
 */
export interface SignTypedDataOptions<
  T extends TypedData | Record<string, unknown> = TypedData,
  P extends keyof T | 'EIP712Domain' = keyof T,
> {
  /** Account address */
  address: Address
  /** Account ID for API calls */
  accountId: string
  /** Typed data definition */
  typedData: TypedDataDefinition<T, P>
}

/**
 * Result of sign typed data operation
 */
export interface SignTypedDataResult {
  /** Signature as hex string */
  signature: Hex
}

/**
 * Typed data as the sign endpoint takes it: plain JSON, with bigints as decimal strings.
 * The domain type is spelled out, so a bigint `chainId` stays part of the hash once it is a string.
 */
export async function toTypedDataRequest(
  typedData: TypedDataDefinition,
): Promise<SignTypedDataRequest> {
  let viem: typeof import('viem')
  try {
    viem = await import('viem')
  } catch {
    throw new UserInputValidationError(
      '`viem` is required for signTypedData. Install it and try again.',
    )
  }

  const { domain = {}, primaryType, message } = typedData
  const types = {
    EIP712Domain: viem.getTypesForEIP712Domain({ domain }),
    ...typedData.types,
  }
  return JSON.parse(
    JSON.stringify({ domain, types, primaryType, message }, (_key, value) =>
      typeof value === 'bigint' ? value.toString() : value,
    ),
  )
}

/**
 * Signs EIP-712 typed data via the Openfort API.
 * The API hashes the typed data and evaluates it against `signEvmTypedData` policy rules.
 *
 * @param options - Sign typed data options
 * @returns The signature
 */
export async function signTypedData<
  T extends TypedData | Record<string, unknown> = TypedData,
  P extends keyof T | 'EIP712Domain' = keyof T,
>(options: SignTypedDataOptions<T, P>): Promise<SignTypedDataResult> {
  const { accountId, typedData } = options

  const response = await sign(accountId, {
    typedData: await toTypedDataRequest(typedData as TypedDataDefinition),
  })

  return { signature: normalizeSignature(response.signature) as Hex }
}
