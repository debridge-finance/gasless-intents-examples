import { Keypair } from "@solana/web3.js";
import { WalletClient } from "viem";

export type GetBundlesFilterParams = {
  intentOwner?: string;
  intentAuthority?: string;
  userId?: string;
  referralCode?: string;
  orderIds?: Array<string>;
  createdFrom?: string;
  createdTo?: string;
  updatedFrom?: string;
  updatedTo?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}

export type GetBundleListResponse = PaginatedResponseMetadata & {
  bundles: Array<Bundle>
}

export enum CancelBundleReasonCodes {
  USER_REQUEST = "USER_REQUEST",
  RISK_LIMIT = "RISK_LIMIT",
  SYSTEM_ABORT = "SYSTEM_ABORT"
}

/**
 * `creationTimestamp` and `expirationTimestamp` parameters are used for idempotency purposes - not as time-window filters. 
 */
export type BundleCancelRequest = {
  bundleId?: string,
  userId?: string,
  intentOwners?: string[],
  cancelAuthority: {
    partnerCancelAuthority?: string,
    intentOwner?: string,
    intentAuthority?: string
  },
  creationTimestamp?: string,
  expirationTimestamp?: string,
  signature?: string,
  reasonCode?: CancelBundleReasonCodes,
}

export type BundleCancelResponse = {
  cancelledBundles: string[];
  idempotencyKey: string;
}

export enum TradingAlgorithm {
  MARKET = "market"
}

export enum TokenAmount {
  AUTO = "auto",
  MAX = "max",
}

export type Interaction = {
  hookTarget: string;
  hookPayload: string;
}

// `dlnHook` carries destination-chain external-call instructions attached to the
// trade's DLN order. They execute during destination fulfillment, after the fill
// routes funds to the external-call flow. Cross-chain trades only; the hook type must match the destination execution engine.
export enum DlnHookType {
  SolanaSerializedInstructions = "solana_serialized_instructions",
  EvmTransactionCall = "evm_transaction_call",
  EvmHookDataV1 = "evm_hook_data_v1",
}

// Converted by the API into a Universal Hook: atomic, success-required,
// fallbackAddress = the trade's dstChainAuthorityAddress.
export type EvmTransactionCallData = {
  to: string;
  calldata: string;
  gas?: number; // set explicitly only for calls whose gas cannot be estimated at proposal time
}

// Mirrors the on-chain HookDataV1 struct one-to-one.
export type EvmHookDataV1Data = {
  fallbackAddress: string; // receives the order outcome if the call fails (optional-success) or is cancelled
  target: string;          // contract implementing IExternalCallExecutor; 0x0 = Universal Hook
  reward: string;          // uint160, cut from the order outcome to incentivize non-atomic execution
  isNonAtomic: boolean;
  isSuccessRequired: boolean;
  targetPayload: string;
}

export type DlnHook =
  // For Solana external calls, `data` is a 0x-prefixed plain hex string
  // containing concatenated serialized external instructions. Max payload is
  // 10 KiB (20,480 hex chars excluding `0x`). The trade recipient must be the
  // Solana external-call executor program so the fill is routed into the
  // external-call flow.
  | { type: DlnHookType.SolanaSerializedInstructions; data: string }
  | { type: DlnHookType.EvmTransactionCall; data: EvmTransactionCallData }
  | { type: DlnHookType.EvmHookDataV1; data: EvmHookDataV1Data };

export type Trade = {
  // Source chain params
  srcChainId: number;
  srcChainTokenIn: string;
  srcChainTokenInAmount: string | TokenAmount;
  srcChainTokenInMinAmount?: string;
  srcChainTokenInMaxAmount?: string;

  // Destination chain params
  dstChainId: number;
  dstChainTokenOut: string;
  dstChainTokenOutAmount: string | TokenAmount;
  dstChainTokenOutRecipient: string;

  // Authorities - can patch trades
  srcChainAuthorityAddress: string;
  dstChainAuthorityAddress: string;
  srcAllowedCancelBeneficiary?: string;

  // Optional affiliate fee params
  affiliateFeePercent?: number;
  affiliateFeeRecipient?: string;

  // Flags
  prependOperatingExpenses: boolean;
  ptp?: boolean;

  // JSON-stringified DlnHook: an external call executed on the destination chain
  // during the fill. Cross-chain trades only.
  dlnHook?: string;

  // TODO: Define the fields
  allowedTaker?: null;
  metadata?: null;

  preInteractions?: Array<Interaction>;
  postInteractions?: Array<Interaction>;
}

export enum ApprovalMode {
  Approve = "approve",
  Permit = "permit",
  StrictPermit2 = "strictPermit2",
}

export enum ApproveAmount {
  Unlimited = "unlimited",
  ExactApproveAmount = "exactApproveAmount",
}

export type BundleBase = {
  // Client-side UUIDs
  requestId?: string; // Client-side UUID for idempotency, enforced on /submit endpoint
  userId?: string; // Client side user ID, enforced on /submit endpoint

  // Primitives
  trades: Array<Trade>;
  preHooks?: Array<ExtendedHook>;
  postHooks?: Array<ExtendedHook>;

  // Referral code for partner attribution
  referralCode?: number;

  // Bundle execution params
  enableAccountAbstraction: boolean;
  isAtomic: boolean;
  tradingAlgorithm: TradingAlgorithm;
  totalDstAmount?: string;
  useRefill?: boolean;
  intentOnChainSubmission?: boolean;
  walletBroadcast?: boolean;

  approvalMode?: ApprovalMode; // Defaults to "approve" if not provided
  approveAmountFlag?: ApproveAmount; // Defaults to "none" if not provided
}

export type BundleProposeBody = BundleBase & {
  forceEip7702Authorization?: boolean; // Request EVM authorization even when delegation already exists.
  costToken?: {
    chainId: number;
    tokenAddress: string;
  };
  expirationTimestamp: number; // Unix timestamp in seconds
  tradingAlgorithm: TradingAlgorithm;
}

// Before wallet connection, omit all authority/recipient fields rather than inventing addresses.
// Keep Trade strict for executable proposals: re-propose with real addresses before signing.
export type QuoteTrade = Omit<Trade,
  "srcChainAuthorityAddress" | "dstChainAuthorityAddress" | "dstChainTokenOutRecipient"
>;

export type BundleQuoteBody = Omit<BundleProposeBody, "trades"> & { trades: QuoteTrade[] };

// The raw propose response retains intents with intentId "0x" and preliminary requiredActions.
export type BundleQuoteResponse = Omit<Bundle,
  "trades" | "accumulativeTokenInput" | "accumulativeTokenOutput" | "preHooks" | "postHooks"
> & {
  trades: Array<Omit<TradeResult,
    "srcChainAuthorityAddress" | "dstChainAuthorityAddress" | "dstChainTokenOutRecipient" | "relatedIntentId"
  >>;
  preHooks: Array<Omit<HookPayload, "requiredActions">>;
  postHooks: Array<Omit<HookPayload, "requiredActions">>;
  accumulativeTokenInput: Array<Omit<TokenInput, "spenderAddress">>;
  accumulativeTokenOutput: Array<Omit<TokenResult, "recipientAddress">>;
};

export type SubmitBundleResponse = {
  bundleId: string; 
  message?: string; // Optional message field for additional info (e.g. if a duplicate bundle is detected based on requestId)
}

export enum SignatureTypes {
  Sign712 = "Sign712",
  Sign712MetaMask = "Sign712MetaMask",
  Sign712MetaMaskWithPlaceholders = "Sign712MetaMaskWithPlaceholders", // Delegated hook with deferred placeholders
  ProvidePlaceholders = "ProvidePlaceholders",                         // Direct hook with deferred placeholders
  Sign7702Authorization = "Sign7702Authorization",
  PreSignedMessage = "PreSignedMessage",
  Sign = "Sign", // Solana Hex Sign - Authorization
  SignTransaction = "SignTransaction", // Solana Versioned Transaction signing
  Transaction = "Transaction", // Could be EVM or Solana - Solana doesn't have `value` and `to` fields.
  Permit = "Permit",
  Permit2 = "Permit2"
}

// Type for EIP-712 data
export type EIP712Data = {
  domain: {
    name: string;
    version: string;
    chainId: number;
    verifyingContract: string;
  };
  types: {
    EIP712Domain?: Array<{ name: string; type: string }>;
    [key: string]: Array<{ name: string; type: string }> | undefined;
  };
  primaryType: string;
  message: any;
}

// Type for Sign7702Authorization specific data
export type Sign7702AuthorizationData = {
  contractAddress: `0x${string}`;
  nonce: number;
  chainId?: number;
}

export type PreSignedMessageData = {
  message: string;
  signature: string;
}

// Placeholder entry returned in solver-hook actions (ProvidePlaceholders, Sign712MetaMaskWithPlaceholders).
export type PlaceholderItem = {
  nameVariable: string;
};

// data shape for ProvidePlaceholders actions (direct hooks with deferred placeholders).
export type ProvidePlaceholdersData = {
  transaction: {
    to: string;
    data: string;
    value: string;
    chainId: number;
  };
  placeholders: PlaceholderItem[];
};

// data shape for Sign712MetaMaskWithPlaceholders actions (delegated hooks with deferred placeholders).
export type Sign712MetaMaskWithPlaceholdersData = EIP712Data & {
  placeholders: PlaceholderItem[];
};

// Combined action data type using discriminated union
export type ActionData =
  | (EIP712Data & { toSign?: never; calls?: never; contractAddress?: never; nonce?: never; transaction?: never; placeholders?: never })
  | (Sign7702AuthorizationData & { domain?: never; types?: never; message?: never; toSign?: never; transaction?: never; placeholders?: never })
  | (PreSignedMessageData & { domain?: never; types?: never; toSign?: never; calls?: never; contractAddress?: never; nonce?: never; transaction?: never; placeholders?: never })
  | (Tx & { domain?: never; contractAddress?: never; transaction?: never; placeholders?: never })
  | (SolanaSign & { domain?: never; contractAddress?: never; to?: never; value?: never; transaction?: never; placeholders?: never })
  | (ProvidePlaceholdersData & { domain?: never; types?: never; message?: never; contractAddress?: never; to?: never; value?: never })
  | (Sign712MetaMaskWithPlaceholdersData & { toSign?: never; calls?: never; contractAddress?: never; nonce?: never; transaction?: never });

export type Action = {
  type: SignatureTypes;
  actionId: string;
  actions: Array<ActionType>;
  data: ActionData;
  description: string;
  actionCosts: Array<ActionCostItem>;
  details?: ActionDetails;
}

export enum ActionType {
  // Shared
  Budget = "Budget",
  Intent = "Intent",
  Wrap = "Wrap",

  // EVM only
  Delegate = "Delegate",
  Hook = "Hook",
  SignRefill = "SignRefill",

  // Solana Only
  Compensation = "Compensation",
  GasCompensation = "GasCompensation",
  Operation = "Operation",
}

export type ActionCostItem = {
  costChainId: number;
  costTokenAddress: string;
  amount: string;
  approximateUsdValue: number;
  type: ActionCostItemType;
  networkDetails?: NetworkDetails; // EVM-chains only
  details?: {
    originalChainId: number;
  };
}

export enum ActionCostItemType {
  PROTOCOL_COST = "PROTOCOL_COST",
  SOLVER_COST = "SOLVER_COST",
  PARTNER_COST = "PARTNER_COST",
  SOLVER_EXECUTION_COST = "SOLVER_EXECUTION_COST",
  NETWORK_COST = "NETWORK_COST",
}

export type NetworkDetails = {
  gasLimit: string;
  gasPrice?: string;
  baseFee: string;
  maxFeePerGas: string;
  maxPriorityFeePerGas: string;
}

export type ActionDetails = {
  transactionCalls: Array<Tx>;
  allowanceHolder?: string;
  tokenAddress?: string;
}

export type Receiver = {
  address: string;
  destinationChainIds: number[];
}

export type InputToken = {
  address: string;
  minPartialAmount: string;
  maxPartialAmount: string;
  constraintBudget: string;
}

export type TakeToken = {
  fromTokenAddress: string;
  takeTokenAddress: string;
  takeTokenChainId: number;
  numerator: string;
  denominator: string;
}

export type GiveToken = {
  inputTokenAddress: string;
  giveTokenAddress: string;
  numerator: string;
  denominator: string;
}

export type Intent = {
  intentId: string;
  intentChainId: number;
  intentAuthority: string;
  intentOwner: string;
  expirationTimestamp: number;
  intentTimestamp: number;
  srcAllowedSender: string[];
  executionMetadata?: string; // Hex; carries the bundle's matchKey
  allowedCancelBeneficiary: string;
  inputToken: InputToken[];
  giveToken?: GiveToken[];
  takeToken: TakeToken[];
  receiverDetails: Receiver[];
  dstAuthorityAddress: Receiver[];
  // keccak256 of the trade's serialized external call; set when the trade carries
  // dlnHook. Part of the signed constraints and of the deterministic DLN orderId.
  externalCallHash?: string;
  preInteractions?: Array<Interaction>;
  postInteractions?: Array<Interaction>;
}

export type IntentPayload = {
  intent: Intent;
  requiredActions: Array<Action>;
}

export type TokenResult = {
  amount: string, // The output token amount
  approximateUsdValue: number, // The approximate USD value of the output token
  chainId: number, // The chain ID of the output token
  recipientAddress: string, // The recipient address for the output token
  tokenAddress: string // The token address for the output token
}

export type HookPayload = {
  requiredActions: Array<Action>;
  hook: ExtendedHook & { version: string };
}

export enum TradeStatus {
  processing = "processing",
  failed = "failed",
  cancelled = "cancelled",
  fulfilled = "fulfilled",
  sent = "sent",
}

export enum BundleStatus {
  processing = "processing",
  expired = "expired",
  cancelled = "cancelled",
  created = "created",
}

// --- Response types (returned by /propose, /submit, /bundles endpoints) ---

export type TradeTokenIn = {
  chainId: number;
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  amount: string;
  approximateOperatingExpense: string;
  mutatedWithOperatingExpense: boolean;
  approximateUsdValue: number;
  originApproximateUsdValue: number;
}

export type TradeTokenOut = {
  chainId: number;
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  amount: string;
  maxTheoreticalAmount: string;
  recommendedAmount: string;
  withoutPartnerFeeBpsAmount: string;
  withoutAdditionalTakerRewardsAmount: string;
  approximateUsdValue: number;
  recommendedApproximateUsdValue: number;
  withoutPartnerFeeBpsApproximateUsdValue: number;
  withoutAdditionalTakerRewardsApproximateUsdValue: number;
  maxTheoreticalApproximateUsdValue: number;
}

export type CostDetail = {
  chain: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  amountOut: string;
  type: string;
  payload: Record<string, string | number>;
}

export type ComparedAggregator = {
  name: string;
  amount: string;
  priceDrop: number;
  approximateUsdValue: number;
  imageUrl: string;
}

export type TradeResult = {
  srcChainTokenIn: TradeTokenIn;
  dstChainTokenOut: TradeTokenOut;
  costsDetails: Array<CostDetail>;
  prependedOperatingExpenseCost?: string;
  srcChainAuthorityAddress: string;
  dstChainTokenOutRecipient: string;
  dstChainAuthorityAddress: string;
  userPoints: number;
  integratorPoints: number;
  actualUserPoints: number;
  usdPriceImpact: number;
  relatedIntentId: string;
  comparedAggregators?: Array<ComparedAggregator>;
}

export type BundleCost = {
  costChainId: number;
  costTokenAddress: string;
  amount: string;
  approximateUsdValue: number;
  type: ActionCostItemType;
  feeBps?: number;
  details?: {
    originalChainId: number;
  };
}

export type TokenInput = {
  amount: string;
  chainId: number;
  tokenAddress: string;
  spenderAddress: string;
  approximateUsdValue: number;
}

export type Bundle = {
  requestId?: string;
  referralCode?: number;
  preHooks: Array<HookPayload>;
  postHooks: Array<HookPayload>;
  trades: Array<TradeResult>;
  intents: Array<IntentPayload>;
  bundleCosts: Array<BundleCost>;
  accumulativeTokenOutput: Array<TokenResult>;
  accumulativeTokenInput: Array<TokenInput>;
  status?: BundleStatus;
  partnerCancelAuthority?: Array<string>;
  useRefill?: boolean;
  intentOnChainSubmission?: boolean;
  walletBroadcast?: boolean;
  matchKey?: string;

  // Included when submitting via /submit endpoint
  enableAccountAbstraction?: boolean;
  isAtomic?: boolean;

  // Signatures
  signedData?: Array<{ actionId: string; signedData: string; providedData?: Record<string, string> }>;

  // Only when cancelled
  cancel?: CancelBundleData;
}

export type BundleProposeResponse = Bundle;

export type CancelBundleData = {
  preImage: string;
  signature: string;
  authority: string;
  createdAt: string;
  reason?: string;
}

export type PaginatedResponseMetadata = {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// Resolution type for placeholders.
// "eager" (default) — resolved at bundle creation from trade amounts.
// "deferred" — marker stays in calldata; value supplied at submit via providedData.
export enum PlaceholderResolutionType {
  Eager = "eager",
  Deferred = "deferred",
}

export type PlaceHolder = {
  nameVariable: string;      // e.g. "amount1" — matches {amount1} in data
  type?: PlaceholderResolutionType; // Defaults to "eager" when omitted.
  // Byte length of the value to substitute. Alternative to the `.N` suffix inside the marker
  // (e.g. {amount1.32}). Not currently listed in the public swagger — set only if you've
  // confirmed the backend you target accepts it.
  byteCount?: number;
  tokenAddress: string;      // token used for cumulative amount lookup — required on every placeholder
  address: string;           // user address for grouping key — required on every placeholder
  additionalAmount?: string; // optional offset added to cumulative amount
};

export type GasCompensationInfo = {
  tokenAddress: string;
  chainId: number;
  sender: string;
};

// Hook execution type.
// "delegated" (default) — wrapped in MetaMask delegation caveats; user signs.
// "direct" — raw transaction executed by the solver; no caveats, no MetaMask gas costs.
export enum HookExecutionType {
  Delegated = "delegated",
  Direct = "direct",
}

export type ExtendedHook = {
  isAtomic: boolean;
  type?: HookExecutionType;  // Defaults to "delegated" when omitted.
  data: string;              // hex calldata with {amount1}, {amount2}, etc.
  to?: string;               // EVM-only
  value?: string;            // EVM-only; wei string; can be "{amount.N}" for native transfers
  chainId: number;
  from: string;
  placeHolders: PlaceHolder[]; // Array required, can be empty
  gasCompensationInfo?: GasCompensationInfo;
  gasLimit?: string; // Optional gas limit for the hook execution, in units of gas
};

/**
 * `to` and `value` are only available for EVM transactions.
 */
export type Tx = {
  to?: string;
  value?: string;
  data: string;
}

export type EvmTx = {
  to: string;
  value: bigint;
  data: string;
}

export type SolanaSign = {
  data: string;
}

/**
 * Umbrella for both EVM and Solana wallet clients.
 */
export type WalletClientLike = WalletClient | Keypair;

/**
 * Mapping of chainId to WalletClientLike, which can be either a Viem WalletClient
 * for EVM chains or a Solana Keypair for Solana chain.
 */
export type WalletClientMap = Record<number, WalletClientLike>;

export type EvmTxCall = {
  to: string;
  data: string;
  value: bigint;
}

// providedData map, keyed by actionId → (nameVariable → hex value).
// Keying by actionId avoids collisions when multiple hooks share a placeholder name.
export type ProvidedDataMap = Record<string, Record<string, string>>;

export type SignedDataItem = {
  actionId: string;
  signedData: string;
  providedData?: Record<string, string>;
};
