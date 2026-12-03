import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError, formatUnits } from "viem";
import { matchLengths, shortAddress } from "@aevum-kit/aevum";

/** A contract refusal in plain words, plus the error name so the UI can pick a stamp. */
export interface Refusal {
  code: string;
  message: string;
}

export interface ExplainContext {
  /** Name of a payee in the book, by id. */
  nameOf?: (id: bigint) => string | undefined;
  /** The address the user tried to save, for look-alike refusals. */
  candidate?: string;
}

const tusd8 = (v: unknown) => `${Number(formatUnits(BigInt(v as bigint), 6)).toFixed(2)} tUSD8`;
const when = (v: unknown) =>
  new Date(Number(v as bigint) * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** True when the error is the contract saying no (a decoded revert), not a network or wallet problem. */
export function isRevert(error: unknown): boolean {
  return error instanceof BaseError && Boolean(error.walk((e) => e instanceof ContractFunctionRevertedError));
}

/** The decoded SecondLook (or token) revert inside any viem error, as a sentence. Undefined if it isn't a revert. */
export function refusalOf(error: unknown, ctx: ExplainContext = {}): Refusal | undefined {
  if (!(error instanceof BaseError)) return undefined;
  const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
  if (!(revert instanceof ContractFunctionRevertedError)) return undefined;
  const name = revert.data?.errorName;
  const args = (revert.data?.args ?? []) as readonly unknown[];
  const payee = (id: unknown) => ctx.nameOf?.(BigInt(id as bigint)) ?? `payee #${String(id)}`;

  switch (name) {
    case "LookAlike": {
      const saved = String(args[1]);
      const who = payee(args[0]);
      const m = ctx.candidate ? matchLengths(ctx.candidate, saved) : undefined;
      const detail = m
        ? `The first ${m.leading} and last ${m.trailing} characters match ${who}'s; the middle doesn't. Second Look refuses a match of 3 or more at both ends.`
        : "";
      return { code: name, message: `Refused: this looks like ${who} (${shortAddress(saved)}) but isn't. ${detail}`.trim() };
    }
    case "AlreadySaved":
      return { code: name, message: `Already in the book as ${payee(args[0])}.` };
    case "UnknownPayee":
      return { code: name, message: `There's no ${payee(args[0])} in this book.` };
    case "PayeeGone":
      return { code: name, message: `${payee(args[0])} was removed from this book.` };
    case "NotActiveYet":
      return { code: name, message: `${payee(args[0])} can be paid from ${when(args[1])}. New payees wait a day unless they confirm from their own address.` };
    case "BookPaused":
      return { code: name, message: "This book is paused. Nothing can be paid from it until the owner unpauses it." };
    case "BookFull":
      return { code: name, message: "This book is full (64 payees). Remove one first." };
    case "BadName":
      return { code: name, message: "Give the payee a name of 1 to 48 characters." };
    case "BadPayeeAddress":
      return { code: name, message: "That address can't be a payee: it's empty, your own, this contract or the token." };
    case "CoolOffTooLong":
      return { code: name, message: "The waiting period can be at most 30 days." };
    case "NotThePayee":
      return { code: name, message: "Only the payee's own address can confirm this entry." };
    case "ZeroAmount":
      return { code: name, message: "The amount must be more than zero." };
    case "SignatureExpired":
      return { code: name, message: "The signature expired before it landed. Nothing moved." };
    case "BadSignature":
      return { code: name, message: "The signature doesn't match. Nothing moved." };
    case "BadAgentTerms":
      return { code: name, message: "Those agent terms aren't allowed: a cap above zero, no higher than the daily cap, and an expiry in the future." };
    case "NotAnAgent":
      return { code: name, message: "Refused: this key was never given permission to pay from this book." };
    case "AgentRevokedKey":
      return { code: name, message: "Refused: the owner revoked this agent's key." };
    case "AgentExpired":
      return { code: name, message: `Refused: this agent's key expired at ${when(args[1])}.` };
    case "OverPaymentCap":
      return { code: name, message: `Refused: over this agent's limit of ${tusd8(args[0])} per payment.` };
    case "OverDailyCap":
      return { code: name, message: `Refused: over this agent's daily limit. ${tusd8(args[0])} left in this 24 hours.` };
    case "NotSaved":
      return { code: name, message: `Refused: ${shortAddress(String(args[0]))} isn't anyone in this book. Save a payee yourself before paying them.` };
    case "BadBatch":
      return { code: name, message: "A payroll needs 1 to 64 payments, with one amount for each payee." };
  }
  const reason = revert.reason ?? "";
  if (/allowance/i.test(reason)) return { code: "Allowance", message: "The book's tUSD8 allowance is too low. Approve more for Second Look." };
  if (/exceeds balance|insufficient/i.test(reason)) return { code: "Balance", message: "Not enough tUSD8 in this wallet." };
  if (reason) return { code: "Revert", message: reason };
  return { code: name ?? "Revert", message: name ? `The contract refused: ${name}.` : "The contract refused this call." };
}

/** Any error as one sentence a person can act on. */
export function explain(error: unknown, ctx: ExplainContext = {}): string {
  const refusal = refusalOf(error, ctx);
  if (refusal) return refusal.message;
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) return "You cancelled the request in your wallet. Nothing was sent.";
    if (/insufficient funds/i.test(error.message)) return "Not enough tQDAY for gas.";
    if (/nonce too low|already known|replacement transaction underpriced/i.test(error.message)) return "The network was busy with another transaction from this address. Try again.";
    return error.shortMessage;
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong. Try again.";
}
