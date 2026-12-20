// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {console} from "forge-std/console.sol";
import {DeploymentConfig} from "./DeploymentConfig.sol";
import {LaunchPad} from "../src/LaunchPad.sol";

/**
 * @title DeployLaunchPadSeaport
 * @notice Deploys a standalone LaunchPad (no MarketplaceCore) for a Seaport
 *         chain. Collections it creates trade through Seaport; the indexer
 *         registers them from CollectionDeployed. The printed address goes by
 *         hand into LAUNCHPAD_ADDRESSES in packages/contracts/src/launchpad.ts.
 *
 * Required environment:
 *   NETWORK                    elysium_mainnet | elysium | anvil
 *   PRIVATE_KEY                deployer (pays gas, briefly owns the LaunchPad)
 *   CONFIRM_DEPLOY_LAUNCHPAD   must be true
 *   LAUNCH_FEE                 fee per collection, in wei of the native token (0 allowed)
 *
 * Optional environment:
 *   LAUNCHPAD_OWNER            final owner (a Safe). Ownership is offered with
 *                              Ownable2Step: the Safe must call acceptOwnership().
 *
 * Dry run (no broadcast):
 *   NETWORK=elysium_mainnet forge script script/DeployLaunchPadSeaport.s.sol --rpc-url elysium_mainnet
 * Live: add --broadcast (and --verify with the explorer settings).
 */
contract DeployLaunchPadSeaport is DeploymentConfig {
    function run() external returns (LaunchPad launchpad) {
        NetworkConfig memory net = _validateNetwork();
        (uint256 privateKey, address deployer) = _deployer();
        require(_envBool("CONFIRM_DEPLOY_LAUNCHPAD"), "Set CONFIRM_DEPLOY_LAUNCHPAD=true to deploy the LaunchPad");
        (bool feeSet, uint256 launchFee) = _envUintOpt("LAUNCH_FEE");
        require(feeSet, "LAUNCH_FEE is required (wei, 0 allowed)");
        address finalOwner = _envAddressOr("LAUNCHPAD_OWNER", address(0));

        console.log("Network:    ", net.name);
        console.log("Deployer:   ", deployer);
        console.log("Launch fee: ", launchFee);
        console.log("Owner:      ", finalOwner == address(0) ? deployer : finalOwner);

        vm.startBroadcast(privateKey);
        launchpad = new LaunchPad(address(0));
        if (launchpad.launchFee() != launchFee) launchpad.setLaunchFee(launchFee);
        if (finalOwner != address(0) && finalOwner != deployer) launchpad.transferOwnership(finalOwner);
        vm.stopBroadcast();

        require(address(launchpad.core()) == address(0), "LaunchPad must be standalone");
        require(launchpad.launchFee() == launchFee, "Launch fee not set");

        console.log("LaunchPad:  ", address(launchpad));
        console.log("Deployed at block:", block.number);
        if (finalOwner != address(0) && finalOwner != deployer) {
            console.log("Pending owner (must call acceptOwnership):", finalOwner);
        }
        _logDryRunNotice();
    }
}
