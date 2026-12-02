// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";

/// @notice EIP-3009 (USDC-style) signed transfers. tUSD8 on Aevum implements this.
interface IERC3009 {
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
}

/// @title Second Look
/// @notice A payee book for stablecoin payments, for people and their AI agents.
///
///         Address poisoning works by planting an address in your history that shares the first and
///         last characters of someone you really pay, so you copy the wrong one. Second Look stops it
///         where the money moves:
///
///         1. You save who you pay, by name. Saving an address that shares the first 3 and last 3
///            hex characters with someone already saved is refused (`LookAlike`).
///         2. Money only goes to saved payees. A new payee can be paid once its cool-off ends, or
///            at once if the payee's own wallet confirms it.
///         3. AI agents get keys that can only pay saved payees, within a per-payment cap and a
///            24-hour cap, until the key expires or you revoke it. An agent can never add a payee.
///
///         Payments go straight from the owner's wallet to the payee (`transferFrom`, or tUSD8's
///         EIP-3009 for gasless payments). Every action emits an event, so the chain is the audit trail.
/// @dev Aevum runs the Shanghai EVM: no transient storage or MCOPY here.
contract SecondLook is EIP712 {
    using SafeERC20 for IERC20;

    // ------------------------------------------------------------------ rules

    /// @notice A saved address and a new one are look-alikes when they differ but share at least this
    ///         many leading hex characters (after 0x)...
    uint8 public constant MATCH_LEADING = 3;
    /// @notice ...and at least this many trailing hex characters.
    uint8 public constant MATCH_TRAILING = 3;
    /// @notice Live payees per book. Bounds the look-alike scan (about 4,500 gas per payee).
    uint256 public constant MAX_LIVE_PAYEES = 64;
    uint256 public constant MAX_NAME_BYTES = 48;
    /// @notice How long a new, unconfirmed payee waits before it can be paid, unless the owner sets another value.
    uint32 public constant DEFAULT_COOL_OFF = 1 days;
    uint32 public constant MAX_COOL_OFF = 30 days;
    uint256 public constant AGENT_WINDOW = 1 days;

    bytes32 public constant CONFIRM_TYPEHASH =
        keccak256("Confirm(address owner,uint256 id,address account,uint256 deadline)");
    bytes32 public constant AGENT_PAYMENT_TYPEHASH = keccak256(
        "AgentPayment(address owner,address agent,uint256 id,uint256 amount,bytes32 memo,uint256 nonce,uint256 deadline)"
    );

    // ------------------------------------------------------------------ state

    IERC20 public immutable token;

    struct Payee {
        address account;
        uint64 addedAt;
        /// @dev First moment a payment may go to this payee.
        uint64 activeAt;
        /// @dev The payee's own wallet confirmed this entry.
        bool confirmed;
        bool removed;
        string name;
    }

    struct Settings {
        bool coolOffSet;
        bool paused;
        uint32 coolOff;
    }

    struct Agent {
        uint128 perPayment;
        uint128 perDay;
        uint128 spentInWindow;
        uint64 windowStart;
        uint64 expiresAt;
        uint64 nonce;
        bool granted;
        bool revoked;
    }

    mapping(address owner => Payee[]) private _payees;
    /// @dev id + 1 of the live payee holding `account`, or 0.
    mapping(address owner => mapping(address account => uint256)) private _liveSlot;
    /// @dev Ids of live (not removed) payees. Swap-and-pop on removal.
    mapping(address owner => uint256[]) private _liveIds;
    /// @dev Position + 1 of an id in `_liveIds`, or 0.
    mapping(address owner => mapping(uint256 id => uint256)) private _livePos;
    mapping(address owner => Settings) private _settings;
    mapping(address owner => mapping(address agent => Agent)) private _agents;

    // ------------------------------------------------------------------ events

    event PayeeAdded(
        address indexed owner, uint256 indexed id, address indexed account, string name, uint64 activeAt
    );
    event PayeeConfirmed(address indexed owner, uint256 indexed id, address indexed account);
    event PayeeRemoved(address indexed owner, uint256 indexed id, address indexed account);
    /// @param by The owner, or the agent key that made the payment.
    event Paid(
        address indexed owner,
        uint256 indexed id,
        address indexed account,
        uint256 amount,
        bytes32 memo,
        address by
    );
    event AgentSet(
        address indexed owner, address indexed agent, uint128 perPayment, uint128 perDay, uint64 expiresAt
    );
    event AgentRevoked(address indexed owner, address indexed agent);
    event CoolOffSet(address indexed owner, uint32 coolOff);
    event PausedSet(address indexed owner, bool paused);

    // ------------------------------------------------------------------ errors

    /// @notice The address mimics a payee already saved in this book.
    error LookAlike(uint256 savedId, address saved);
    error AlreadySaved(uint256 id);
    error UnknownPayee(uint256 id);
    error PayeeGone(uint256 id);
    error NotActiveYet(uint256 id, uint64 activeAt);
    error BookPaused();
    error BookFull();
    error BadName();
    error BadPayeeAddress();
    error CoolOffTooLong();
    error NotThePayee();
    error ZeroAmount();
    error SignatureExpired();
    error BadSignature();
    error BadAgentTerms();
    error NotAnAgent(address agent);
    error AgentRevokedKey(address agent);
    error AgentExpired(address agent, uint64 expiredAt);
    error OverPaymentCap(uint128 cap);
    error OverDailyCap(uint128 leftToday);

    constructor(IERC20 token_) EIP712("Second Look", "1") {
        if (address(token_) == address(0)) revert BadPayeeAddress();
        token = token_;
    }

    // ================================================================== the look-alike rule

    /// @notice True when `a` and `b` differ but share at least the first 3 and the last 3 hex characters.
    /// @dev 3 hex characters = 12 bits at each end of the 160-bit XOR.
    function isLookAlike(address a, address b) public pure returns (bool) {
        uint160 x = uint160(a) ^ uint160(b);
        return x != 0 && (x >> 148) == 0 && (x & 0xFFF) == 0;
    }

    /// @notice How many leading and trailing hex characters two addresses share (40 each if equal).
    function matchLengths(address a, address b) public pure returns (uint8 leading, uint8 trailing) {
        uint160 x = uint160(a) ^ uint160(b);
        if (x == 0) return (40, 40);
        while ((x >> (156 - 4 * uint256(leading))) & 0xF == 0) leading++;
        while ((x >> (4 * uint256(trailing))) & 0xF == 0) trailing++;
    }

    /// @notice The live payee that `candidate` mimics in `owner`'s book, if any.
    function findLookAlike(address owner, address candidate)
        public
        view
        returns (bool found, uint256 id, address saved)
    {
        uint256[] storage ids = _liveIds[owner];
        for (uint256 i; i < ids.length; ++i) {
            address account = _payees[owner][ids[i]].account;
            if (isLookAlike(candidate, account)) return (true, ids[i], account);
        }
        return (false, 0, address(0));
    }

    // ================================================================== the book (owner)

    /// @notice Save `account` as `name`. Refused if it mimics a saved payee. It can be paid once the
    ///         cool-off ends, or as soon as the payee's wallet calls `confirm`.
    function addPayee(string calldata name, address account) external returns (uint256 id) {
        address owner = msg.sender;
        uint256 nameLen = bytes(name).length;
        if (nameLen == 0 || nameLen > MAX_NAME_BYTES) revert BadName();
        if (account == address(0) || account == owner || account == address(this) || account == address(token)) {
            revert BadPayeeAddress();
        }
        uint256 slot = _liveSlot[owner][account];
        if (slot != 0) revert AlreadySaved(slot - 1);
        if (_liveIds[owner].length >= MAX_LIVE_PAYEES) revert BookFull();

        (bool found, uint256 savedId, address saved) = findLookAlike(owner, account);
        if (found) revert LookAlike(savedId, saved);

        id = _payees[owner].length;
        uint64 activeAt = uint64(block.timestamp) + coolOffOf(owner);
        _payees[owner].push(
            Payee({
                account: account,
                addedAt: uint64(block.timestamp),
                activeAt: activeAt,
                confirmed: false,
                removed: false,
                name: name
            })
        );
        _liveSlot[owner][account] = id + 1;
        _liveIds[owner].push(id);
        _livePos[owner][id] = _liveIds[owner].length;
        emit PayeeAdded(owner, id, account, name, activeAt);
    }

    function removePayee(uint256 id) external {
        address owner = msg.sender;
        Payee storage p = _livePayee(owner, id);
        p.removed = true;
        delete _liveSlot[owner][p.account];

        uint256[] storage ids = _liveIds[owner];
        uint256 pos = _livePos[owner][id] - 1;
        uint256 last = ids[ids.length - 1];
        ids[pos] = last;
        _livePos[owner][last] = pos + 1;
        ids.pop();
        delete _livePos[owner][id];
        emit PayeeRemoved(owner, id, p.account);
    }

    /// @notice Cool-off for payees you add from now on (0 to 30 days).
    function setCoolOff(uint32 seconds_) external {
        if (seconds_ > MAX_COOL_OFF) revert CoolOffTooLong();
        _settings[msg.sender].coolOff = seconds_;
        _settings[msg.sender].coolOffSet = true;
        emit CoolOffSet(msg.sender, seconds_);
    }

    /// @notice Stop (or restart) every payment from your book, yours and your agents'.
    function setPaused(bool paused) external {
        _settings[msg.sender].paused = paused;
        emit PausedSet(msg.sender, paused);
    }

    /// @notice Pay a saved payee from your wallet. Needs a tUSD8 allowance to this contract.
    function pay(uint256 id, uint256 amount, bytes32 memo) external {
        address account = _payableAccount(msg.sender, id, amount);
        token.safeTransferFrom(msg.sender, account, amount);
        emit Paid(msg.sender, id, account, amount, memo, msg.sender);
    }

    /// @notice Gasless payment: the owner signs tUSD8's EIP-3009 `ReceiveWithAuthorization` with
    ///         `to` = this contract and `nonce` = `authorizationNonce(...)`; anyone may submit it.
    /// @dev The nonce binds the signature to this payee's address, the amount, the memo and a salt, so a
    ///      relayer can't redirect it. `receiveWithAuthorization` only lets this contract pull the
    ///      funds, so nobody can front-run the signature into a plain transfer.
    function payWithAuthorization(
        address owner,
        uint256 id,
        uint256 amount,
        bytes32 memo,
        bytes32 salt,
        uint256 validAfter,
        uint256 validBefore,
        bytes calldata signature
    ) external {
        address account = _payableAccount(owner, id, amount);
        _receive(
            owner,
            amount,
            keccak256(abi.encode(address(this), owner, id, account, amount, memo, salt)),
            validAfter,
            validBefore,
            signature
        );
        token.safeTransfer(account, amount);
        emit Paid(owner, id, account, amount, memo, owner);
    }

    /// @dev Pulls `amount` from `owner` into this contract with their EIP-3009 signature (65 bytes, r|s|v).
    function _receive(
        address owner,
        uint256 amount,
        bytes32 nonce,
        uint256 validAfter,
        uint256 validBefore,
        bytes calldata signature
    ) private {
        if (signature.length != 65) revert BadSignature();
        bytes32 r = bytes32(signature[0:32]);
        bytes32 s = bytes32(signature[32:64]);
        uint8 v = uint8(signature[64]);
        IERC3009(address(token)).receiveWithAuthorization(
            owner, address(this), amount, validAfter, validBefore, nonce, v, r, s
        );
    }

    /// @notice The EIP-3009 nonce an owner signs for `payWithAuthorization`.
    function authorizationNonce(address owner, uint256 id, uint256 amount, bytes32 memo, bytes32 salt)
        external
        view
        returns (bytes32)
    {
        if (id >= _payees[owner].length) revert UnknownPayee(id);
        address account = _payees[owner][id].account;
        return keccak256(abi.encode(address(this), owner, id, account, amount, memo, salt));
    }

    // ================================================================== confirmation (payee)

    /// @notice Called by the payee's own wallet: "this entry is really me". Makes it payable at once.
    function confirm(address owner, uint256 id) external {
        _confirm(owner, id, msg.sender);
    }

    /// @notice Gasless `confirm`: the payee signs `Confirm(owner, id, account, deadline)`; anyone submits.
    ///         Works with smart-account payees too (ERC-1271).
    function confirmBySig(address owner, uint256 id, uint256 deadline, bytes calldata signature) external {
        if (block.timestamp > deadline) revert SignatureExpired();
        if (id >= _payees[owner].length) revert UnknownPayee(id);
        address account = _payees[owner][id].account;
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(CONFIRM_TYPEHASH, owner, id, account, deadline)));
        if (!SignatureChecker.isValidSignatureNow(account, digest, signature)) revert BadSignature();
        _confirm(owner, id, account);
    }

    function _confirm(address owner, uint256 id, address caller) private {
        Payee storage p = _livePayee(owner, id);
        if (caller != p.account) revert NotThePayee();
        p.confirmed = true;
        if (p.activeAt > block.timestamp) p.activeAt = uint64(block.timestamp);
        emit PayeeConfirmed(owner, id, p.account);
    }

    // ================================================================== agent keys

    /// @notice Give `agent` a key that can pay your saved payees, at most `perPayment` each time and
    ///         `perDay` per 24 hours, until `expiresAt`. Calling it again updates the terms and keeps
    ///         what was already spent in the current 24 hours.
    function setAgent(address agent, uint128 perPayment, uint128 perDay, uint64 expiresAt) external {
        if (
            agent == address(0) || agent == msg.sender || perPayment == 0 || perDay < perPayment
                || expiresAt <= block.timestamp
        ) revert BadAgentTerms();
        Agent storage a = _agents[msg.sender][agent];
        a.perPayment = perPayment;
        a.perDay = perDay;
        a.expiresAt = expiresAt;
        a.granted = true;
        a.revoked = false;
        emit AgentSet(msg.sender, agent, perPayment, perDay, expiresAt);
    }

    /// @notice Revoke an agent key at once. Its signed payments that haven't landed yet will fail.
    function revokeAgent(address agent) external {
        Agent storage a = _agents[msg.sender][agent];
        if (!a.granted) revert NotAnAgent(agent);
        a.revoked = true;
        emit AgentRevoked(msg.sender, agent);
    }

    /// @notice An agent with its own gas pays a saved payee of `owner`.
    function agentPay(address owner, uint256 id, uint256 amount, bytes32 memo) external {
        _agentPay(owner, msg.sender, id, amount, memo);
    }

    /// @notice Gasless agent payment: the agent key signs `AgentPayment`, a relayer submits it.
    function agentPayBySig(
        address owner,
        address agent,
        uint256 id,
        uint256 amount,
        bytes32 memo,
        uint256 deadline,
        bytes calldata signature
    ) external {
        if (block.timestamp > deadline) revert SignatureExpired();
        Agent storage a = _agents[owner][agent];
        bytes32 digest = _hashTypedDataV4(
            keccak256(abi.encode(AGENT_PAYMENT_TYPEHASH, owner, agent, id, amount, memo, a.nonce, deadline))
        );
        if (!SignatureChecker.isValidSignatureNow(agent, digest, signature)) revert BadSignature();
        a.nonce++;
        _agentPay(owner, agent, id, amount, memo);
    }

    function _agentPay(address owner, address agent, uint256 id, uint256 amount, bytes32 memo) private {
        Agent storage a = _agents[owner][agent];
        if (!a.granted) revert NotAnAgent(agent);
        if (a.revoked) revert AgentRevokedKey(agent);
        if (block.timestamp >= a.expiresAt) revert AgentExpired(agent, a.expiresAt);
        if (amount > a.perPayment) revert OverPaymentCap(a.perPayment);
        if (block.timestamp >= uint256(a.windowStart) + AGENT_WINDOW) {
            a.windowStart = uint64(block.timestamp);
            a.spentInWindow = 0;
        }
        // The owner may have lowered perDay below what was already spent in this window.
        uint128 left = a.spentInWindow >= a.perDay ? 0 : a.perDay - a.spentInWindow;
        if (amount > left) revert OverDailyCap(left);
        a.spentInWindow += uint128(amount);

        address account = _payableAccount(owner, id, amount);
        token.safeTransferFrom(owner, account, amount);
        emit Paid(owner, id, account, amount, memo, agent);
    }

    // ================================================================== reads

    function coolOffOf(address owner) public view returns (uint32) {
        Settings storage s = _settings[owner];
        return s.coolOffSet ? s.coolOff : DEFAULT_COOL_OFF;
    }

    function isPaused(address owner) external view returns (bool) {
        return _settings[owner].paused;
    }

    function payeeCount(address owner) external view returns (uint256) {
        return _payees[owner].length;
    }

    function payee(address owner, uint256 id) external view returns (Payee memory) {
        if (id >= _payees[owner].length) revert UnknownPayee(id);
        return _payees[owner][id];
    }

    /// @notice Ids of the live (not removed) payees, in no particular order.
    function liveIds(address owner) external view returns (uint256[] memory) {
        return _liveIds[owner];
    }

    /// @notice The live payee id for `account`, if saved.
    function idOf(address owner, address account) external view returns (bool saved, uint256 id) {
        uint256 slot = _liveSlot[owner][account];
        return slot == 0 ? (false, 0) : (true, slot - 1);
    }

    function agentOf(address owner, address agent) external view returns (Agent memory) {
        return _agents[owner][agent];
    }

    /// @notice What `agent` can still spend for `owner` right now (0 if revoked or expired).
    function agentLeftToday(address owner, address agent) external view returns (uint128) {
        Agent storage a = _agents[owner][agent];
        if (!a.granted || a.revoked || block.timestamp >= a.expiresAt) return 0;
        if (block.timestamp >= uint256(a.windowStart) + AGENT_WINDOW) return a.perDay;
        return a.spentInWindow >= a.perDay ? 0 : a.perDay - a.spentInWindow;
    }

    // ================================================================== internals

    function _livePayee(address owner, uint256 id) private view returns (Payee storage p) {
        if (id >= _payees[owner].length) revert UnknownPayee(id);
        p = _payees[owner][id];
        if (p.removed) revert PayeeGone(id);
    }

    /// @dev Every payment path runs these checks before any money moves.
    function _payableAccount(address owner, uint256 id, uint256 amount) private view returns (address) {
        if (_settings[owner].paused) revert BookPaused();
        if (amount == 0) revert ZeroAmount();
        Payee storage p = _livePayee(owner, id);
        if (block.timestamp < p.activeAt) revert NotActiveYet(id, p.activeAt);
        return p.account;
    }
}
