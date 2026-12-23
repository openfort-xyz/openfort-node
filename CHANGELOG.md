# Changelog

## 0.16.1

### Patch Changes

- [#184](https://github.com/openfort-xyz/openfort-node/pull/184) [`e34e876`](https://github.com/openfort-xyz/openfort-node/commit/e34e876ce18bc7d5df4c1a0e000bb22994aee5f2) Thanks [@jamalavedra](https://github.com/jamalavedra)! - The `createAccountPolicy` example, which ships in the package, no longer accepts `signEvmHash`. That rule signs any hash, including a token permit. No SDK code changed.

## 0.16.0

### Minor Changes

- [#182](https://github.com/openfort-xyz/openfort-node/pull/182) [`1cda7ca`](https://github.com/openfort-xyz/openfort-node/commit/1cda7ca2fd1200c8e95eab1d6bcc5013f1d1799a) Thanks [@jamalavedra](https://github.com/jamalavedra)! - `signTypedData()` on backend wallets now sends the typed data to the API as structure instead of a client-side hash. The API evaluates it as `signEvmTypedData`, so `evmNetwork`, `evmTypedDataVerifyingContract` and `evmTypedDataField` policy criteria apply. A project with signing policies needs an `accept` rule on `signEvmTypedData` for typed-data signing; a rule on `signEvmHash` no longer covers it.

## 0.15.1

### Patch Changes

- [#177](https://github.com/openfort-xyz/openfort-node/pull/177) [`0055e62`](https://github.com/openfort-xyz/openfort-node/commit/0055e627652974c444d63c01963e95289e8bc7ae) Thanks [@condor-agent](https://github.com/condor-agent)! - `importAccount` (EVM and Solana) now surfaces errors from the import API call unchanged instead of reporting them as `EncryptionError: Failed to encrypt private key`. `EncryptionError` is now only thrown when local encryption of the key fails.

## 0.15.0

### Minor Changes

- [#178](https://github.com/openfort-xyz/openfort-node/pull/178) [`075bd8f`](https://github.com/openfort-xyz/openfort-node/commit/075bd8f9dcc8ab054e6b06c2dca08312030981ca) Thanks [@jamalavedra](https://github.com/jamalavedra)! - Add `iam.users.update` to store custom metadata on a user, such as terms acceptance. Top-level keys merge into the stored object and a key set to `null` is removed. Users returned by the API now include `metadata`, `accounts.evm.embedded.pregenerate` and `accounts.solana.embedded.pregenerate` accept `metadata` to set it at creation, and `accounts.embedded.pregenerate` accepts and returns `metadata`.

## 0.14.1

### Patch Changes

- [#174](https://github.com/openfort-xyz/openfort-node/pull/174) [`519daba`](https://github.com/openfort-xyz/openfort-node/commit/519daba34bad5b68cfecbd50b766128f2cc687c7) Thanks [@jamalavedra](https://github.com/jamalavedra)! - Default EIP-7702 delegated transactions on Ethereum Mainnet (chainId 1) to `CaliburV9` now that EntryPoint v0.9, Paymaster v9, and CaliburV9 are live on mainnet.

## 0.14.0

### Minor Changes

- [#167](https://github.com/openfort-xyz/openfort-node/pull/167) [`59ff34a`](https://github.com/openfort-xyz/openfort-node/commit/59ff34a8cd0cd045394386ffa06aa51261692feb) Thanks [@jamalavedra](https://github.com/jamalavedra)! - Upgrade the `zod` dependency from 3.x to 4.6.7 to pick up the zod security fix, along with patched transitive dependencies (axios, follow-redirects, undici, fast-uri, esbuild). The exported policy schemas (`CreatePolicyBodySchema`, `RuleSchema` and the criterion schemas) are now zod 4 schemas. Code that only calls `.parse()`/`.safeParse()` on them needs no change. Code that composes them with its own zod 3 schemas (`.extend()`, `.merge()`, `z.union([...])`) must move to zod 4.

## 0.13.3

### Patch Changes

- [#163](https://github.com/openfort-xyz/openfort-node/pull/163) [`366e802`](https://github.com/openfort-xyz/openfort-node/commit/366e8028c23642bbfc05f96b4fb2babface0fe83) Thanks [@jamalavedra](https://github.com/jamalavedra)! - Fix requests failing on Cloudflare Workers with axios 1.20 ("Unsupported cache mode: default"), and bump @openfort/shield-js to ^0.2.2, which has the same fix.

## 0.13.2

### Patch Changes

- [#161](https://github.com/openfort-xyz/openfort-node/pull/161) [`317e3cc`](https://github.com/openfort-xyz/openfort-node/commit/317e3cc5acbf53e8314ff2f08c7fa8b5a8d6ee9b) Thanks [@jamalavedra](https://github.com/jamalavedra)! - Bump `@openfort/shield-js` to `^0.2.1`, which depends on axios 1.20.0. Earlier `0.1.x` releases pinned axios 1.18.1, so installs of this SDK pulled a vulnerable axios even though the SDK's own axios range already allowed 1.20.0.

## 0.13.1

### Patch Changes

- [#153](https://github.com/openfort-xyz/openfort-node/pull/153) [`1102ec3`](https://github.com/openfort-xyz/openfort-node/commit/1102ec3de67a9bbba3fccddda51931e89d0ef79f) Thanks [@jamalavedra](https://github.com/jamalavedra)! - Align policy Zod schemas with the API: allow up to 50 rules per policy and 20 criteria per rule, accept the `transaction` scope, accept `solNetwork` criteria on `signSolTransaction` rules, and drop `testnet` from the Solana network enum (the API only accepts `mainnet-beta` and `devnet`).

## 0.13.0

### Minor Changes

- [#148](https://github.com/openfort-xyz/openfort-node/pull/148) [`d844382`](https://github.com/openfort-xyz/openfort-node/commit/d844382963ce521ab74564518175f6ee2c195e47) Thanks [@joalavedra](https://github.com/joalavedra)! - Type `iam.getSession` as `Promise<GetGetSession200 | null>`

  `GET /iam/v2/auth/get-session` answers `200` with a `null` body when the access
  token is missing, malformed or expired — it does not return a 4xx. The return
  type said otherwise, so the common way to call it compiled cleanly and then
  threw on every expired session:

  ```ts
  // Used to typecheck, then fail at runtime with
  // "TypeError: Cannot destructure property 'session' of '(intermediate value)' as it is null"
  const { session, user } = await openfort.iam.getSession({ accessToken });
  ```

  Callers now have to check the result first, which is what the endpoint has
  always required:

  ```ts
  const result = await openfort.iam.getSession({ accessToken });
  if (!result) throw new Error("Invalid or expired session");
  const { session, user } = result;
  ```

  This is a type-level change only — no runtime behaviour is different — but it
  will surface as a compile error anywhere the result was used without a check.

- [#151](https://github.com/openfort-xyz/openfort-node/pull/151) [`25ca881`](https://github.com/openfort-xyz/openfort-node/commit/25ca8816ea3c9707eed10e2756d4378cc7dad5f8) Thanks [@jamalavedra](https://github.com/jamalavedra)! - Verify webhooks with the webhook signing secret

  Openfort signs webhooks with the environment's `whsec_...` signing secret.
  `constructWebhookEvent` verified them with a key derived from the secret key,
  so it rejected every genuine webhook. Pass the secret as the `webhookSecret`
  option or set `OPENFORT_WEBHOOK_SECRET`; the method throws if it is missing.
  The signature must now be exactly 64 hex characters.

### Patch Changes

- [#127](https://github.com/openfort-xyz/openfort-node/pull/127) [`9dc64c4`](https://github.com/openfort-xyz/openfort-node/commit/9dc64c49e9b321764723748009f112a26b972721) Thanks [@samsamtrum](https://github.com/samsamtrum)! - `normalizeSignature` throws when the last byte of a signature is not two hex characters

  It parsed the recovery byte with `parseInt`, which accepts partial input, so a
  trailing `1z` became `1c` and `zz` passed through unchanged. Recovery ids 0 and
  1 still become 27 and 28.

- [#111](https://github.com/openfort-xyz/openfort-node/pull/111) [`d1a7c9a`](https://github.com/openfort-xyz/openfort-node/commit/d1a7c9a8aa7876121b77dc59b5ac5ea3df8a52ae) Thanks [@samsamtrum](https://github.com/samsamtrum)! - Reject odd-length hex private keys in Solana `importAccount`

  Node's hex decoder drops a trailing half byte, so a key with one extra
  character decoded to 32 bytes, passed the length check and imported a
  different key than the one supplied. Odd-length hex is now rejected before
  decoding, with or without the `0x` prefix.

- [#150](https://github.com/openfort-xyz/openfort-node/pull/150) [`b652f54`](https://github.com/openfort-xyz/openfort-node/commit/b652f541f47945fb8e8531904db5d205d33e8bbf) Thanks [@jamalavedra](https://github.com/jamalavedra)! - Document that Solana `signTransaction` returns a signature, not a signed transaction

  The API signs the compiled transaction message and returns the account's ed25519
  signature. The docstring and example now say so, and the example uses `@solana/kit`.

## 0.12.2

### Patch Changes

- [#146](https://github.com/openfort-xyz/openfort-node/pull/146) [`24947b0`](https://github.com/openfort-xyz/openfort-node/commit/24947b07191224a308cc8b425d040533df8a38ba) Thanks [@n00m4d](https://github.com/n00m4d)! - Update values naming in response

## 0.12.1

### Patch Changes

- [#144](https://github.com/openfort-xyz/openfort-node/pull/144) [`bc69422`](https://github.com/openfort-xyz/openfort-node/commit/bc69422bd267f6745afe38a61a3ea3e0d0905c17) Thanks [@n00m4d](https://github.com/n00m4d)! - Arguments naming change

## 0.12.0

### Minor Changes

- [#142](https://github.com/openfort-xyz/openfort-node/pull/142) [`7825ea5`](https://github.com/openfort-xyz/openfort-node/commit/7825ea55ab92f460031145fd651e9d8d467a4e5f) Thanks [@n00m4d](https://github.com/n00m4d)! - Transactions V2

## 0.11.0

### Minor Changes

- [#138](https://github.com/openfort-xyz/openfort-node/pull/138) [`8c6c730`](https://github.com/openfort-xyz/openfort-node/commit/8c6c730d028d8a74a879f4ef7e901ad53af69476) Thanks [@n00m4d](https://github.com/n00m4d)! - Generate request ID

## 0.10.8

### Patch Changes

- [#135](https://github.com/openfort-xyz/openfort-node/pull/135) [`bbc2446`](https://github.com/openfort-xyz/openfort-node/commit/bbc244693aa1483eb34da797990fe045615b04b6) Thanks [@jamalavedra](https://github.com/jamalavedra)! - improve sendTransaction

## 0.10.7

### Patch Changes

- [#133](https://github.com/openfort-xyz/openfort-node/pull/133) [`915b7c5`](https://github.com/openfort-xyz/openfort-node/commit/915b7c5a1881129522e4bd6e6c75fd49ccb3e9b7) Thanks [@jamalavedra](https://github.com/jamalavedra)! - Fix EVM backend `sendTransaction` EIP-7702 delegation on chains where the `Calibur` implementation type is not available (e.g. Polygon Amoy / 80002).

  The register-on-first-send path previously hardcoded `implementationType: "Calibur"`, which is rejected on Amoy with `not available in chainId '80002'`. It now uses a chain-aware default (`CaliburV9`, available on Amoy) and falls back to `Calibur` only on chains where `CaliburV9` is not available (Ethereum Mainnet / 1). Callers can override per call via the new `SendTransactionOptions.implementationType`.

## 0.10.6

### Patch Changes

- [#129](https://github.com/openfort-xyz/openfort-node/pull/129) [`98e13ba`](https://github.com/openfort-xyz/openfort-node/commit/98e13ba73670f51b2a9b0b046d1c299d03cffabc) Thanks [@jamalavedra](https://github.com/jamalavedra)! - Update dependencies and resolve `pnpm audit` advisories. Bumps runtime deps (`axios` to ^1.18.1, `jose`, `@openfort/shield-js`) and dev tooling, and adds `pnpm.overrides` for transitive `axios`, `ws`, and `esbuild` so `pnpm audit` reports no known vulnerabilities.

## 0.10.5

### Patch Changes

- [#115](https://github.com/openfort-xyz/openfort-node/pull/115) [`38abe62`](https://github.com/openfort-xyz/openfort-node/commit/38abe62304970e1f07f22d16b5aa462f5084ce81) Thanks [@isardmart](https://github.com/isardmart)! - gate EIP-7702 authorization when EOA not delegated on-chain

## 0.10.4

### Patch Changes

- [#112](https://github.com/openfort-xyz/openfort-node/pull/112) [`7826e12`](https://github.com/openfort-xyz/openfort-node/commit/7826e1228d265155f2b744527cf2adb605da8ff9) Thanks [@n00m4d](https://github.com/n00m4d)! - Update generated client

## 0.10.3

### Patch Changes

- [#93](https://github.com/openfort-xyz/openfort-node/pull/93) [`7c273b8`](https://github.com/openfort-xyz/openfort-node/commit/7c273b8bcd5bfb61072e4dfb9bea077af5b783e5) Thanks [@jamalavedra](https://github.com/jamalavedra)! - update deps

## 0.10.2

### Patch Changes

- [#86](https://github.com/openfort-xyz/openfort-node/pull/86) [`18c8a8e`](https://github.com/openfort-xyz/openfort-node/commit/18c8a8e2cde38ae59ef335f4a974b08a07cbdf0d) Thanks [@jamalavedra](https://github.com/jamalavedra)! - update deps

## 0.10.1

### Patch Changes

- [#84](https://github.com/openfort-xyz/openfort-node/pull/84) [`481d81b`](https://github.com/openfort-xyz/openfort-node/commit/481d81b9691bc2be2cfab0ceda7af7a6a4713077) Thanks [@jamalavedra](https://github.com/jamalavedra)! - fix import solana

## 0.10.0

### Minor Changes

- [#82](https://github.com/openfort-xyz/openfort-node/pull/82) [`9405310`](https://github.com/openfort-xyz/openfort-node/commit/94053105e6bd26505da3545f79d5280c2a1095c0) Thanks [@0xbri3t](https://github.com/0xbri3t)! - improve bundle size and introduce send tx with solana gasless

## 0.9.3

### Patch Changes

- [#80](https://github.com/openfort-xyz/openfort-node/pull/80) [`12bfbf7`](https://github.com/openfort-xyz/openfort-node/commit/12bfbf70fcd9cab38d25a23de22672e2adcb15a5) Thanks [@0xbri3t](https://github.com/0xbri3t)! - sendTransaction abstraction

## 0.9.2

### Patch Changes

- [#78](https://github.com/openfort-xyz/openfort-node/pull/78) [`38e97e4`](https://github.com/openfort-xyz/openfort-node/commit/38e97e465915390186a87bda7cf71b322b8b3a16) Thanks [@jamalavedra](https://github.com/jamalavedra)! - updat deps

- [#78](https://github.com/openfort-xyz/openfort-node/pull/78) [`38e97e4`](https://github.com/openfort-xyz/openfort-node/commit/38e97e465915390186a87bda7cf71b322b8b3a16) Thanks [@jamalavedra](https://github.com/jamalavedra)! - update deps

## 0.9.1

### Patch Changes

- [#76](https://github.com/openfort-xyz/openfort-node/pull/76) [`d120fdaaf2d15b34ece961aee29c606babc139c5`](https://github.com/openfort-xyz/openfort-node/commit/d120fdaaf2d15b34ece961aee29c606babc139c5) Thanks [@n00m4d](https://github.com/n00m4d)! - Add new update method for embedded wallet

## 0.9.0

### Minor Changes

- [#74](https://github.com/openfort-xyz/openfort-node/pull/74) [`abcacadd74444ba58efc5f8b1436a45baad83f4b`](https://github.com/openfort-xyz/openfort-node/commit/abcacadd74444ba58efc5f8b1436a45baad83f4b) Thanks [@jamalavedra](https://github.com/jamalavedra)! - update fee sponsorship

## 0.8.4

### Patch Changes

- [#72](https://github.com/openfort-xyz/openfort-node/pull/72) [`f6e6bbd249644bdb9fe287d3b363c06dabb2d77b`](https://github.com/openfort-xyz/openfort-node/commit/f6e6bbd249644bdb9fe287d3b363c06dabb2d77b) Thanks [@jamalavedra](https://github.com/jamalavedra)! - update backend wallet interactions

## 0.8.3

### Patch Changes

- [#70](https://github.com/openfort-xyz/openfort-node/pull/70) [`2d6969484811e40f39f98a7e5883b7ea21a8a681`](https://github.com/openfort-xyz/openfort-node/commit/2d6969484811e40f39f98a7e5883b7ea21a8a681) Thanks [@jamalavedra](https://github.com/jamalavedra)! - update deps

## 0.8.2

### Patch Changes

- [#63](https://github.com/openfort-xyz/openfort-node/pull/63) [`6df1ada49c8131afbb303b805516c3f9ddba62f0`](https://github.com/openfort-xyz/openfort-node/commit/6df1ada49c8131afbb303b805516c3f9ddba62f0) Thanks [@jamalavedra](https://github.com/jamalavedra)! - name account

## 0.8.1

### Patch Changes

- [#61](https://github.com/openfort-xyz/openfort-node/pull/61) [`8618e2248ef6f0cd92c0cb469c20562c27d2761c`](https://github.com/openfort-xyz/openfort-node/commit/8618e2248ef6f0cd92c0cb469c20562c27d2761c) Thanks [@jamalavedra](https://github.com/jamalavedra)! - fix signing

## 0.8.0

### Minor Changes

- [#59](https://github.com/openfort-xyz/openfort-node/pull/59) [`603654426522adbc3fbbc5bcaea2888eca6f1c14`](https://github.com/openfort-xyz/openfort-node/commit/603654426522adbc3fbbc5bcaea2888eca6f1c14) Thanks [@jamalavedra](https://github.com/jamalavedra)! - policies

## 0.7.7

### Patch Changes

- [#57](https://github.com/openfort-xyz/openfort-node/pull/57) [`a0024ae8e9ef5bdf557077c211cc097ce00f115e`](https://github.com/openfort-xyz/openfort-node/commit/a0024ae8e9ef5bdf557077c211cc097ce00f115e) Thanks [@jamalavedra](https://github.com/jamalavedra)! - fix toEvmAccount

## 0.7.6

### Patch Changes

- [#55](https://github.com/openfort-xyz/openfort-node/pull/55) [`df2ae4748bafafe5ae09e213b759033f505de061`](https://github.com/openfort-xyz/openfort-node/commit/df2ae4748bafafe5ae09e213b759033f505de061) Thanks [@jamalavedra](https://github.com/jamalavedra)! - update schema

## 0.7.5

### Patch Changes

- [#53](https://github.com/openfort-xyz/openfort-node/pull/53) [`e84f220dade4aad7c113234a249d73c2021bcabb`](https://github.com/openfort-xyz/openfort-node/commit/e84f220dade4aad7c113234a249d73c2021bcabb) Thanks [@n00m4d](https://github.com/n00m4d)! - Update API client

## 0.7.4

### Patch Changes

- [#51](https://github.com/openfort-xyz/openfort-node/pull/51) [`67c46d076e3c541d3893eee73bc8074ff1a6cd10`](https://github.com/openfort-xyz/openfort-node/commit/67c46d076e3c541d3893eee73bc8074ff1a6cd10) Thanks [@jamalavedra](https://github.com/jamalavedra)! - update pub key

## 0.7.3

### Patch Changes

- [#47](https://github.com/openfort-xyz/openfort-node/pull/47) [`ec21a8aa8f2d801a4ee705104d74868b16de521d`](https://github.com/openfort-xyz/openfort-node/commit/ec21a8aa8f2d801a4ee705104d74868b16de521d) Thanks [@n00m4d](https://github.com/n00m4d)! - Fix user and auth clients

## 0.7.2

### Patch Changes

- [#40](https://github.com/openfort-xyz/openfort-node/pull/40) [`276202166cbae72d799e114d58c1f1d9413f223e`](https://github.com/openfort-xyz/openfort-node/commit/276202166cbae72d799e114d58c1f1d9413f223e) Thanks [@n00m4d](https://github.com/n00m4d)! - Update API client structure

## 0.7.1

### Patch Changes

- [#44](https://github.com/openfort-xyz/openfort-node/pull/44) [`c59124b217a20296358e181425be37e80b9e176d`](https://github.com/openfort-xyz/openfort-node/commit/c59124b217a20296358e181425be37e80b9e176d) Thanks [@jamalavedra](https://github.com/jamalavedra)! - pregenerate only through account endpoints

## 0.7.0

### Minor Changes

- [#32](https://github.com/openfort-xyz/openfort-node/pull/32) [`105c4668d86686698d260822347dd873925b446f`](https://github.com/openfort-xyz/openfort-node/commit/105c4668d86686698d260822347dd873925b446f) Thanks [@jamalavedra](https://github.com/jamalavedra)! - include backend wallets and update account namespace interactions'

## 0.6.78

### Patch Changes

- [#35](https://github.com/openfort-xyz/openfort-node/pull/35) [`3573158f25ae6f8efa8c9a1c60857d4b1a94604f`](https://github.com/openfort-xyz/openfort-node/commit/3573158f25ae6f8efa8c9a1c60857d4b1a94604f) Thanks [@jamalavedra](https://github.com/jamalavedra)! - fix verify

## 0.6.77

### Patch Changes

- [#33](https://github.com/openfort-xyz/openfort-node/pull/33) [`a2c4f1a991273fc3bda444c3237246513c0eb0e8`](https://github.com/openfort-xyz/openfort-node/commit/a2c4f1a991273fc3bda444c3237246513c0eb0e8) Thanks [@jamalavedra](https://github.com/jamalavedra)! - update basepath

## 0.6.76

### Patch Changes

- [#30](https://github.com/openfort-xyz/openfort-node/pull/30) [`2514c7a8a30d23bdef6643bf5697da8a1825b98f`](https://github.com/openfort-xyz/openfort-node/commit/2514c7a8a30d23bdef6643bf5697da8a1825b98f) Thanks [@andrii-kravets-x](https://github.com/andrii-kravets-x)! - refactor actions, bump nodejs, bump glob, js-yaml, tsup, configure Trusted Publishing

## 0.6.75

### Patch Changes

- Add dual package support for CommonJS and ESM

## 0.6.74

### Patch Changes

- [#24](https://github.com/openfort-xyz/openfort-node/pull/24) [`29725e3b35ff3e503fcae7d58da2ccc4a693171d`](https://github.com/openfort-xyz/openfort-node/commit/29725e3b35ff3e503fcae7d58da2ccc4a693171d) Thanks [@jamalavedra](https://github.com/jamalavedra)! - switch chain account v2

## 0.6.74

### Patch Changes

- [#22](https://github.com/openfort-xyz/openfort-node/pull/22) [`e93f739bedf661232e5bc8e78cc362fef4a5567d`](https://github.com/openfort-xyz/openfort-node/commit/e93f739bedf661232e5bc8e78cc362fef4a5567d) Thanks [@jamalavedra](https://github.com/jamalavedra)! - update reference and include account v2'

## 0.6.73

### Patch Changes

- [#19](https://github.com/openfort-xyz/openfort-node/pull/19) [`e95757985307780e12329518e35646d054e57f57`](https://github.com/openfort-xyz/openfort-node/commit/e95757985307780e12329518e35646d054e57f57) Thanks [@jamalavedra](https://github.com/jamalavedra)! - improve workflow for deployment

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.6.72] - 2025-09-08

### Feat

- Update spec

## [0.6.71] - 2025-04-03

### Fix

- Expand account

## [0.6.70] - 2025-04-01

### Feat

- Update SDK reference

## [0.6.69] - 2024-11-05

### Fix

- Paymaster typo and expose

## [0.6.68] - 2024-10-29

### Added

- Telegram auth methods

## [0.6.67] - 2024-10-24

### Updated

- Updated dependencies

## [0.6.60] - 2024-06-10

### Added

- Nonce signature using secret key
