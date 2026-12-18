import { defineChain } from "viem";

import { HYPEREVM } from "./constants";

/**
 * Use deBridge's internal chain ID (`chainId`) in API requests. It can differ
 * from the network's native chain ID (`originalChainId`).
 *
 * @see https://api-gaslessb2b.debridge.finance/v1.1/gasless/bundles/supported-chains-info
 */
export const CHAIN_IDS = {
  Ethereum: 1,
  Optimism: 10,
  BNB: 56, // BNB Chain
  Polygon: 137,
  Tempo: 4217,
  Robinhood: 4663,
  Arc: 5042,
  Base: 8453,
  Arbitrum: 42161,
  Avalanche: 43114,
  Linea: 59144,
  Solana: 7565164,
  Cronos: 100000019,
  HyperEVM: 100000022,
  TRON: 100000026,
  Injective: 100000029,
  Monad: 100000030,
  MegaETH: 100000031,

  // HyperCore is a separate ledger used by the Hyperliquid examples.
  HyperCore: 200000001,
};

export const hyperEvm = defineChain({
  id: HYPEREVM.chainId,
  name: "HyperEVM",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: [HYPEREVM.rpcUrl] } },
});
