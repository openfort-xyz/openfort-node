---
"@openfort/openfort-node": patch
---

`importAccount` (EVM and Solana) now surfaces errors from the import API call unchanged instead of reporting them as `EncryptionError: Failed to encrypt private key`. `EncryptionError` is now only thrown when local encryption of the key fails.
