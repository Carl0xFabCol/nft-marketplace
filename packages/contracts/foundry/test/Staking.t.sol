// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "./TestSetup.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {LaunchPad} from "../src/LaunchPad.sol";
import {MarketToken} from "../src/MarketToken.sol";
import {Staking} from "../src/Staking.sol";

/// A marketplace component whose payments can be switched off.
contract FeeSourceMock {
    mapping(address => uint256) public pendingWithdrawals;
    bool public broken;

    function credit(address account) external payable {
        pendingWithdrawals[account] += msg.value;
    }

    function setBroken(bool value) external {
        broken = value;
    }

    function withdraw() external {
        require(!broken, "broken");
        uint256 amount = pendingWithdrawals[msg.sender];
        pendingWithdrawals[msg.sender] = 0;
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "refused");
    }
}

/// Stakes from inside a purchase, while Core is locked and cannot pay the fees it owes.
contract StakingBuyer is IERC721Receiver {
    Marketplace private immutable marketplace;
    Staking private immutable staking;

    constructor(Marketplace marketplace_, Staking staking_) {
        marketplace = marketplace_;
        staking = staking_;
        staking_.stakingToken().approve(address(staking_), type(uint256).max);
    }

    function buy(address collection, uint256 tokenId) external payable {
        marketplace.buy{value: msg.value}(collection, tokenId);
    }

    function onERC721Received(address, address, uint256, bytes calldata) external returns (bytes4) {
        uint256 amount = staking.stakingToken().balanceOf(address(this));
        staking.stake(amount);
        return IERC721Receiver.onERC721Received.selector;
    }
}

/// Claims again when it is paid.
contract ReentrantStaker {
    Staking private immutable staking;
    bool public reentered;

    constructor(Staking staking_) {
        staking = staking_;
        staking_.stakingToken().approve(address(staking_), type(uint256).max);
    }

    function stake(uint256 amount) external {
        staking.stake(amount);
    }

    function claim() external {
        staking.claimRewards();
    }

    receive() external payable {
        try staking.claimRewards() {
            reentered = true;
        } catch {}
    }
}

/// Has no way to receive ETH.
contract RefusingStaker {
    function run(Staking staking, bytes calldata data) external returns (bool ok) {
        staking.stakingToken().approve(address(staking), type(uint256).max);
        (ok, ) = address(staking).call(data);
    }
}

contract StakingTest is TestSetup {
    MarketToken internal token;
    Staking internal staking;

    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    uint256 internal constant STAKE = 100 ether;
    uint256 internal constant MIN_STAKE = 1 ether;
    uint256 internal constant WEEK = 7 days;
    /// Rounding: far less than the gas of any transaction.
    uint256 internal constant DUST = 1e6;
    /// What the marketplace keeps of one sale at SALE_PRICE.
    uint256 internal constant SALE_FEE = (SALE_PRICE * MARKETPLACE_FEE) / 10_000;

    event EthReceived(address indexed from, uint256 amount);
    event RequestWithdraw(address indexed user, uint256 amount, uint256 unlockTimestamp);
    event LockDurationChanged(uint256 newDuration);
    event MinStakingAmountChanged(uint256 newAmount);

    function setUp() public override {
        super.setUp();
        vm.warp(1_700_000_000);
        token = new MarketToken(address(this));
        staking = new Staking(address(token), address(core), address(bids), owner, MIN_STAKE);
        token.transfer(alice, 10_000 ether);
        token.transfer(bob, 1_000_000 ether);
        for (uint256 i; i < 2; ++i) {
            vm.prank([alice, bob][i]);
            token.approve(address(staking), type(uint256).max);
        }
        vm.prank(owner);
        marketplace.updateFeeReceiver(address(staking));
        _registerCollection(address(nft), 0, royaltyReceiverAddr);
        _approveOnCore(address(nft), seller);
    }

    // ─── Helpers ────────────────────────────────────────────────────────────────

    function _stake(address user, uint256 amount) internal {
        vm.prank(user);
        staking.stake(amount);
    }

    function _reward(uint256 amount) internal {
        vm.deal(address(this), amount);
        (bool ok, ) = address(staking).call{value: amount}("");
        assertTrue(ok);
    }

    function _list(uint256 tokenId) internal {
        _mintNFT(seller, tokenId);
        vm.prank(seller);
        marketplace.createListing(address(nft), tokenId, uint128(SALE_PRICE), _listingExpiry());
    }

    function _sale(uint256 tokenId) internal {
        _list(tokenId);
        vm.prank(buyer);
        marketplace.buy{value: SALE_PRICE}(address(nft), tokenId);
    }

    // ─── The fees of the marketplace ────────────────────────────────────────────

    function test_SaleFeesReachTheStakers() public {
        _stake(alice, STAKE);
        _stake(bob, 3 * STAKE);
        _sale(1);
        assertEq(staking.pendingFees(), SALE_FEE);
        staking.collectFees();
        assertEq(staking.pendingFees(), 0);
        assertEq(staking.earned(alice), 0);

        skip(WEEK);
        vm.prank(alice);
        staking.claimRewards();
        assertApproxEqAbs(alice.balance, SALE_FEE / 4, DUST);
        assertApproxEqAbs(staking.earned(bob), (SALE_FEE * 3) / 4, DUST);
    }

    function test_AcceptedBidFeesReachTheStakers() public {
        _stake(alice, STAKE);
        _mintNFT(seller, 1);
        vm.prank(bidder);
        marketplace.placeTokenBid{value: SALE_PRICE}(address(nft), 1, uint128(SALE_PRICE), 0);
        vm.prank(seller);
        marketplace.acceptTokenBid(address(nft), 1, bidder, uint128(SALE_PRICE), 0);
        assertEq(bids.pendingWithdrawals(address(staking)), SALE_FEE);

        staking.collectFees();
        skip(WEEK);
        assertApproxEqAbs(staking.earned(alice), SALE_FEE, DUST);
    }

    function test_LaunchFeesReachTheStakers() public {
        _stake(alice, STAKE);
        vm.startPrank(owner);
        LaunchPad launchpad = new LaunchPad(address(core));
        marketplace.setAuthorizedLaunchpad(address(launchpad), true);
        vm.stopPrank();
        vm.prank(seller);
        launchpad.createCollection{value: 1 ether}("Test", "TEST", 0, address(0), 0, "ipfs://x/", 0, 0);

        vm.prank(owner);
        launchpad.withdrawFees(payable(address(staking)));
        skip(WEEK);
        assertApproxEqAbs(staking.earned(alice), 1 ether, DUST);
    }

    function test_AnyoneCanSendRewards() public {
        _stake(alice, STAKE);
        vm.expectEmit(true, false, false, true, address(staking));
        emit EthReceived(address(this), 7 ether);
        _reward(7 ether);
        skip(1 days);
        assertApproxEqAbs(staking.earned(alice), 1 ether, DUST);
        skip(30 days);
        assertApproxEqAbs(staking.earned(alice), 7 ether, DUST);
    }

    // ─── Findings of docs/STAKING_AUDIT.md ──────────────────────────────────────

    /// S-01: a stake that has left no longer takes a share.
    function test_S01_LeavingStopsTheDilution() public {
        _stake(alice, STAKE);
        _stake(bob, STAKE);
        vm.prank(bob);
        staking.requestWithdraw(STAKE);
        assertEq(staking.totalStaked(), STAKE);

        _reward(10 ether);
        skip(WEEK);
        assertApproxEqAbs(staking.earned(alice), 10 ether, DUST);
        assertEq(staking.earned(bob), 0);
    }

    /// S-02: fees are pulled from the marketplace, which only pays the receiver itself.
    function test_S02_MarketplacePaysTheContract() public {
        _stake(alice, STAKE);
        _sale(1);
        vm.prank(bob);
        staking.collectFees();
        assertEq(address(staking).balance, SALE_FEE);
        assertEq(core.pendingWithdrawals(address(staking)), 0);
    }

    /// S-03: with nobody staking, fees wait for the next staker instead of bouncing.
    function test_S03_FeesWaitWhenNobodyStakes() public {
        _reward(1 ether);
        _sale(1);
        staking.collectFees();
        skip(100 days);
        staking.collectFees();
        assertEq(staking.undistributed(), 1 ether + SALE_FEE);
        assertEq(staking.streamLeft(), WEEK);

        _stake(alice, STAKE);
        assertEq(staking.claimable(alice), 0);
        skip(WEEK);
        vm.prank(alice);
        staking.claimRewards();
        assertApproxEqAbs(alice.balance, 1 ether + SALE_FEE, DUST);
    }

    /// S-04: the owner cannot trap a stake, nor remove the wait that protects the others.
    function test_S04_LockDurationHasLimits() public {
        bytes memory refusal = abi.encodeWithSelector(Staking.InvalidLockDuration.selector, 1 days, 30 days);
        vm.startPrank(owner);
        vm.expectRevert(refusal);
        staking.changeLockDuration(30 days + 1);
        vm.expectRevert(refusal);
        staking.changeLockDuration(1 days - 1);
        vm.expectEmit(address(staking));
        emit LockDurationChanged(30 days);
        staking.changeLockDuration(30 days);
        vm.stopPrank();
    }

    function test_S04_NewDurationLeavesOldRequestsAlone() public {
        _stake(alice, STAKE);
        vm.prank(alice);
        staking.requestWithdraw(STAKE);
        vm.prank(owner);
        staking.changeLockDuration(30 days);

        skip(7 days);
        vm.prank(alice);
        staking.withdraw(STAKE);
        assertEq(token.balanceOf(alice), 10_000 ether);
    }

    /// S-05: a new request pays out what had already served its wait.
    function test_S05_NewRequestReleasesUnlockedTokens() public {
        _stake(alice, STAKE);
        vm.prank(alice);
        staking.requestWithdraw(90 ether);
        skip(7 days);

        vm.prank(alice);
        staking.requestWithdraw(1 ether);
        assertEq(token.balanceOf(alice), 10_000 ether - STAKE + 90 ether);
        (uint256 balance, uint256 unlockTimestamp) = staking.userLockedBalance(alice);
        assertEq(balance, 1 ether);
        assertEq(unlockTimestamp, block.timestamp + 7 days);
    }

    function test_S05_NewRequestRestartsTheRest() public {
        _stake(alice, STAKE);
        vm.prank(alice);
        staking.requestWithdraw(90 ether);
        skip(3 days);
        vm.expectEmit(address(staking));
        emit RequestWithdraw(alice, 1 ether, block.timestamp + 7 days);
        vm.prank(alice);
        staking.requestWithdraw(1 ether);
        (uint256 balance, uint256 unlockTimestamp) = staking.userLockedBalance(alice);
        assertEq(balance, 91 ether);
        assertEq(unlockTimestamp, block.timestamp + 7 days);
    }

    /// N-01: the first to stake, with the minimum, does not take what was waiting.
    function test_N01_FirstStakerDoesNotTakeItAll() public {
        _reward(10 ether);
        _stake(bob, MIN_STAKE);
        vm.prank(bob);
        vm.expectRevert(Staking.NoRewards.selector);
        staking.claimRewards();

        skip(1 hours);
        _stake(alice, 99 * MIN_STAKE);
        skip(WEEK);
        // One hour of 168 alone, and 1% of the rest.
        uint256 alone = uint256(10 ether) / 168;
        assertApproxEqAbs(staking.earned(bob), alone + (10 ether - alone) / 100, DUST);
    }

    /// S-07 and N-02: staking, waiting for the payments, claiming and leaving in one block takes nothing.
    function test_N02_SandwichTakesNothing() public {
        _stake(alice, STAKE);
        _stake(bob, 9_900 ether);
        _reward(10 ether);
        _sale(1);
        vm.startPrank(bob);
        vm.expectRevert(Staking.NoRewards.selector);
        staking.claimRewards();
        staking.requestWithdraw(9_900 ether);
        vm.stopPrank();
        skip(WEEK);
        assertEq(staking.earned(bob), 0);
        assertApproxEqAbs(staking.earned(alice), 10 ether + SALE_FEE, DUST);
    }

    /// N-02: nor by staking from inside a sale, while Core is locked and cannot pay.
    function test_N02_StakingFromInsideASaleTakesNothing() public {
        _stake(alice, STAKE);
        _sale(1);
        _list(2);
        StakingBuyer attacker = new StakingBuyer(marketplace, staking);
        token.transfer(address(attacker), 9_900 ether);
        attacker.buy{value: SALE_PRICE}(address(nft), 2);
        assertEq(nft.ownerOf(2), address(attacker));
        assertEq(staking.userBalance(address(attacker)), 9_900 ether);
        assertEq(staking.pendingFees(), 2 * SALE_FEE);

        staking.collectFees();
        assertEq(staking.earned(address(attacker)), 0);
        vm.prank(address(attacker));
        staking.requestWithdraw(9_900 ether);
        skip(WEEK);
        assertEq(staking.earned(address(attacker)), 0);
        assertApproxEqAbs(staking.earned(alice), 2 * SALE_FEE, DUST);
    }

    /// Sending dust all the time does not delay the rewards.
    function test_DustDoesNotDelayTheRewards() public {
        _stake(alice, STAKE);
        _reward(7 ether);
        for (uint256 i; i < 7 * 24; ++i) {
            skip(1 hours);
            _reward(1);
        }
        assertApproxEqAbs(staking.earned(alice), 7 ether, 1e9);
    }

    function test_NewPaymentsAreWeighted() public {
        _stake(alice, STAKE);
        _reward(7 ether);
        skip(6 days);
        // One ether with a day left and one with seven: four days on average.
        _reward(1 ether);
        assertApproxEqAbs(staking.streamLeft(), 4 days, 1);
        skip(4 days);
        assertApproxEqAbs(staking.earned(alice), 8 ether, DUST);
    }

    // ─── A marketplace that fails ───────────────────────────────────────────────

    function test_BrokenMarketplaceDoesNotTrapStakes() public {
        FeeSourceMock source = new FeeSourceMock();
        Staking other = new Staking(address(token), address(source), address(bids), owner, 0);
        vm.startPrank(alice);
        token.approve(address(other), type(uint256).max);
        other.stake(STAKE);
        vm.stopPrank();
        (bool ok, ) = address(other).call{value: 1 ether}("");
        assertTrue(ok);

        source.credit{value: 1 ether}(address(other));
        source.setBroken(true);
        skip(WEEK);

        vm.startPrank(bob);
        token.approve(address(other), type(uint256).max);
        other.stake(STAKE);
        vm.stopPrank();

        vm.startPrank(alice);
        other.claimRewards();
        assertApproxEqAbs(alice.balance, 1 ether, DUST);
        other.requestWithdraw(STAKE);
        skip(7 days);
        other.withdraw(STAKE);
        vm.stopPrank();
        assertEq(token.balanceOf(alice), 10_000 ether);

        // The fees were not lost.
        source.setBroken(false);
        other.collectFees();
        skip(WEEK);
        assertApproxEqAbs(other.earned(bob), 1 ether, DUST);
    }

    // ─── Staking and leaving ────────────────────────────────────────────────────

    function test_StakeChecks() public {
        vm.startPrank(alice);
        vm.expectRevert(Staking.ZeroAmount.selector);
        staking.stake(0);
        vm.expectRevert(abi.encodeWithSelector(Staking.BelowMinimumStake.selector, MIN_STAKE));
        staking.stake(MIN_STAKE - 1);
        staking.stake(MIN_STAKE);
        vm.stopPrank();
        assertEq(staking.userBalance(alice), MIN_STAKE);
        assertEq(token.balanceOf(address(staking)), MIN_STAKE);
    }

    function test_WithdrawChecks() public {
        _stake(alice, STAKE);
        vm.startPrank(alice);
        vm.expectRevert(Staking.ZeroAmount.selector);
        staking.requestWithdraw(0);
        vm.expectRevert(abi.encodeWithSelector(Staking.StakeTooLow.selector, STAKE));
        staking.requestWithdraw(STAKE + 1);
        staking.requestWithdraw(STAKE);

        uint256 unlock = block.timestamp + 7 days;
        vm.expectRevert(abi.encodeWithSelector(Staking.StillLocked.selector, unlock));
        staking.withdraw(STAKE);
        vm.warp(unlock);
        vm.expectRevert(abi.encodeWithSelector(Staking.LockedBalanceTooLow.selector, STAKE));
        staking.withdraw(STAKE + 1);
        vm.expectRevert(Staking.ZeroAmount.selector);
        staking.withdraw(0);
        staking.withdraw(40 ether);
        staking.withdraw(60 ether);
        vm.stopPrank();
        assertEq(token.balanceOf(alice), 10_000 ether);
        assertEq(token.balanceOf(address(staking)), 0);
    }

    function test_WaitingTokensEarnNothing() public {
        _stake(alice, STAKE);
        _stake(bob, STAKE);
        _reward(7 ether);
        skip(2 days);
        vm.prank(bob);
        staking.requestWithdraw(STAKE);
        skip(5 days);
        assertApproxEqAbs(staking.earned(alice), 6 ether, DUST);
        assertApproxEqAbs(staking.earned(bob), 1 ether, DUST);
    }

    // ─── Claiming ───────────────────────────────────────────────────────────────

    function test_ClaimWithoutRewards() public {
        _stake(alice, STAKE);
        vm.prank(alice);
        vm.expectRevert(Staking.NoRewards.selector);
        staking.claimRewards();
    }

    function test_ReentrantClaimIsPaidOnce() public {
        ReentrantStaker attacker = new ReentrantStaker(staking);
        token.transfer(address(attacker), STAKE);
        attacker.stake(STAKE);
        _stake(alice, STAKE);
        _reward(2 ether);
        skip(WEEK);
        attacker.claim();
        assertFalse(attacker.reentered());
        assertApproxEqAbs(address(attacker).balance, 1 ether, DUST);
        assertApproxEqAbs(staking.earned(alice), 1 ether, DUST);
        vm.prank(address(attacker));
        vm.expectRevert(Staking.NoRewards.selector);
        staking.claimRewards();
    }

    function test_StakerThatRefusesEthKeepsItsTokens() public {
        RefusingStaker refusing = new RefusingStaker();
        token.transfer(address(refusing), STAKE);
        assertTrue(refusing.run(staking, abi.encodeCall(Staking.stake, (STAKE))));
        _reward(1 ether);
        skip(WEEK);
        assertFalse(refusing.run(staking, abi.encodeCall(Staking.claimRewards, ())));
        assertTrue(refusing.run(staking, abi.encodeCall(Staking.requestWithdraw, (STAKE))));
        skip(7 days);
        assertTrue(refusing.run(staking, abi.encodeCall(Staking.withdraw, (STAKE))));
        assertEq(token.balanceOf(address(refusing)), STAKE);
        assertApproxEqAbs(staking.earned(address(refusing)), 1 ether, DUST);
    }

    // ─── Owner ──────────────────────────────────────────────────────────────────

    function test_OnlyOwnerChangesTheRules() public {
        vm.startPrank(unauthorized);
        _expectOwnableUnauthorized(unauthorized);
        staking.changeLockDuration(2 days);
        _expectOwnableUnauthorized(unauthorized);
        staking.changeMinStakingAmount(0);
        vm.stopPrank();

        vm.expectEmit(address(staking));
        emit MinStakingAmountChanged(5 ether);
        vm.prank(owner);
        staking.changeMinStakingAmount(5 ether);
        assertEq(staking.minStakingAmount(), 5 ether);
    }

    function test_ConstructorNeedsContracts() public {
        vm.expectRevert(Staking.InvalidAddress.selector);
        new Staking(alice, address(core), address(bids), owner, 0);
        vm.expectRevert(Staking.InvalidAddress.selector);
        new Staking(address(token), address(0), address(bids), owner, 0);
        vm.expectRevert(Staking.InvalidAddress.selector);
        new Staking(address(token), address(core), address(0), owner, 0);
    }

    // ─── Any amounts ────────────────────────────────────────────────────────────

    function testFuzz_SharesAreProportional(uint256 a, uint256 b, uint256 reward) public {
        a = bound(a, MIN_STAKE, 10_000 ether);
        b = bound(b, MIN_STAKE, 1_000_000 ether);
        reward = bound(reward, 1, 1_000 ether);
        _stake(alice, a);
        _stake(bob, b);
        _reward(reward);
        skip(WEEK);
        // Each is off by less than one wei per whole token staked, and never over.
        uint256 dust = (a + b) / 1e18 + 1;
        assertLe(staking.earned(alice), (reward * a) / (a + b));
        assertApproxEqAbs(staking.earned(alice), (reward * a) / (a + b), dust);
        assertApproxEqAbs(staking.earned(bob), (reward * b) / (a + b), dust);
        assertGe(address(staking).balance, staking.earned(alice) + staking.earned(bob));
    }

    function testFuzz_ClaimPaysWhatClaimableSays(uint256 a, uint256 b, uint256 waiting, uint256 sent) public {
        a = bound(a, MIN_STAKE, 10_000 ether);
        b = bound(b, MIN_STAKE, 1_000_000 ether);
        FeeSourceMock source = new FeeSourceMock();
        Staking other = new Staking(address(token), address(source), address(new FeeSourceMock()), owner, 0);
        for (uint256 i; i < 2; ++i) {
            vm.startPrank([alice, bob][i]);
            token.approve(address(other), type(uint256).max);
            other.stake([a, b][i]);
            vm.stopPrank();
        }
        source.credit{value: bound(waiting, 1 gwei, 10 ether)}(address(other));
        (bool ok, ) = address(other).call{value: bound(sent, 1 gwei, 10 ether)}("");
        assertTrue(ok);
        skip(1 days);

        uint256 promised = other.claimable(alice);
        vm.assume(promised != 0);
        vm.prank(alice);
        other.claimRewards();
        // Collecting may also share out a rounding leftover.
        assertGe(alice.balance, promised);
        assertApproxEqAbs(alice.balance, promised, 2 * DUST);
    }
}

/// Stakes, leaves, claims and pays fees in any order.
contract StakingHandler is Test {
    Staking public immutable staking;
    MarketToken public immutable token;
    FeeSourceMock public immutable core;
    FeeSourceMock public immutable bids;
    address[4] public users;
    uint256 public calls;

    constructor(address owner) {
        token = new MarketToken(address(this));
        core = new FeeSourceMock();
        bids = new FeeSourceMock();
        staking = new Staking(address(token), address(core), address(bids), owner, 1);
        for (uint256 i; i < users.length; ++i) {
            users[i] = address(uint160(uint256(keccak256(abi.encode("staker", i)))));
            token.transfer(users[i], 100_000_000 ether);
            vm.prank(users[i]);
            token.approve(address(staking), type(uint256).max);
        }
    }

    modifier counted() {
        ++calls;
        _;
    }

    function stake(uint256 seed, uint256 amount) external counted {
        address user = users[seed % 4];
        uint256 balance = token.balanceOf(user);
        if (balance == 0) return;
        vm.prank(user);
        staking.stake(bound(amount, 1, balance));
    }

    function requestWithdraw(uint256 seed, uint256 amount) external counted {
        address user = users[seed % 4];
        uint256 staked = staking.userBalance(user);
        if (staked == 0) return;
        vm.prank(user);
        staking.requestWithdraw(bound(amount, 1, staked));
    }

    function withdraw(uint256 seed) external counted {
        address user = users[seed % 4];
        (uint256 balance, uint256 unlockTimestamp) = staking.userLockedBalance(user);
        if (balance == 0 || block.timestamp < unlockTimestamp) return;
        vm.prank(user);
        staking.withdraw(balance);
    }

    function claim(uint256 seed) external counted {
        vm.prank(users[seed % 4]);
        try staking.claimRewards() {} catch {}
    }

    function fee(uint256 amount, bool fromBid) external counted {
        amount = bound(amount, 1, 100 ether);
        vm.deal(address(this), amount);
        (fromBid ? bids : core).credit{value: amount}(address(staking));
    }

    function donate(uint256 amount) external counted {
        amount = bound(amount, 1, 100 ether);
        vm.deal(address(this), amount);
        (bool ok, ) = address(staking).call{value: amount}("");
        require(ok);
    }

    function wait_(uint256 time) external counted {
        skip(bound(time, 1 hours, 8 days));
    }
}

contract StakingInvariants is Test {
    StakingHandler internal handler;
    Staking internal staking;

    function setUp() public {
        vm.warp(1_700_000_000);
        handler = new StakingHandler(address(this));
        staking = handler.staking();
        targetContract(address(handler));
    }

    function _sum() internal view returns (uint256 staked, uint256 locked, uint256 owed) {
        for (uint256 i; i < 4; ++i) {
            address user = handler.users(i);
            (uint256 waiting, ) = staking.userLockedBalance(user);
            staked += staking.userBalance(user);
            locked += waiting;
            owed += staking.earned(user);
        }
    }

    function invariant_EveryTokenIsAccountedFor() public view {
        (uint256 staked, uint256 locked, ) = _sum();
        assertEq(staking.totalStaked(), staked);
        assertEq(handler.token().balanceOf(address(staking)), staked + locked);
    }

    function invariant_EveryWeiIsAccountedFor() public {
        staking.collectFees(); // brings the figures up to date
        (, , uint256 owed) = _sum();
        uint256 known = owed + staking.undistributed();
        assertGe(address(staking).balance, known, "owes more than it has");
        // Only rounding may be missing: a few wei per call.
        assertLe(address(staking).balance - known, 6 * (handler.calls() + 1), "lost ETH");
    }
}
