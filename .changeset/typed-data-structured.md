---
"@openfort/openfort-node": minor
---

`signTypedData()` on backend wallets now sends the typed data to the API as structure instead of a client-side hash. The API evaluates it as `signEvmTypedData`, so `evmNetwork`, `evmTypedDataVerifyingContract` and `evmTypedDataField` policy criteria apply. A project with signing policies needs an `accept` rule on `signEvmTypedData` for typed-data signing; a rule on `signEvmHash` no longer covers it.
