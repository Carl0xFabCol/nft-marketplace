// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockNFT} from "../MockNFT.t.sol";
import {
    ISeaport,
    IWrappedNative,
    ItemType,
    OrderType,
    OfferItem,
    ConsiderationItem,
    OrderParameters,
    OrderComponents,
    Order
} from "./SeaportTypes.sol";

/**
 * @notice Fork tests against the canonical Seaport 1.6 on Elysium mainnet.
 *
 * @dev Skipped unless ELYSIUM_RPC_URL is set, so the default `forge test`
 *      stays offline. Run them with:
 *
 *        ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-path 'test/fork/*'
 *
 *      Optional ELYSIUM_FORK_BLOCK pins the fork for reproducible runs.
 *      The addresses asserted here are the ones in packages/shared/src/seaport.ts.
 */
contract SeaportElysiumForkTest is Test {
    uint256 internal constant ELYSIUM_MAINNET_CHAIN_ID = 99901;
    ISeaport internal constant SEAPORT = ISeaport(0x0000000000000068F116a894984e2DB1123eB395);
    address internal constant CONDUIT_CONTROLLER = 0x00000000F9490004C11Cef243f5400493c00Ad63;
    IWrappedNative internal constant WHYPE = IWrappedNative(0xbA876237B0F021A6c6D852d6c26E107997cC5E81);
    bytes32 internal constant NO_CONDUIT = bytes32(0);

    /// @dev 1 % marketplace fee (S2 decision: 1 % initial, configurable off-chain).
    uint256 internal constant FEE_BPS = 100;
    uint256 internal constant BPS = 10_000;

    uint256 internal sellerKey = 0xA11CE;
    uint256 internal buyerKey = 0xB0B;
    address internal seller;
    address internal buyer;
    address payable internal feeReceiver = payable(makeAddr("hypermarketSafe"));

    MockNFT internal nft;
    bytes32 internal domainSeparator;

    function setUp() public {
        string memory rpc = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true, "ELYSIUM_RPC_URL not set");
            return;
        }
        uint256 forkBlock = vm.envOr("ELYSIUM_FORK_BLOCK", uint256(0));
        if (forkBlock == 0) vm.createSelectFork(rpc);
        else vm.createSelectFork(rpc, forkBlock);

        seller = vm.addr(sellerKey);
        buyer = vm.addr(buyerKey);
        vm.deal(seller, 10 ether);
        vm.deal(buyer, 10 ether);

        nft = new MockNFT();
        nft.mint(seller, 1);
        vm.prank(seller);
        nft.setApprovalForAll(address(SEAPORT), true);

        (, domainSeparator,) = SEAPORT.information();
    }

    // ─── Deployment facts ───────────────────────────────────────────────────

    function test_ForkIsElysiumMainnet() public view {
        assertEq(block.chainid, ELYSIUM_MAINNET_CHAIN_ID);
    }

    function test_SeaportIsCanonical16() public view {
        (string memory version,, address conduitController) = SEAPORT.information();
        assertEq(version, "1.6");
        assertEq(conduitController, CONDUIT_CONTROLLER);
        assertEq(SEAPORT.name(), "Seaport");
    }

    function test_WhypeWrapsAndUnwraps() public {
        assertEq(WHYPE.symbol(), "WHYPE");
        vm.startPrank(buyer);
        WHYPE.deposit{value: 1 ether}();
        assertEq(WHYPE.balanceOf(buyer), 1 ether);
        WHYPE.withdraw(1 ether);
        vm.stopPrank();
        assertEq(WHYPE.balanceOf(buyer), 0);
    }

    // ─── Listing: seller signs, buyer pays in native HYPE ───────────────────

    function test_BuyListingPaysSellerAndFeeExactly() public {
        uint256 price = 1.234567890123456789 ether;
        uint256 fee = (price * FEE_BPS) / BPS;
        Order memory order = _signedListing(1, price, fee);

        uint256 sellerBefore = seller.balance;
        uint256 feeBefore = feeReceiver.balance;
        uint256 buyerBefore = buyer.balance;

        vm.prank(buyer);
        assertTrue(SEAPORT.fulfillOrder{value: price}(order, NO_CONDUIT));

        assertEq(nft.ownerOf(1), buyer);
        assertEq(seller.balance - sellerBefore, price - fee);
        assertEq(feeReceiver.balance - feeBefore, fee);
        assertEq(buyerBefore - buyer.balance, price);
    }

    function test_CancelledListingCannotBeFilled() public {
        uint256 price = 1 ether;
        uint256 fee = (price * FEE_BPS) / BPS;
        OrderComponents memory components = _listingComponents(1, price, fee);
        Order memory order = _sign(components, sellerKey);

        OrderComponents[] memory toCancel = new OrderComponents[](1);
        toCancel[0] = components;
        vm.prank(seller);
        SEAPORT.cancel(toCancel);

        (, bool isCancelled,,) = SEAPORT.getOrderStatus(SEAPORT.getOrderHash(components));
        assertTrue(isCancelled);

        vm.prank(buyer);
        vm.expectRevert();
        SEAPORT.fulfillOrder{value: price}(order, NO_CONDUIT);
        assertEq(nft.ownerOf(1), seller);
    }

    function test_IncrementCounterInvalidatesEveryOpenListing() public {
        uint256 price = 1 ether;
        Order memory order = _signedListing(1, price, (price * FEE_BPS) / BPS);

        vm.prank(seller);
        SEAPORT.incrementCounter();

        vm.prank(buyer);
        vm.expectRevert();
        SEAPORT.fulfillOrder{value: price}(order, NO_CONDUIT);
    }

    function test_ListingFailsAfterTokenLeavesSeller() public {
        uint256 price = 1 ether;
        Order memory order = _signedListing(1, price, (price * FEE_BPS) / BPS);

        vm.prank(seller);
        nft.transferFrom(seller, makeAddr("otherWallet"), 1);

        vm.prank(buyer);
        vm.expectRevert();
        SEAPORT.fulfillOrder{value: price}(order, NO_CONDUIT);
    }

    // ─── Offer: buyer signs a WHYPE offer, seller accepts ───────────────────

    function test_AcceptWhypeOfferPaysSellerAndFeeExactly() public {
        uint256 price = 2 ether;
        uint256 fee = (price * FEE_BPS) / BPS;

        vm.startPrank(buyer);
        WHYPE.deposit{value: price}();
        WHYPE.approve(address(SEAPORT), type(uint256).max);
        vm.stopPrank();

        // The fulfiller (seller) receives the WHYPE offer and pays the fee out of it.
        vm.prank(seller);
        WHYPE.approve(address(SEAPORT), type(uint256).max);

        OfferItem[] memory offer = new OfferItem[](1);
        offer[0] = OfferItem(ItemType.ERC20, address(WHYPE), 0, price, price);

        ConsiderationItem[] memory consideration = new ConsiderationItem[](2);
        consideration[0] = ConsiderationItem(ItemType.ERC721, address(nft), 1, 1, 1, payable(buyer));
        consideration[1] = ConsiderationItem(ItemType.ERC20, address(WHYPE), 0, fee, fee, feeReceiver);

        Order memory order = _sign(_components(buyer, offer, consideration), buyerKey);

        vm.prank(seller);
        assertTrue(SEAPORT.fulfillOrder(order, NO_CONDUIT));

        assertEq(nft.ownerOf(1), buyer);
        assertEq(WHYPE.balanceOf(seller), price - fee);
        assertEq(WHYPE.balanceOf(feeReceiver), fee);
        assertEq(WHYPE.balanceOf(buyer), 0);
    }

    // ─── Helpers ────────────────────────────────────────────────────────────

    function _signedListing(uint256 tokenId, uint256 price, uint256 fee) internal view returns (Order memory) {
        return _sign(_listingComponents(tokenId, price, fee), sellerKey);
    }

    function _listingComponents(uint256 tokenId, uint256 price, uint256 fee)
        internal
        view
        returns (OrderComponents memory)
    {
        OfferItem[] memory offer = new OfferItem[](1);
        offer[0] = OfferItem(ItemType.ERC721, address(nft), tokenId, 1, 1);

        ConsiderationItem[] memory consideration = new ConsiderationItem[](2);
        consideration[0] = ConsiderationItem(ItemType.NATIVE, address(0), 0, price - fee, price - fee, payable(seller));
        consideration[1] = ConsiderationItem(ItemType.NATIVE, address(0), 0, fee, fee, feeReceiver);

        return _components(seller, offer, consideration);
    }

    function _components(address offerer, OfferItem[] memory offer, ConsiderationItem[] memory consideration)
        internal
        view
        returns (OrderComponents memory)
    {
        return OrderComponents({
            offerer: offerer,
            zone: address(0),
            offer: offer,
            consideration: consideration,
            orderType: OrderType.FULL_OPEN,
            startTime: block.timestamp,
            endTime: block.timestamp + 7 days,
            zoneHash: bytes32(0),
            salt: uint256(keccak256(abi.encode(offerer, block.timestamp))),
            conduitKey: NO_CONDUIT,
            counter: SEAPORT.getCounter(offerer)
        });
    }

    function _sign(OrderComponents memory c, uint256 key) internal view returns (Order memory) {
        bytes32 orderHash = SEAPORT.getOrderHash(c);
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSeparator, orderHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);

        OrderParameters memory p = OrderParameters({
            offerer: c.offerer,
            zone: c.zone,
            offer: c.offer,
            consideration: c.consideration,
            orderType: c.orderType,
            startTime: c.startTime,
            endTime: c.endTime,
            zoneHash: c.zoneHash,
            salt: c.salt,
            conduitKey: c.conduitKey,
            totalOriginalConsiderationItems: c.consideration.length
        });
        return Order({parameters: p, signature: abi.encodePacked(r, s, v)});
    }
}
