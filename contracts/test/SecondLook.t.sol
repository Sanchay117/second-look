// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {SecondLook} from "../src/SecondLook.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";
import {Signing} from "./Signing.sol";

contract SecondLookTest is Test {
    MockUSD8 token;
    SecondLook book;

    address owner;
    uint256 ownerKey;
    address kemi;
    uint256 kemiKey;
    address agent;
    uint256 agentKey;
    address relayer = makeAddr("relayer");

    bytes32 constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    event PayeeAdded(
        address indexed owner, uint256 indexed id, address indexed account, string name, uint64 activeAt
    );
    event Paid(
        address indexed owner,
        uint256 indexed id,
        address indexed account,
        uint256 amount,
        bytes32 memo,
        address by
    );
    event AgentRevoked(address indexed owner, address indexed agent);

    function setUp() public {
        vm.warp(1_780_000_000);
        token = new MockUSD8();
        book = new SecondLook(token);
        (owner, ownerKey) = makeAddrAndKey("owner");
        (kemi, kemiKey) = makeAddrAndKey("kemi");
        (agent, agentKey) = makeAddrAndKey("agent");
        token.mint(owner, 1_000e6);
        vm.prank(owner);
        token.approve(address(book), type(uint256).max);
    }

    // ---------------------------------------------------------------- helpers

    /// @dev Same first 3 and last 3 hex characters as `a`, different middle: what a poisoner makes.
    function lookAlikeOf(address a) internal pure returns (address) {
        return address(uint160(a) ^ (uint160(0xBADC0FFEE) << 40));
    }

    function addKemi() internal returns (uint256 id) {
        vm.prank(owner);
        id = book.addPayee("Kemi", kemi);
    }

    function addActiveKemi() internal returns (uint256 id) {
        id = addKemi();
        vm.prank(kemi);
        book.confirm(owner, id);
    }

    function domainSeparator() internal view returns (bytes32) {
        return keccak256(
            abi.encode(DOMAIN_TYPEHASH, keccak256("Second Look"), keccak256("1"), block.chainid, address(book))
        );
    }

    function sign(uint256 key, bytes32 structHash) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) =
            vm.sign(key, keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash)));
        return abi.encodePacked(r, s, v);
    }

    function agentSig(uint256 key, address who, uint256 id, uint256 amount, bytes32 memo, uint256 deadline)
        internal
        view
        returns (bytes memory)
    {
        uint256 nonce = book.agentOf(owner, who).nonce;
        return sign(
            key, keccak256(abi.encode(book.AGENT_PAYMENT_TYPEHASH(), owner, who, id, amount, memo, nonce, deadline))
        );
    }

    function grantAgent(uint128 perPayment, uint128 perDay) internal {
        vm.prank(owner);
        book.setAgent(agent, perPayment, perDay, uint64(block.timestamp + 7 days));
    }

    /// @dev Reference implementation for the nibble counts, written the slow and obvious way.
    function naiveMatch(address a, address b) internal pure returns (uint8 lead, uint8 trail) {
        bytes20 x = bytes20(a);
        bytes20 y = bytes20(b);
        uint8[40] memory na;
        uint8[40] memory nb;
        for (uint256 i; i < 20; i++) {
            na[2 * i] = uint8(x[i]) >> 4;
            na[2 * i + 1] = uint8(x[i]) & 0x0f;
            nb[2 * i] = uint8(y[i]) >> 4;
            nb[2 * i + 1] = uint8(y[i]) & 0x0f;
        }
        while (lead < 40 && na[lead] == nb[lead]) lead++;
        while (trail < 40 && na[39 - trail] == nb[39 - trail]) trail++;
    }

    // ---------------------------------------------------------------- the rule

    function test_rule_basics() public view {
        address k = 0xaBc1234567890123456789012345678901234Def;
        assertFalse(book.isLookAlike(k, k), "same address");
        assertTrue(book.isLookAlike(k, 0xAbC0000000000000000000000000000000000dEF), "middle differs");
        assertFalse(book.isLookAlike(k, 0xaBD1234567890123456789012345678901234Def), "3rd leading char differs");
        assertFalse(book.isLookAlike(k, 0xabc1234567890123456789012345678901234deE), "last char differs");
        assertFalse(book.isLookAlike(k, address(uint160(k) ^ 0xD00)), "3rd to last differs");
        assertTrue(book.isLookAlike(k, 0xabCf234567890123456789012345678901234DEf), "4th char differs");
        (uint8 lead, uint8 trail) = book.matchLengths(k, 0xAbC0000000000000000000000000000000000dEF);
        assertEq(lead, 3);
        assertEq(trail, 3);
    }

    function testFuzz_matchLengths_matchesReference(address a, address b) public view {
        (uint8 lead, uint8 trail) = book.matchLengths(a, b);
        (uint8 nl, uint8 nt) = naiveMatch(a, b);
        assertEq(lead, nl, "leading");
        assertEq(trail, nt, "trailing");
    }

    function testFuzz_isLookAlike_isTheRule(address a, address b) public view {
        (uint8 lead, uint8 trail) = naiveMatch(a, b);
        assertEq(book.isLookAlike(a, b), a != b && lead >= 3 && trail >= 3);
    }

    function testFuzz_poisonedAddressIsCaught(address real, uint136 middle) public view {
        // Any address that keeps the first 3 and last 3 characters is caught, whatever the middle.
        address fake = address(uint160(real) ^ (uint160(middle) << 12));
        vm.assume(fake != real);
        assertTrue(book.isLookAlike(real, fake));
    }

    // ---------------------------------------------------------------- saving payees

    function test_addPayee_refusesLookAlike() public {
        addKemi();
        address fake = lookAlikeOf(kemi);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.LookAlike.selector, 0, kemi));
        book.addPayee("Kemi (new wallet)", fake);
    }

    function test_findLookAlike_view() public {
        addKemi();
        (bool found, uint256 id, address saved) = book.findLookAlike(owner, lookAlikeOf(kemi));
        assertTrue(found);
        assertEq(id, 0);
        assertEq(saved, kemi);
        (found,,) = book.findLookAlike(owner, makeAddr("stranger"));
        assertFalse(found);
    }

    function test_addPayee_lookAlikeAllowedOnceOriginalRemoved() public {
        uint256 id = addKemi();
        vm.startPrank(owner);
        book.removePayee(id);
        uint256 id2 = book.addPayee("Kemi (new wallet)", lookAlikeOf(kemi));
        vm.stopPrank();
        assertEq(id2, 1);
    }

    function test_addPayee_emitsAndStores() public {
        vm.expectEmit(address(book));
        emit PayeeAdded(owner, 0, kemi, "Kemi", uint64(block.timestamp + 1 days));
        uint256 id = addKemi();
        SecondLook.Payee memory p = book.payee(owner, id);
        assertEq(p.account, kemi);
        assertEq(p.name, "Kemi");
        assertEq(p.activeAt, block.timestamp + 1 days);
        assertFalse(p.confirmed);
        (bool saved, uint256 sid) = book.idOf(owner, kemi);
        assertTrue(saved);
        assertEq(sid, id);
    }

    function test_addPayee_rejectsBadInput() public {
        vm.startPrank(owner);
        vm.expectRevert(SecondLook.BadName.selector);
        book.addPayee("", kemi);
        vm.expectRevert(SecondLook.BadName.selector);
        book.addPayee("a name that is far too long for anyone to read on a phone", kemi);
        vm.expectRevert(SecondLook.BadPayeeAddress.selector);
        book.addPayee("Nobody", address(0));
        vm.expectRevert(SecondLook.BadPayeeAddress.selector);
        book.addPayee("Me", owner);
        vm.expectRevert(SecondLook.BadPayeeAddress.selector);
        book.addPayee("The token", address(token));
        vm.expectRevert(SecondLook.BadPayeeAddress.selector);
        book.addPayee("This contract", address(book));
        book.addPayee("Kemi", kemi);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.AlreadySaved.selector, 0));
        book.addPayee("Kemi again", kemi);
        vm.stopPrank();
    }

    function test_bookFull() public {
        vm.startPrank(owner);
        for (uint256 i; i < book.MAX_LIVE_PAYEES(); i++) {
            book.addPayee("p", address(uint160(uint256(keccak256(abi.encode("payee", i))))));
        }
        vm.expectRevert(SecondLook.BookFull.selector);
        book.addPayee("one more", kemi);
        // Removing one frees a place.
        book.removePayee(7);
        book.addPayee("Kemi", kemi);
        vm.stopPrank();
        assertEq(book.liveIds(owner).length, book.MAX_LIVE_PAYEES());
    }

    function test_removePayee_keepsOthersLive() public {
        vm.startPrank(owner);
        book.addPayee("a", makeAddr("a"));
        book.addPayee("b", makeAddr("b"));
        book.addPayee("c", makeAddr("c"));
        book.removePayee(0);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.PayeeGone.selector, 0));
        book.removePayee(0);
        vm.stopPrank();
        uint256[] memory ids = book.liveIds(owner);
        assertEq(ids.length, 2);
        (bool saved,) = book.idOf(owner, makeAddr("a"));
        assertFalse(saved);
    }

    // ---------------------------------------------------------------- cool-off and confirmation

    function test_newPayee_waitsForCoolOff() public {
        uint256 id = addKemi();
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.NotActiveYet.selector, id, uint64(block.timestamp + 1 days)));
        book.pay(id, 1e6, "first");
        vm.warp(block.timestamp + 1 days);
        vm.prank(owner);
        book.pay(id, 1e6, "first");
        assertEq(token.balanceOf(kemi), 1e6);
    }

    function test_setCoolOff() public {
        vm.startPrank(owner);
        book.setCoolOff(0);
        uint256 id = book.addPayee("Kemi", kemi);
        book.pay(id, 1e6, "");
        vm.expectRevert(SecondLook.CoolOffTooLong.selector);
        book.setCoolOff(31 days);
        vm.stopPrank();
        assertEq(book.coolOffOf(owner), 0);
    }

    function test_confirm_byPayeeActivatesNow() public {
        uint256 id = addKemi();
        vm.prank(makeAddr("someone else"));
        vm.expectRevert(SecondLook.NotThePayee.selector);
        book.confirm(owner, id);
        vm.prank(kemi);
        book.confirm(owner, id);
        assertTrue(book.payee(owner, id).confirmed);
        vm.prank(owner);
        book.pay(id, 2e6, "invoice 12");
        assertEq(token.balanceOf(kemi), 2e6);
    }

    function test_confirmBySig() public {
        uint256 id = addKemi();
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = sign(kemiKey, keccak256(abi.encode(book.CONFIRM_TYPEHASH(), owner, id, kemi, deadline)));
        (, uint256 strangerKey) = makeAddrAndKey("stranger");
        bytes memory wrong =
            sign(strangerKey, keccak256(abi.encode(book.CONFIRM_TYPEHASH(), owner, id, kemi, deadline)));

        vm.startPrank(relayer);
        vm.expectRevert(SecondLook.BadSignature.selector);
        book.confirmBySig(owner, id, deadline, wrong);
        book.confirmBySig(owner, id, deadline, sig);
        vm.stopPrank();
        assertTrue(book.payee(owner, id).confirmed);

        vm.warp(deadline + 1);
        vm.expectRevert(SecondLook.SignatureExpired.selector);
        book.confirmBySig(owner, id, deadline, sig);
    }

    // ---------------------------------------------------------------- owner payments

    function test_pay_movesMoneyAndLogs() public {
        uint256 id = addActiveKemi();
        vm.expectEmit(address(book));
        emit Paid(owner, id, kemi, 5e6, bytes32("logo"), owner);
        vm.prank(owner);
        book.pay(id, 5e6, "logo");
        assertEq(token.balanceOf(kemi), 5e6);
        assertEq(token.balanceOf(owner), 995e6);
        assertEq(token.balanceOf(address(book)), 0, "never holds money");
    }

    function test_pay_refusals() public {
        uint256 id = addActiveKemi();
        vm.startPrank(owner);
        vm.expectRevert(SecondLook.ZeroAmount.selector);
        book.pay(id, 0, "");
        vm.expectRevert(abi.encodeWithSelector(SecondLook.UnknownPayee.selector, 9));
        book.pay(9, 1e6, "");
        book.setPaused(true);
        vm.expectRevert(SecondLook.BookPaused.selector);
        book.pay(id, 1e6, "");
        book.setPaused(false);
        book.removePayee(id);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.PayeeGone.selector, id));
        book.pay(id, 1e6, "");
        vm.stopPrank();
    }

    function test_payWithAuthorization_gasless() public {
        uint256 id = addActiveKemi();
        bytes32 memo = "invoice 7";
        bytes32 salt = keccak256("salt-1");
        uint256 deadline = block.timestamp + 10 minutes;
        bytes32 nonce = book.authorizationNonce(owner, id, 3e6, memo, salt);
        Signing.Auth memory a = Signing.Auth(owner, address(book), 3e6, 0, deadline, nonce);
        (uint8 v, bytes32 r, bytes32 s) = Signing.signReceive(vm, ownerKey, token.DOMAIN_SEPARATOR(), a);
        bytes memory sig = abi.encodePacked(r, s, v);

        vm.startPrank(relayer);
        // A relayer can't change the amount: the nonce wouldn't match the signature.
        vm.expectRevert(MockUSD8.InvalidSignature.selector);
        book.payWithAuthorization(owner, id, 4e6, memo, salt, 0, deadline, sig);
        book.payWithAuthorization(owner, id, 3e6, memo, salt, 0, deadline, sig);
        vm.expectRevert(MockUSD8.AuthorizationUsedAlready.selector);
        book.payWithAuthorization(owner, id, 3e6, memo, salt, 0, deadline, sig);
        vm.stopPrank();
        assertEq(token.balanceOf(kemi), 3e6);
        assertEq(token.balanceOf(address(book)), 0);
    }

    function test_payWithAuthorization_cantBeRedirected() public {
        uint256 id = addActiveKemi();
        address bob = makeAddr("bob");
        uint256 bobId = _addAs(bob, "Bob");
        vm.prank(bob);
        book.confirm(owner, bobId);
        bytes32 salt = keccak256("salt-2");
        uint256 deadline = block.timestamp + 10 minutes;
        bytes32 nonce = book.authorizationNonce(owner, id, 1e6, "", salt);
        (uint8 v, bytes32 r, bytes32 s) = Signing.signReceive(
            vm, ownerKey, token.DOMAIN_SEPARATOR(), Signing.Auth(owner, address(book), 1e6, 0, deadline, nonce)
        );
        vm.expectRevert(MockUSD8.InvalidSignature.selector);
        book.payWithAuthorization(owner, 1, 1e6, "", salt, 0, deadline, abi.encodePacked(r, s, v));
    }

    function _addAs(address who, string memory name) internal returns (uint256 id) {
        vm.prank(owner);
        id = book.addPayee(name, who);
    }

    // ---------------------------------------------------------------- agent keys

    function test_setAgent_validates() public {
        vm.startPrank(owner);
        uint64 later = uint64(block.timestamp + 1 days);
        vm.expectRevert(SecondLook.BadAgentTerms.selector);
        book.setAgent(address(0), 1e6, 5e6, later);
        vm.expectRevert(SecondLook.BadAgentTerms.selector);
        book.setAgent(owner, 1e6, 5e6, later);
        vm.expectRevert(SecondLook.BadAgentTerms.selector);
        book.setAgent(agent, 0, 5e6, later);
        vm.expectRevert(SecondLook.BadAgentTerms.selector);
        book.setAgent(agent, 6e6, 5e6, later);
        vm.expectRevert(SecondLook.BadAgentTerms.selector);
        book.setAgent(agent, 1e6, 5e6, uint64(block.timestamp));
        vm.expectRevert(abi.encodeWithSelector(SecondLook.NotAnAgent.selector, agent));
        book.revokeAgent(agent);
        vm.stopPrank();
    }

    function test_agentPayBySig_paysSavedPayee() public {
        uint256 id = addActiveKemi();
        grantAgent(5e6, 10e6);
        uint256 deadline = block.timestamp + 5 minutes;
        bytes memory sig = agentSig(agentKey, agent, id, 4e6, "invoice 31", deadline);

        vm.expectEmit(address(book));
        emit Paid(owner, id, kemi, 4e6, bytes32("invoice 31"), agent);
        vm.prank(relayer);
        book.agentPayBySig(owner, agent, id, 4e6, "invoice 31", deadline, sig);

        assertEq(token.balanceOf(kemi), 4e6);
        assertEq(book.agentOf(owner, agent).nonce, 1);
        assertEq(book.agentLeftToday(owner, agent), 6e6);

        // The same signature can't be replayed: the nonce moved on.
        vm.prank(relayer);
        vm.expectRevert(SecondLook.BadSignature.selector);
        book.agentPayBySig(owner, agent, id, 4e6, "invoice 31", deadline, sig);
    }

    function test_agent_caps() public {
        uint256 id = addActiveKemi();
        grantAgent(5e6, 8e6);
        vm.startPrank(agent);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.OverPaymentCap.selector, uint128(5e6)));
        book.agentPay(owner, id, 5e6 + 1, "too big");
        book.agentPay(owner, id, 5e6, "one");
        vm.expectRevert(abi.encodeWithSelector(SecondLook.OverDailyCap.selector, uint128(3e6)));
        book.agentPay(owner, id, 4e6, "two");
        book.agentPay(owner, id, 3e6, "two, smaller");
        vm.expectRevert(abi.encodeWithSelector(SecondLook.OverDailyCap.selector, uint128(0)));
        book.agentPay(owner, id, 1, "three");
        vm.stopPrank();

        // A new 24-hour window opens a day after the first payment of the last one.
        vm.warp(block.timestamp + 1 days);
        assertEq(book.agentLeftToday(owner, agent), 8e6);
        vm.prank(agent);
        book.agentPay(owner, id, 5e6, "next day");
        assertEq(token.balanceOf(kemi), 13e6);
    }

    function test_agent_loweredDailyCapDoesNotUnderflow() public {
        uint256 id = addActiveKemi();
        grantAgent(5e6, 10e6);
        vm.prank(agent);
        book.agentPay(owner, id, 5e6, "");
        vm.prank(owner);
        book.setAgent(agent, 1e6, 2e6, uint64(block.timestamp + 1 days));
        assertEq(book.agentLeftToday(owner, agent), 0);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.OverDailyCap.selector, uint128(0)));
        book.agentPay(owner, id, 1e6, "");
    }

    function test_agent_revokeAndExpiry() public {
        uint256 id = addActiveKemi();
        grantAgent(5e6, 10e6);

        vm.expectEmit(address(book));
        emit AgentRevoked(owner, agent);
        vm.prank(owner);
        book.revokeAgent(agent);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.AgentRevokedKey.selector, agent));
        book.agentPay(owner, id, 1e6, "");
        assertEq(book.agentLeftToday(owner, agent), 0);

        // Granting again works, and the key stops at its expiry.
        grantAgent(5e6, 10e6);
        uint64 expiry = book.agentOf(owner, agent).expiresAt;
        vm.warp(expiry);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.AgentExpired.selector, agent, expiry));
        book.agentPay(owner, id, 1e6, "");
    }

    function test_agent_onlySavedActivePayees() public {
        uint256 id = addKemi(); // saved, still cooling off
        grantAgent(5e6, 10e6);
        vm.startPrank(agent);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.NotActiveYet.selector, id, uint64(block.timestamp + 1 days)));
        book.agentPay(owner, id, 1e6, "");
        vm.expectRevert(abi.encodeWithSelector(SecondLook.UnknownPayee.selector, 5));
        book.agentPay(owner, 5, 1e6, "");
        // An agent has no way to save a payee: addPayee always saves into the caller's own book.
        book.addPayee("attacker", lookAlikeOf(kemi));
        vm.stopPrank();
        (bool found,,) = book.findLookAlike(owner, lookAlikeOf(kemi));
        assertTrue(found, "owner's book is untouched and still flags it");
        assertEq(book.liveIds(owner).length, 1);
    }

    function test_agent_strangerAndPause() public {
        uint256 id = addActiveKemi();
        address stranger = makeAddr("stranger");
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.NotAnAgent.selector, stranger));
        book.agentPay(owner, id, 1e6, "");

        grantAgent(5e6, 10e6);
        vm.prank(owner);
        book.setPaused(true);
        vm.prank(agent);
        vm.expectRevert(SecondLook.BookPaused.selector);
        book.agentPay(owner, id, 1e6, "");
    }

    function test_agent_signatureFromWrongKey() public {
        uint256 id = addActiveKemi();
        grantAgent(5e6, 10e6);
        (, uint256 otherKey) = makeAddrAndKey("other");
        uint256 deadline = block.timestamp + 5 minutes;
        bytes memory sig = agentSig(otherKey, agent, id, 1e6, "", deadline);
        vm.expectRevert(SecondLook.BadSignature.selector);
        book.agentPayBySig(owner, agent, id, 1e6, "", deadline, sig);

        vm.warp(deadline + 1);
        sig = agentSig(agentKey, agent, id, 1e6, "", deadline);
        vm.expectRevert(SecondLook.SignatureExpired.selector);
        book.agentPayBySig(owner, agent, id, 1e6, "", deadline, sig);
    }

    function test_agent_needsOwnerAllowance() public {
        uint256 id = addActiveKemi();
        grantAgent(5e6, 10e6);
        vm.prank(owner);
        token.approve(address(book), 0); // the token-level kill switch
        vm.prank(agent);
        vm.expectRevert();
        book.agentPay(owner, id, 1e6, "");
    }

    // ---------------------------------------------------------------- payee cards

    event PayeeConfirmed(address indexed owner, uint256 indexed id, address indexed account);

    function card(uint256 key, address account, string memory name, uint256 deadline)
        internal
        view
        returns (bytes memory)
    {
        return sign(key, keccak256(abi.encode(book.PAYEE_CARD_TYPEHASH(), account, keccak256(bytes(name)), deadline)));
    }

    function test_card_savesConfirmedAndPayableNow() public {
        uint256 deadline = block.timestamp + 30 days;
        bytes memory sig = card(kemiKey, kemi, "Kemi Adeyemi", deadline);

        vm.expectEmit(address(book));
        emit PayeeAdded(owner, 0, kemi, "Kemi Adeyemi", uint64(block.timestamp));
        vm.expectEmit(address(book));
        emit PayeeConfirmed(owner, 0, kemi);
        vm.prank(owner);
        uint256 id = book.addPayeeWithCard(kemi, "Kemi Adeyemi", deadline, sig);

        SecondLook.Payee memory p = book.payee(owner, id);
        assertTrue(p.confirmed);
        assertEq(p.activeAt, block.timestamp, "no cool-off");
        assertEq(p.name, "Kemi Adeyemi");
        vm.prank(owner);
        book.pay(id, 1e6, "first invoice");
        assertEq(token.balanceOf(kemi), 1e6);
    }

    function test_card_oneCardForEveryBook() public {
        uint256 deadline = block.timestamp + 30 days;
        bytes memory sig = card(kemiKey, kemi, "Kemi", deadline);
        address other = makeAddr("another client");
        vm.prank(owner);
        book.addPayeeWithCard(kemi, "Kemi", deadline, sig);
        vm.prank(other);
        book.addPayeeWithCard(kemi, "Kemi", deadline, sig);
        assertTrue(book.payee(other, 0).confirmed);
        // Saving it twice in one book is still refused.
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.AlreadySaved.selector, 0));
        book.addPayeeWithCard(kemi, "Kemi", deadline, sig);
    }

    function test_card_refusals() public {
        uint256 deadline = block.timestamp + 1 days;
        (, uint256 strangerKey) = makeAddrAndKey("stranger");
        bytes memory forged = card(strangerKey, kemi, "Kemi", deadline);
        bytes memory sig = card(kemiKey, kemi, "Kemi", deadline);
        vm.startPrank(owner);
        // Signed by someone else, or edited after signing.
        vm.expectRevert(SecondLook.BadSignature.selector);
        book.addPayeeWithCard(kemi, "Kemi", deadline, forged);
        vm.expectRevert(SecondLook.BadSignature.selector);
        book.addPayeeWithCard(kemi, "Kemi (refunds)", deadline, sig);
        // Out of date.
        vm.warp(deadline + 1);
        vm.expectRevert(SecondLook.SignatureExpired.selector);
        book.addPayeeWithCard(kemi, "Kemi", deadline, sig);
        vm.stopPrank();
    }

    function test_card_stillRefusesALookAlike() public {
        // A poisoner can sign a card for their own look-alike address. The book still refuses it.
        (address fake, uint256 fakeKey) = makeAddrAndKey("poisoner's vanity address");
        address real = lookAlikeOf(fake);
        _addAs(real, "Kemi");
        uint256 deadline = block.timestamp + 1 days;
        bytes memory sig = card(fakeKey, fake, "Kemi", deadline);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.LookAlike.selector, 0, real));
        book.addPayeeWithCard(fake, "Kemi", deadline, sig);
    }

    // ---------------------------------------------------------------- paying by address

    function test_lookUp() public {
        addKemi();
        (SecondLook.Verdict v, uint256 id, address saved) = book.lookUp(owner, kemi);
        assertEq(uint8(v), uint8(SecondLook.Verdict.Saved));
        assertEq(id, 0);
        assertEq(saved, kemi);
        (v, id, saved) = book.lookUp(owner, lookAlikeOf(kemi));
        assertEq(uint8(v), uint8(SecondLook.Verdict.LookAlike));
        assertEq(saved, kemi);
        (v,,) = book.lookUp(owner, makeAddr("stranger"));
        assertEq(uint8(v), uint8(SecondLook.Verdict.Unknown));
    }

    function test_payTo_onlyPaysSavedAddresses() public {
        uint256 id = addActiveKemi();
        vm.startPrank(owner);
        vm.expectEmit(address(book));
        emit Paid(owner, id, kemi, 2e6, bytes32("pasted"), owner);
        assertEq(book.payTo(kemi, 2e6, "pasted"), id);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.LookAlike.selector, id, kemi));
        book.payTo(lookAlikeOf(kemi), 2e6, "pasted from history");
        address stranger = makeAddr("stranger");
        vm.expectRevert(abi.encodeWithSelector(SecondLook.NotSaved.selector, stranger));
        book.payTo(stranger, 2e6, "");
        vm.stopPrank();
        assertEq(token.balanceOf(kemi), 2e6);
    }

    function test_payTo_respectsCoolOff() public {
        uint256 id = addKemi();
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.NotActiveYet.selector, id, uint64(block.timestamp + 1 days)));
        book.payTo(kemi, 1e6, "");
    }

    function agentToSig(uint256 key, address who, address payTo, uint256 amount, bytes32 memo, uint256 deadline)
        internal
        view
        returns (bytes memory)
    {
        uint256 nonce = book.agentOf(owner, who).nonce;
        return sign(
            key,
            keccak256(abi.encode(book.AGENT_PAYMENT_TO_TYPEHASH(), owner, who, payTo, amount, memo, nonce, deadline))
        );
    }

    function test_agentPayToBySig_paysAnInvoiceToASavedPayee() public {
        uint256 id = addActiveKemi();
        grantAgent(5e6, 10e6);
        uint256 deadline = block.timestamp + 5 minutes;
        bytes memory sig = agentToSig(agentKey, agent, kemi, 3e6, "invoice 88", deadline);
        vm.expectEmit(address(book));
        emit Paid(owner, id, kemi, 3e6, bytes32("invoice 88"), agent);
        vm.prank(relayer);
        assertEq(book.agentPayToBySig(owner, agent, kemi, 3e6, "invoice 88", deadline, sig), id);
        assertEq(token.balanceOf(kemi), 3e6);
        vm.prank(relayer);
        vm.expectRevert(SecondLook.BadSignature.selector);
        book.agentPayToBySig(owner, agent, kemi, 3e6, "invoice 88", deadline, sig);
    }

    function test_agentPayToBySig_refusesALookAlikeInvoice() public {
        uint256 id = addActiveKemi();
        grantAgent(5e6, 10e6);
        uint256 deadline = block.timestamp + 5 minutes;
        address fake = lookAlikeOf(kemi);
        bytes memory sig = agentToSig(agentKey, agent, fake, 3e6, "invoice 88 (updated)", deadline);
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.LookAlike.selector, id, kemi));
        book.agentPayToBySig(owner, agent, fake, 3e6, "invoice 88 (updated)", deadline, sig);

        address stranger = makeAddr("stranger");
        sig = agentToSig(agentKey, agent, stranger, 3e6, "", deadline);
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.NotSaved.selector, stranger));
        book.agentPayToBySig(owner, agent, stranger, 3e6, "", deadline, sig);

        assertEq(token.balanceOf(fake), 0);
        assertEq(book.agentOf(owner, agent).nonce, 0, "a refused payment uses nothing up");
        assertEq(book.agentLeftToday(owner, agent), 10e6);
    }

    function test_agentPayTo_keepsTheCaps() public {
        addActiveKemi();
        grantAgent(5e6, 10e6);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.OverPaymentCap.selector, uint128(5e6)));
        book.agentPayTo(owner, kemi, 6e6, "");
        vm.prank(makeAddr("stranger"));
        vm.expectRevert(abi.encodeWithSelector(SecondLook.NotAnAgent.selector, makeAddr("stranger")));
        book.agentPayTo(owner, kemi, 1e6, "");
    }

    // ---------------------------------------------------------------- payroll

    function twoPayees() internal returns (uint256[] memory ids, uint256[] memory amounts, address ravi) {
        ravi = makeAddr("ravi");
        ids = new uint256[](2);
        amounts = new uint256[](2);
        ids[0] = addActiveKemi();
        ids[1] = _addAs(ravi, "Ravi");
        vm.prank(ravi);
        book.confirm(owner, ids[1]);
        amounts[0] = 2e6;
        amounts[1] = 3e6;
    }

    function test_payMany() public {
        (uint256[] memory ids, uint256[] memory amounts, address ravi) = twoPayees();
        vm.expectEmit(address(book));
        emit Paid(owner, ids[0], kemi, 2e6, bytes32("November"), owner);
        vm.expectEmit(address(book));
        emit Paid(owner, ids[1], ravi, 3e6, bytes32("November"), owner);
        vm.prank(owner);
        book.payMany(ids, amounts, "November");
        assertEq(token.balanceOf(kemi), 2e6);
        assertEq(token.balanceOf(ravi), 3e6);
    }

    function test_payMany_allOrNothing() public {
        (uint256[] memory ids, uint256[] memory amounts,) = twoPayees();
        vm.startPrank(owner);
        vm.expectRevert(SecondLook.BadBatch.selector);
        book.payMany(new uint256[](0), new uint256[](0), "");
        vm.expectRevert(SecondLook.BadBatch.selector);
        book.payMany(ids, new uint256[](1), "");
        book.removePayee(ids[1]);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.PayeeGone.selector, ids[1]));
        book.payMany(ids, amounts, "");
        vm.stopPrank();
        assertEq(token.balanceOf(kemi), 0, "Kemi wasn't paid either");
    }

    function batchSig(uint256[] memory ids, uint256[] memory amounts, bytes32 memo, bytes32 salt, uint256 total, uint256 deadline)
        internal
        view
        returns (SecondLook.Authorization memory)
    {
        bytes32 nonce = book.batchAuthorizationNonce(owner, ids, amounts, memo, salt);
        (uint8 v, bytes32 r, bytes32 s) = Signing.signReceive(
            vm, ownerKey, token.DOMAIN_SEPARATOR(), Signing.Auth(owner, address(book), total, 0, deadline, nonce)
        );
        return SecondLook.Authorization(salt, 0, deadline, abi.encodePacked(r, s, v));
    }

    function test_payManyWithAuthorization_gaslessPayroll() public {
        (uint256[] memory ids, uint256[] memory amounts, address ravi) = twoPayees();
        uint256 deadline = block.timestamp + 10 minutes;
        SecondLook.Authorization memory auth = batchSig(ids, amounts, "November", keccak256("run-1"), 5e6, deadline);

        vm.startPrank(relayer);
        // The relayer can't move money between payees: the nonce binds each amount.
        uint256[] memory swapped = new uint256[](2);
        swapped[0] = 3e6;
        swapped[1] = 2e6;
        vm.expectRevert(MockUSD8.InvalidSignature.selector);
        book.payManyWithAuthorization(owner, ids, swapped, "November", auth);
        book.payManyWithAuthorization(owner, ids, amounts, "November", auth);
        vm.expectRevert(MockUSD8.AuthorizationUsedAlready.selector);
        book.payManyWithAuthorization(owner, ids, amounts, "November", auth);
        vm.stopPrank();

        assertEq(token.balanceOf(kemi), 2e6);
        assertEq(token.balanceOf(ravi), 3e6);
        assertEq(token.balanceOf(address(book)), 0, "never holds money");
    }
}
