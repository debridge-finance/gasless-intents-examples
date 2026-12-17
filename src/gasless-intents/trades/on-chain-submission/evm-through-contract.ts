/**
 * On-chain intent submission on EVM through a contract: Base USDC -> Arbitrum USDC, 3 USDC, with the
 * deployed IntentSubmitter (solidity/contracts/submitter/) as the intent owner.
 *
 * A contract cannot broadcast the Transaction [Intent] action, so it makes the same call itself: the
 * script takes the intent out of the returned calldata and passes it to IntentSubmitter.submitIntent,
 * which forwards it to the IntentManager.
 *
 *   1. Propose with intentOnChainSubmission: true and srcChainAuthorityAddress = the contract
 *   2. Decode the intent from the Transaction [Intent] action
 *   3. Submit the bundle with intentOnChainSubmission: true and the matchKey of the proposal
 *   4. Call IntentSubmitter.submitIntent(intent) from the contract owner
 *
 * This script moves funds. The contract is charged on fill, so it has to hold the USDC: fund it with
 * utility-scripts/erc20/fund-usdc-base.ts. The wallet must be the contract owner and needs ETH for gas
 * on Base.
 *
 * npx tsx src/gasless-intents/trades/on-chain-submission/evm-through-contract.ts
 */
import { randomUUID } from "node:crypto";
import {
  createPublicClient,
  createWalletClient,
  decodeFunctionData,
  formatUnits,
  http,
  type Hex,
  type PublicClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import {
  ActionType,
  ApprovalMode,
  ApproveAmount,
  BundleProposeBody,
  SignatureTypes,
  TradingAlgorithm,
  Tx,
} from "@gasless-intents/types";
import { CHAIN_IDS } from "@utils/chains";
import { USDC } from "@utils/constants";
import { IntentManagerAbi, IntentSubmitterAbi } from "@utils/contract-calls/abis";
import { erc20Balance } from "@utils/contract-calls/erc20";
import { getEvmPrivateKey, getReferralCode } from "@utils/env";
import { createBundle, submitBundle } from "@utils/gasless-api";
import { toHexPrefixString } from "@utils/string";

const AMOUNT = 3_000_000n; // 3 USDC

// IntentSubmitter on Base, see solidity/build-artefacts/deployed-base.json:
// https://basescan.org/address/0xd90994b6e13095e20c64a35bd22f45c271b784dc#code
const INTENT_SUBMITTER = "0xd90994b6e13095e20c64a35bd22f45c271b784dc" as Hex;

async function main() {
  const account = privateKeyToAccount(toHexPrefixString(getEvmPrivateKey()));
  const rpcUrl = process.env.BASE_RPC_URL?.trim();
  const transport = rpcUrl ? http(rpcUrl) : http();
  const walletClient = createWalletClient({ account, chain: base, transport });
  const publicClient = createPublicClient({ chain: base, transport });

  // The example contract pays out to its RECIPIENT only and wants its owner as the destination-chain
  // authority, so both come from the contract.
  const readSubmitter = (functionName: string) =>
    publicClient.readContract({ address: INTENT_SUBMITTER, abi: IntentSubmitterAbi, functionName } as any) as Promise<Hex>;
  const contractOwner = await readSubmitter("owner");
  const contractRecipient = await readSubmitter("RECIPIENT");

  const contractBalance = await erc20Balance(publicClient as unknown as PublicClient, USDC.Base as Hex, INTENT_SUBMITTER);
  if (contractBalance < AMOUNT) {
    throw new Error(`The contract holds ${formatUnits(contractBalance, 6)} USDC and needs ${formatUnits(AMOUNT, 6)}`);
  }

  // 1. Propose. The contract is the source-chain authority, so it becomes the intent owner.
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
        srcChainId: CHAIN_IDS.Base,
        srcChainTokenIn: USDC.Base,
        srcChainTokenInAmount: AMOUNT.toString(),
        dstChainId: CHAIN_IDS.Arbitrum,
        dstChainTokenOut: USDC.Arbitrum,
        dstChainTokenOutAmount: "auto",
        dstChainTokenOutRecipient: contractRecipient,
        srcChainAuthorityAddress: INTENT_SUBMITTER,
        dstChainAuthorityAddress: contractOwner,
        prependOperatingExpenses: false,
      },
    ],
    preHooks: [],
    postHooks: [],
  };
  const bundle = await createBundle(requestBody);

  // 2. The Transaction [Intent] action is a call to IntentManager.submitIntent(intent). The contract
  //    has to make that call, so take the intent out of the calldata.
  const intentAction = bundle.intents[0].requiredActions.find(
    (action) => action.type === SignatureTypes.Transaction && action.actions.includes(ActionType.Intent),
  );
  if (!intentAction) throw new Error("The proposal has no Transaction [Intent] action");
  const { args } = decodeFunctionData({ abi: IntentManagerAbi, data: (intentAction.data as Tx).data as Hex });
  const intent = (args as unknown[])[0];

  // 3. Submit. The same flag as in the proposal and its matchKey. signedData is empty: the contract
  //    approves the AllowanceHolder inside its own call, so the Transaction [Budget] action is not sent.
  const { bundleId } = await submitBundle({
    ...bundle,
    requestId: requestBody.requestId,
    enableAccountAbstraction: false,
    isAtomic: true,
    intentOnChainSubmission: true,
    matchKey: bundle.matchKey,
    signedData: [],
  });
  console.log(`Bundle: ${bundleId}`);

  // 4. The contract forwards the intent to the IntentManager. The bundle waits for it.
  const intentTransactionHash = await walletClient.writeContract({
    address: INTENT_SUBMITTER,
    abi: IntentSubmitterAbi,
    functionName: "submitIntent",
    args: [intent],
  } as any);
  const receipt = await publicClient.waitForTransactionReceipt({ hash: intentTransactionHash });
  console.log(`Intent: ${intentTransactionHash} (${receipt.status})`);
}

main().catch((error) => {
  console.error("\n🚨 FATAL ERROR in script execution:", error);
  process.exitCode = 1;
});
