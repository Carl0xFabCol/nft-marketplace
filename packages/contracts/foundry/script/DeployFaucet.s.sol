// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {console} from "forge-std/console.sol";
import {DeploymentConfig} from "./DeploymentConfig.sol";
import {Faucet} from "../src/Faucet.sol";

/**
 * @title DeployFaucet
 * @notice Deploys the ownerless testnet Faucet and optionally seeds it.
 *         Independent of the marketplace stack and of deployment records:
 *         the printed address is added by hand to FAUCET_ADDRESSES in
 *         packages/contracts/src/faucet.ts.
 *
 * Required environment:
 *   NETWORK, PRIVATE_KEY
 *   CONFIRM_DEPLOY_FAUCET   must be true
 *
 * Optional environment:
 *   FAUCET_INITIAL_FUNDING  wei sent to the faucet right after deployment (default 0)
 *
 * Sepolia: use --skip-simulation so gas limits come from the node's estimate
 * (forge simulates an older gas schedule; see FINAL_PLAN C2).
 */
contract DeployFaucet is DeploymentConfig {
    function run() external returns (Faucet faucet) {
        NetworkConfig memory net = _validateNetwork();
        (uint256 privateKey, address deployer) = _deployer();
        require(_envBool("CONFIRM_DEPLOY_FAUCET"), "Set CONFIRM_DEPLOY_FAUCET=true to deploy the faucet");

        uint256 funding = _envUintOr("FAUCET_INITIAL_FUNDING", 0);
        require(deployer.balance > funding, "Deployer balance does not cover FAUCET_INITIAL_FUNDING");

        console.log("Network:  ", net.name);
        console.log("Deployer: ", deployer);
        console.log("Funding:  ", funding);

        vm.startBroadcast(privateKey);
        faucet = new Faucet();
        if (funding > 0) {
            (bool ok, ) = address(faucet).call{value: funding}("");
            require(ok, "Funding transfer failed");
        }
        vm.stopBroadcast();

        console.log("Faucet:   ", address(faucet));
        console.log("Balance:  ", address(faucet).balance);
        _logDryRunNotice();
    }
}
