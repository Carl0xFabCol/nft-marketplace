// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {console} from "forge-std/console.sol";
import {DeploymentConfig} from "./DeploymentConfig.sol";
import {Hyperc} from "../src/MERC721.sol";
import {LaunchPad} from "../src/LaunchPad.sol";
import {Marketplace} from "../src/Marketplace.sol";

/**
 * @title CreateDemoCollection
 * @notice Creates the public demo collection through LaunchPad (FINAL_PLAN B4).
 *         Anyone can mint it for free, forever, up to MAX_SUPPLY, so a visitor
 *         with testnet ETH can walk mint -> list -> bid -> buy.
 *
 * LaunchPad.createCollection deploys the Hyperc and registers it in Core in the
 * same transaction, with the deployer as collection owner and royalty receiver.
 *
 * Addresses resolve fail-closed from deployments/<NETWORK>.json (or explicitly
 * with USE_ENV_ADDRESSES=true). Nothing is hard-coded.
 *
 * Re-running is safe: if the deployer already created a collection with the
 * demo symbol through this LaunchPad, it is verified and reused, never duplicated.
 *
 * Required environment:
 *   NETWORK, PRIVATE_KEY
 *   DEMO_BASE_URI           absolute base URI ending in "/"; tokenURI = base + id
 *                           (e.g. ipfs://<cid>/ or https://<web-domain>/demo-metadata/).
 *                           Its folder must cover ids 1..MAX_SUPPLY. The owner
 *                           can change it later with Hyperc.setBaseURI.
 *   CONFIRM_NEW_COLLECTION  must be true to create the collection
 *
 * Optional environment:
 *   MAX_LAUNCH_FEE          wei, default 0.01 ether. Refuses to pay a higher
 *                           LaunchPad.launchFee (its constructor default is 10 ether).
 *   USE_ENV_ADDRESSES       target explicit addresses instead of the record
 *
 * Broadcast needs --gas-estimate-multiplier 200 (F-1): registration in Core runs
 * a gas-bounded staticcall that forge's default gas limit does not cover.
 */
contract CreateDemoCollection is DeploymentConfig {
    string internal constant NAME = "Hypermarket Demo";
    string internal constant SYMBOL = "HMDEMO";
    uint16 internal constant ROYALTY_FEE = 500; // 5%
    /// @dev The demo metadata folder holds tokens 1..4600; no token may outrun it.
    uint256 internal constant MAX_SUPPLY = 4_600;
    uint256 internal constant MINT_PRICE = 0; // free: visitors pay gas only
    uint256 internal constant MINT_DURATION = 0; // never ends
    uint256 internal constant DEFAULT_MAX_LAUNCH_FEE = 0.01 ether;

    function run() external {
        NetworkConfig memory net = _validateNetwork();
        (uint256 privateKey, address deployer) = _deployer();

        Addresses memory addrs = _resolveValidatedAddresses(net);
        require(addrs.launchpad != address(0), "Resolved LAUNCHPAD is zero: this network has no LaunchPad");
        LaunchPad launchpad = LaunchPad(addrs.launchpad);
        Marketplace router = Marketplace(addrs.marketplace);

        string memory baseURI = _env("DEMO_BASE_URI");
        _requireBaseURI(baseURI);

        console.log("=================================");
        console.log("DEMO COLLECTION");
        console.log("=================================");
        console.log("Network:", net.name);
        console.log("Chain ID:", block.chainid);
        console.log("Deployer (owner + royalty receiver):", deployer);
        console.log("LaunchPad:", addrs.launchpad);
        console.log("Base URI:", baseURI);
        _logDryRunNotice();

        address collection = _existingDemo(launchpad, deployer);
        if (collection != address(0)) {
            console.log("Reusing the demo collection already created by the deployer:", collection);
        } else {
            require(_envBool("CONFIRM_NEW_COLLECTION"), "Set CONFIRM_NEW_COLLECTION=true to create the demo collection");
            require(!launchpad.paused(), "LaunchPad is paused");

            uint256 fee = launchpad.launchFee();
            uint256 maxFee = _envUintOr("MAX_LAUNCH_FEE", DEFAULT_MAX_LAUNCH_FEE);
            require(
                fee <= maxFee,
                string.concat(
                    "LaunchPad.launchFee ",
                    vm.toString(fee),
                    " wei exceeds MAX_LAUNCH_FEE ",
                    vm.toString(maxFee),
                    ". Lower it with LaunchPad.setLaunchFee (LAUNCH_FEE at deploy) or raise MAX_LAUNCH_FEE."
                )
            );
            console.log("Launch fee (wei):", fee);

            vm.startBroadcast(privateKey);
            collection = launchpad.createCollection{value: fee}(
                NAME, SYMBOL, ROYALTY_FEE, deployer, MAX_SUPPLY, baseURI, MINT_PRICE, MINT_DURATION
            );
            vm.stopBroadcast();
        }

        _verify(launchpad, router, collection, deployer);

        console.log("Collection:", collection);
        console.log("Max supply:", Hyperc(collection).maxSupply());
        console.log("Mint price (wei):", Hyperc(collection).mintPrice());
        console.log("Mint active:", Hyperc(collection).isMintActive());
        console.log("Next: record this address as DEMO_COLLECTION for chain", block.chainid);

        if (!_isLive()) {
            console.log("");
            console.log("NOTE: dry run. All values above reflect simulated state only.");
        }
    }

    function _requireBaseURI(string memory baseURI) internal pure {
        bytes memory b = bytes(baseURI);
        require(b.length != 0, "DEMO_BASE_URI is required (absolute URL ending in '/')");
        require(b[b.length - 1] == "/", "DEMO_BASE_URI must end in '/' (tokenURI = baseURI + tokenId)");
    }

    /// @dev The deployer's earlier demo collection on this LaunchPad, if any.
    function _existingDemo(LaunchPad launchpad, address deployer) internal view returns (address) {
        address[] memory created = launchpad.getCollectionsCreatedBy(deployer);
        for (uint256 i = created.length; i > 0; --i) {
            if (keccak256(bytes(Hyperc(created[i - 1]).symbol())) == keccak256(bytes(SYMBOL))) {
                return created[i - 1];
            }
        }
        return address(0);
    }

    function _verify(LaunchPad launchpad, Marketplace router, address collectionAddr, address owner) internal view {
        Hyperc collection = Hyperc(collectionAddr);

        require(launchpad.isLaunchpadCollection(collectionAddr), "Not a LaunchPad collection");
        require(collection.owner() == owner, "Collection owner mismatch");
        require(collection.maxSupply() == MAX_SUPPLY, "Max supply mismatch");
        require(collection.mintPrice() == MINT_PRICE, "Mint price is not free");
        require(collection.mintEndsAt() == 0, "Mint window is not open-ended");
        require(collection.isMintActive(), "Mint is not active");

        Marketplace.CollectionInfo memory info = router.collections(collectionAddr);
        require(info.exists, "Collection is not registered");
        require(info.royaltyFee == ROYALTY_FEE, "Registered royalty fee mismatch");
        require(info.royaltyReceiver == owner, "Registered royalty receiver mismatch");
    }
}
