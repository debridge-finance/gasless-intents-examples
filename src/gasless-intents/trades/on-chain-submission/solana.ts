/**
 * Wallet-broadcast intent submission on Solana: Solana USDC -> Base USDC, 3 USDC.
 *
 *   1. Propose with walletBroadcast: true
 *   2. Submit the bundle with walletBroadcast: true, the matchKey of the proposal and an empty signedData
 *   3. Sign the Transaction [Budget, Intent] action with the owner's key and broadcast it
 *
 * This script moves funds. The wallet needs USDC and SOL on Solana: the owner pays the transaction fee
 * and the rent.
 *
 * npx tsx src/gasless-intents/trades/on-chain-submission/solana.ts
 */
import { randomUUID } from "node:crypto";
import bs58 from "bs58";
import { Connection, Keypair, VersionedTransaction } from "@solana/web3.js";
import { privateKeyToAccount } from "viem/accounts";
import { BundleProposeBody, SignatureTypes, TradingAlgorithm, Tx } from "@gasless-intents/types";
import { CHAIN_IDS } from "@utils/chains";
import { SOLANA_RPC_URL, USDC } from "@utils/constants";
import { getEvmPrivateKey, getReferralCode, getSolanaPrivateKey } from "@utils/env";
import { createBundle, submitBundle } from "@utils/gasless-api";
import { clipHexPrefix, toHexPrefixString } from "@utils/string";

async function main() {
  const solanaWallet = Keypair.fromSecretKey(bs58.decode(getSolanaPrivateKey()));
  const solanaOwner = solanaWallet.publicKey.toBase58();
  const evmRecipient = privateKeyToAccount(toHexPrefixString(getEvmPrivateKey())).address;
  const connection = new Connection(process.env.SOL_RPC_URL?.trim() || SOLANA_RPC_URL, { commitment: "confirmed" });

  // 1. Propose.
  const requestBody: BundleProposeBody = {
    requestId: randomUUID(),
    referralCode: getReferralCode(),
    expirationTimestamp: Math.floor(Date.now() / 1000) + 3600,
    enableAccountAbstraction: false,
    walletBroadcast: true,
    isAtomic: true,
    tradingAlgorithm: TradingAlgorithm.MARKET,
    trades: [
      {
        srcChainId: CHAIN_IDS.Solana,
        srcChainTokenIn: USDC.Solana,
        srcChainTokenInAmount: "3000000", // 3 USDC
        dstChainId: CHAIN_IDS.Base,
        dstChainTokenOut: USDC.Base,
        dstChainTokenOutAmount: "auto",
        dstChainTokenOutRecipient: evmRecipient,
        srcChainAuthorityAddress: solanaOwner,
        dstChainAuthorityAddress: evmRecipient,
        prependOperatingExpenses: false,
      },
    ],
    preHooks: [],
    postHooks: [],
  };
  const bundle = await createBundle(requestBody);

  // walletBroadcast returns one action: an unsigned transaction that covers both Budget and Intent.
  const [walletAction] = bundle.intents[0].requiredActions;
  if (bundle.intents[0].requiredActions.length !== 1 || walletAction.type !== SignatureTypes.Transaction) {
    throw new Error("Expected a single Transaction action");
  }

  // 2. Submit. Nothing is signed yet, so signedData is empty.
  const { bundleId } = await submitBundle({
    ...bundle,
    requestId: requestBody.requestId,
    enableAccountAbstraction: false,
    isAtomic: true,
    walletBroadcast: true,
    matchKey: bundle.matchKey,
    signedData: [],
  });
  console.log(`Bundle: ${bundleId}`);

  // 3. Sign with the owner's key and broadcast. The owner is the only signer, so the blockhash of the
  //    proposal can be replaced with a fresh one. The bundle waits for this transaction.
  const transaction = VersionedTransaction.deserialize(Buffer.from(clipHexPrefix((walletAction.data as Tx).data), "hex"));
  transaction.message.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  transaction.sign([solanaWallet]);
  const signature = await connection.sendRawTransaction(transaction.serialize());
  console.log(`Intent: ${signature}`);
}

main().catch((error) => {
  console.error("\n🚨 FATAL ERROR in script execution:", error);
  process.exitCode = 1;
});
