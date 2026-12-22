// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {MarketToken} from "../src/MarketToken.sol";
import {MarketAirdrop} from "../src/MarketAirdrop.sol";

/// @notice Deploys the MARKET token and its airdrop on Sepolia. See DeployStaking for the staking contract.
/// Set AIRDROP_FUND as whole MARKET units if desired.
contract DeployMarketSuite is Script {
    function run() external {
        uint256 key = vm.envUint("PRIVATE_KEY");
        address treasury = vm.addr(key);
        uint256 airdropFund = vm.envOr("AIRDROP_FUND", uint256(100_000_000));

        vm.startBroadcast(key);
        MarketToken token = new MarketToken(treasury);
        MarketAirdrop airdrop = new MarketAirdrop(token);
        token.transfer(address(airdrop), airdropFund * 1 ether);
        vm.stopBroadcast();

        console2.log("MARKET_TOKEN", address(token));
        console2.log("MARKET_AIRDROP", address(airdrop));
        console2.log("TREASURY", treasury);
        console2.log("AIRDROP_FUNDED", airdropFund);
    }
}
