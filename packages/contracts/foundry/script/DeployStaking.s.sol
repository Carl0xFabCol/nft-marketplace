// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {console} from "forge-std/console.sol";
import {DeploymentConfig} from "./DeploymentConfig.sol";
import {LaunchPad} from "../src/LaunchPad.sol";
import {Marketplace} from "../src/Marketplace.sol";
import {Staking} from "../src/Staking.sol";

/**
 * @title DeployStaking
 * @notice Deploys Staking for the marketplace in deployments/<NETWORK>.json and, with
 *         ROUTE_FEES=true, makes the marketplace pay its fees to the stakers.
 *
 * Required environment:
 *   NETWORK, PRIVATE_KEY
 *   STAKING_TOKEN            the ERC-20 to stake (MARKET)
 *   CONFIRM_DEPLOY_STAKING   must be true, unless STAKING_ADDRESS is set
 *
 * Optional environment:
 *   MIN_STAKE                smallest stake, in wei of the token (default 1 token)
 *   STAKING_ADDRESS          use this Staking instead of deploying one
 *   ROUTE_FEES               true: set it as the fee receiver of the marketplace and send it
 *                            the launch fees collected so far. Needs the owner of the router.
 *   USE_ENV_ADDRESSES        target explicit addresses instead of the record
 *
 * Afterwards, by hand: the address goes in packages/contracts/src/market.ts and, once the fees
 * are routed, in `feeReceiver` of the record, which VerifyDeployment compares with the chain.
 *
 * Sepolia: use --skip-simulation so gas limits come from the node's estimate.
 */
contract DeployStaking is DeploymentConfig {
    function run() external returns (Staking staking) {
        NetworkConfig memory net = _validateNetwork();
        (uint256 privateKey, address deployer) = _deployer();
        Addresses memory addrs = _resolveValidatedAddresses(net);
        (, address token) = _envAddressOpt("STAKING_TOKEN");
        _requireContract(token, "STAKING_TOKEN");

        (bool reuse, address existing) = _envAddressOpt("STAKING_ADDRESS");
        if (reuse) {
            _requireContract(existing, "STAKING_ADDRESS");
            staking = Staking(payable(existing));
        } else {
            require(_envBool("CONFIRM_DEPLOY_STAKING"), "Set CONFIRM_DEPLOY_STAKING=true to deploy the staking contract");
            uint256 minStake = _envUintOr("MIN_STAKE", 1 ether);
            vm.broadcast(privateKey);
            staking = new Staking(token, addrs.core, addrs.bids, deployer, minStake);
        }
        require(address(staking.stakingToken()) == token, "Staking uses another token");
        require(address(staking.core()) == addrs.core && address(staking.bids()) == addrs.bids, "Staking collects from another marketplace");

        console.log("Network:      ", net.name);
        console.log("Staking:      ", address(staking));
        console.log("Staking token:", token);
        console.log("Owner:        ", staking.owner());

        if (_envBool("ROUTE_FEES")) _routeFees(addrs, address(staking), privateKey, deployer);
        console.log("Fee receiver: ", Marketplace(addrs.marketplace).feeReceiver());
        _logDryRunNotice();
    }

    function _routeFees(Addresses memory addrs, address staking, uint256 privateKey, address deployer) private {
        Marketplace router = Marketplace(addrs.marketplace);
        require(router.owner() == deployer, "Only the owner of the router can route its fees");
        if (router.feeReceiver() != staking) {
            vm.broadcast(privateKey);
            router.updateFeeReceiver(staking);
        }

        LaunchPad launchpad = LaunchPad(addrs.launchpad);
        if (addrs.launchpad == address(0) || launchpad.owner() != deployer) return;
        uint256 launchFees = launchpad.accruedFees();
        if (launchFees == 0) return;
        console.log("Launch fees:  ", launchFees);
        vm.broadcast(privateKey);
        launchpad.withdrawFees(payable(staking));
    }
}
