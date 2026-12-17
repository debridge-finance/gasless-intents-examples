/**
 * On-chain intent submission on EVM: Arbitrum USDC -> Base USDC, 3 USDC.
 *
 *   1. Propose with intentOnChainSubmission: true
 *   2. Broadcast the Transaction [Budget] action (the ERC-20 approval)
 *   3. Submit the bundle with intentOnChainSubmission: true and the matchKey of the proposal
 *   4. Broadcast the Transaction [Intent] action (IntentManager.submitIntent) from the intent owner
 *
 * This script moves funds. The wallet needs USDC and ETH for gas on Arbitrum.
 *
 * npx tsx src/gasless-intents/trades/on-chain-submission/evm.ts
 */
import { randomUUID } from "node:crypto";
import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { arbitrum } from "viem/chains";
import {
  Action,
  ActionType,
  ApprovalMode,
  ApproveAmount,
  BundleProposeBody,
  SignatureTypes,
  TradingAlgorithm,
  Tx,
} from "@gasless-intents/types";
import { executeTransactionActions } from "@utils/bundle/execute-transaction-actions";
import { CHAIN_IDS } from "@utils/chains";
import { USDC } from "@utils/constants";
import { getEvmPrivateKey, getReferralCode } from "@utils/env";
import { createBundle, submitBundle } from "@utils/gasless-api";
import { submitEvmTx } from "@utils/signatures/intent-signatures";
import { toHexPrefixString } from "@utils/string";

const isIntentTransaction = (action: Action) =>
  action.type === SignatureTypes.Transaction && action.actions.includes(ActionType.Intent);

async function main() {
  const account = privateKeyToAccount(toHexPrefixString(getEvmPrivateKey()));
  const rpcUrl = process.env.ARB_RPC_URL?.trim();
  const transport = rpcUrl ? http(rpcUrl) : http();
  const walletClient = createWalletClient({ account, chain: arbitrum, transport });
  const publicClient = createPublicClient({ chain: arbitrum, transport });

  // 1. Propose.
  const requestBody: BundleProposeBody = {
    requestId: randomUUID(),
    referralCode: getReferralCode(),
    expirationTimestamp: Math.floor(Date.now() / 1000) + 3600,
    enableAccountAbstraction: false,
    intentOnChainSubmission: true,
    approvalMode: ApprovalMode.Approve,
    approveAmountFlag: ApproveAmount.ExactApproveAmount,
    isAtomic: true,
    tradingAlgorithm: TradingAlgorithm.MARKET,
    trades: [
      {
        srcChainId: CHAIN_IDS.Arbitrum,
        srcChainTokenIn: USDC.Arbitrum,
        srcChainTokenInAmount: "3000000", // 3 USDC
        dstChainId: CHAIN_IDS.Base,
        dstChainTokenOut: USDC.Base,
        dstChainTokenOutAmount: "auto",
        dstChainTokenOutRecipient: account.address,
        srcChainAuthorityAddress: account.address,
        dstChainAuthorityAddress: account.address,
        prependOperatingExpenses: false,
      },
    ],
    preHooks: [],
    postHooks: [],
  };
  const bundle = await createBundle(requestBody);

  const { requiredActions } = bundle.intents[0];
  const intentAction = requiredActions.find(isIntentTransaction);
  if (!intentAction) throw new Error("The proposal has no Transaction [Intent] action");

  // 2. Broadcast the approval. The intent transaction waits until the bundle is submitted.
  const approvals = await executeTransactionActions(
    requiredActions.filter((action) => !isIntentTransaction(action)),
    walletClient,
    publicClient,
  );
  for (const approval of approvals) {
    console.log(`${approval.actions}: ${approval.hash} (${approval.status})`);
    if (approval.status !== "success") throw new Error(`Transaction reverted: ${approval.hash}`);
  }

  // 3. Submit. The same flag as in the proposal, its matchKey, and no entry for the intent action.
  const { bundleId } = await submitBundle({
    ...bundle,
    requestId: requestBody.requestId,
    enableAccountAbstraction: false,
    isAtomic: true,
    intentOnChainSubmission: true,
    matchKey: bundle.matchKey,
    signedData: approvals.map(({ actionId, hash }) => ({ actionId, signedData: hash })),
  });
  console.log(`Bundle: ${bundleId}`);

  // 4. Broadcast the intent transaction exactly as returned. The bundle waits for it.
  const intentTransactionHash = (await submitEvmTx(intentAction.data as Tx, walletClient)) as Hex;
  const receipt = await publicClient.waitForTransactionReceipt({ hash: intentTransactionHash });
  console.log(`Intent: ${intentTransactionHash} (${receipt.status})`);
}

main().catch((error) => {
  console.error("\n🚨 FATAL ERROR in script execution:", error);
  process.exitCode = 1;
});
