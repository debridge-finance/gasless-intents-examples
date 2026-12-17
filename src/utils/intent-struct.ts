import { parseAbiParameters, type AbiParameter } from "viem";

// IIntent.Intent tuple, exact struct field order
// solidity/contracts/debridge/interfaces/IIntent.sol).
const INTENT_TUPLE_STR =
  "(uint32 intentChainId, address intentOwner, " +
  "(bytes allowedAddress, uint32[] chains, bool isAnyChain)[] receiverDetails, " +
  "(address token, uint256 minPartialAmount, uint256 maxPartialAmount, uint256 budget)[] inputToken, " +
  "(address inputToken, address giveToken, uint256 numerator, uint8 denominator)[] giveToken, " +
  "(address giveToken, uint32 takeTokenChain, bytes takeToken, uint256 numerator, uint8 denominator)[] takeToken, " +
  "uint64 expirationTimestamp, uint64 intentTimestamp, address[] srcAllowedSender, " +
  "bytes executionMetadata, bool isAnyDlnMetadataAllowed, bytes dlnMetadata, bytes32 externalCallHash, " +
  "bytes combinedInteractions, address allowedCancelBeneficiary, " +
  "(bytes allowedAddress, uint32[] chains, bool isAnyChain)[] dstAuthorityAddress, address intentAuthority)";

export const INTENT_TUPLE = parseAbiParameters(INTENT_TUPLE_STR) as unknown as AbiParameter[];
