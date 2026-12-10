// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "forge-std/Test.sol";
import {Faucet} from "../src/Faucet.sol";

/// Claims again from its receive hook, to prove the cooldown blocks re-entry.
contract ReentrantClaimer {
    Faucet internal immutable faucet;
    bool public reentryReverted;

    constructor(Faucet faucet_) {
        faucet = faucet_;
    }

    function claim() external {
        faucet.claim();
    }

    receive() external payable {
        try faucet.claim() {
            reentryReverted = false;
        } catch {
            reentryReverted = true;
        }
    }
}

contract RejectingClaimer {
    function claim(Faucet faucet) external {
        faucet.claim();
    }
}

contract FaucetTest is Test {
    Faucet internal faucet;
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal donor = makeAddr("donor");

    event Funded(address indexed from, uint256 amount);
    event Claimed(address indexed to, uint256 amount, uint256 nextClaimAt);

    function setUp() public {
        vm.warp(1_700_000_000);
        faucet = new Faucet();
        vm.deal(donor, 100 ether);
    }

    function _fund(uint256 amount) internal {
        vm.prank(donor);
        (bool ok, ) = address(faucet).call{value: amount}("");
        assertTrue(ok);
    }

    function test_AnyoneCanFund() public {
        vm.expectEmit(true, false, false, true);
        emit Funded(donor, 1 ether);
        _fund(1 ether);
        assertEq(address(faucet).balance, 1 ether);
    }

    function test_Claim_PaysAmountAndRecords() public {
        _fund(1 ether);
        vm.expectEmit(true, false, false, true);
        emit Claimed(alice, 0.1 ether, block.timestamp + 7 days);
        vm.prank(alice);
        faucet.claim();

        assertEq(alice.balance, 0.1 ether);
        assertEq(address(faucet).balance, 0.9 ether);
        assertEq(faucet.lastClaimAt(alice), block.timestamp);
        assertEq(faucet.nextClaimAt(alice), block.timestamp + 7 days);
        assertEq(faucet.totalClaimed(alice), 0.1 ether);
    }

    function test_Claim_RevertsWithinAWeek() public {
        _fund(1 ether);
        vm.prank(alice);
        faucet.claim();

        uint256 next = block.timestamp + 7 days;
        vm.warp(next - 1);
        vm.expectRevert(abi.encodeWithSelector(Faucet.ClaimTooSoon.selector, next));
        vm.prank(alice);
        faucet.claim();
        assertFalse(faucet.canClaim(alice));
    }

    function test_Claim_AllowedAgainAfterAWeek() public {
        _fund(1 ether);
        vm.prank(alice);
        faucet.claim();

        vm.warp(block.timestamp + 7 days);
        assertTrue(faucet.canClaim(alice));
        vm.prank(alice);
        faucet.claim();
        assertEq(alice.balance, 0.2 ether);
        assertEq(faucet.totalClaimed(alice), 0.2 ether);
    }

    function test_Claim_IsPerWallet() public {
        _fund(1 ether);
        vm.prank(alice);
        faucet.claim();
        vm.prank(bob);
        faucet.claim();
        assertEq(bob.balance, 0.1 ether);
    }

    function test_Claim_RevertsWhenEmpty() public {
        _fund(0.05 ether);
        assertFalse(faucet.canClaim(alice));
        vm.expectRevert(abi.encodeWithSelector(Faucet.FaucetEmpty.selector, 0.05 ether));
        vm.prank(alice);
        faucet.claim();
        // A failed claim does not start the cooldown.
        assertEq(faucet.nextClaimAt(alice), 0);
    }

    function test_Claim_ReentryBlockedByCooldown() public {
        _fund(1 ether);
        ReentrantClaimer attacker = new ReentrantClaimer(faucet);
        attacker.claim();
        assertTrue(attacker.reentryReverted());
        assertEq(address(attacker).balance, 0.1 ether);
        assertEq(address(faucet).balance, 0.9 ether);
    }

    function test_Claim_RevertsWhenReceiverRejects() public {
        _fund(1 ether);
        RejectingClaimer claimer = new RejectingClaimer();
        vm.expectRevert(Faucet.TransferFailed.selector);
        claimer.claim(faucet);
        assertEq(faucet.nextClaimAt(address(claimer)), 0);
    }

    function testFuzz_ClaimCadence(uint32 wait) public {
        _fund(1 ether);
        vm.prank(alice);
        faucet.claim();
        vm.warp(block.timestamp + wait);
        vm.prank(alice);
        if (wait < 7 days) {
            vm.expectRevert();
            faucet.claim();
        } else {
            faucet.claim();
            assertEq(alice.balance, 0.2 ether);
        }
    }
}
