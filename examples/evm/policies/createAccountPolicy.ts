// Usage: pnpm tsx evm/policies/createAccountPolicy.ts

import Openfort from "@openfort/openfort-node";
import "dotenv/config";

const openfort = new Openfort(process.env.OPENFORT_SECRET_KEY!, {
  basePath: process.env.OPENFORT_BASE_URL,
});

const policy = await openfort.policies.create({
  scope: "account",
  description: "Account Allowlist Example",
  rules: [
    {
      action: "accept",
      operation: "signEvmTransaction",
      criteria: [
        {
          type: "ethValue",
          ethValue: "1000000000000000000",
          operator: "<=",
        },
        {
          type: "evmAddress",
          addresses: ["0x000000000000000000000000000000000000dEaD"],
          operator: "in",
        },
      ],
    },
    {
      action: "accept",
      operation: "sendEvmTransaction",
      criteria: [
        {
          type: "ethValue",
          ethValue: "1000000000000000000",
          operator: "<=",
        },
        {
          type: "evmAddress",
          addresses: ["0x000000000000000000000000000000000000dEaD"],
          operator: "in",
        },
        {
          type: "evmNetwork",
          chainIds: [8453],
          operator: "in",
        },
      ],
    },
    // Do not accept "signEvmHash" here. That rule signs any hash, including a token permit.
    // Only a wallet's first send on a chain needs it:
    // https://www.openfort.io/docs/configuration/policies#what-a-backend-send-is-evaluated-as
    {
      action: "accept",
      operation: "signEvmMessage",
      criteria: [
        {
          type: "evmMessage",
          operator: "match",
          pattern: ".*",
        },
      ],
    },
  ],
});
console.log("Created account policy: ", policy.id);
