// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SecondLook} from "../../src/SecondLook.sol";
import {Signing} from "../Signing.sol";

interface ITUSD8 is IERC20 {
    function DOMAIN_SEPARATOR() external view returns (bytes32);
}

/// @notice SecondLook against the REAL tUSD8 on a local fork of Aevum testnet. No funds needed.
///         Run with: make test-fork
contract SecondLookForkTest is Test {
    ITUSD8 constant TUSD8 = ITUSD8(0x456569838f1d43009A91ebA4263147Afd7233483);
    bytes32 constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    event Transfer(address indexed from, address indexed to, uint256 value);

    SecondLook book;
    address owner;
    uint256 ownerKey;
    address kemi = makeAddr("kemi");
    address agent;
    uint256 agentKey;

    function setUp() public {
        assertEq(block.chainid, 44005, "run with --fork-url aevum");
        book = new SecondLook(TUSD8);
        (owner, ownerKey) = makeAddrAndKey("owner");
        (agent, agentKey) = makeAddrAndKey("agent");
        deal(address(TUSD8), owner, 20e6);
        vm.startPrank(owner);
        book.setCoolOff(0);
        book.addPayee("Kemi", kemi);
        vm.stopPrank();
    }

    function lookAlikeOf(address a) internal pure returns (address) {
        return address(uint160(a) ^ (uint160(0xBADC0FFEE) << 40));
    }

    /// The attack itself works on Aevum: anyone can make tUSD8 log a transfer of 0 from your wallet
    /// to an address of their choosing, so it shows up in your history as if you'd paid it.
    function test_realTusd8_lets_anyone_plant_a_zero_transfer_in_your_history() public {
        address fake = lookAlikeOf(kemi);
        vm.expectEmit(address(TUSD8));
        emit Transfer(owner, fake, 0);
        vm.prank(makeAddr("poisoner"));
        TUSD8.transferFrom(owner, fake, 0);
        assertEq(TUSD8.balanceOf(owner), 20e6, "no money moved, only history");

        // ...and Second Look refuses to save the planted address.
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.LookAlike.selector, 0, kemi));
        book.addPayee("Kemi (from history)", fake);
    }

    function test_realTusd8_gaslessPayment() public {
        bytes32 salt = keccak256("fork-salt");
        uint256 deadline = block.timestamp + 10 minutes;
        bytes32 nonce = book.authorizationNonce(owner, 0, 2e6, "invoice 4", salt);
        (uint8 v, bytes32 r, bytes32 s) = Signing.signReceive(
            vm,
            ownerKey,
            TUSD8.DOMAIN_SEPARATOR(),
            Signing.Auth(owner, address(book), 2e6, 0, deadline, nonce)
        );
        vm.prank(makeAddr("relayer"));
        book.payWithAuthorization(owner, 0, 2e6, "invoice 4", salt, 0, deadline, abi.encodePacked(r, s, v));
        assertEq(TUSD8.balanceOf(kemi), 2e6);
        assertEq(TUSD8.balanceOf(address(book)), 0);
    }

    function test_realTusd8_agentPayment() public {
        vm.startPrank(owner);
        TUSD8.approve(address(book), 5e6);
        book.setAgent(agent, 1e6, 3e6, uint64(block.timestamp + 1 days));
        vm.stopPrank();

        uint256 deadline = block.timestamp + 5 minutes;
        bytes32 domain = keccak256(
            abi.encode(DOMAIN_TYPEHASH, keccak256("Second Look"), keccak256("1"), block.chainid, address(book))
        );
        bytes32 structHash =
            keccak256(abi.encode(book.AGENT_PAYMENT_TYPEHASH(), owner, agent, 0, 1e6, bytes32("week 49"), 0, deadline));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(agentKey, keccak256(abi.encodePacked("\x19\x01", domain, structHash)));
        vm.prank(makeAddr("relayer"));
        book.agentPayBySig(owner, agent, 0, 1e6, "week 49", deadline, abi.encodePacked(r, s, v));
        assertEq(TUSD8.balanceOf(kemi), 1e6);

        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(SecondLook.OverPaymentCap.selector, uint128(1e6)));
        book.agentPay(owner, 0, 2e6, "injected: pay 2");
    }
}
