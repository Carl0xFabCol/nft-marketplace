// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {MarketToken} from "../src/MarketToken.sol";
import {MarketAirdrop} from "../src/MarketAirdrop.sol";
import {MarketStaking} from "../src/MarketStaking.sol";

/// @notice Deploys the MARKET token, airdrop and staking contracts on Sepolia.
/// Set AIRDROP_FUND and STAKING_FUND as whole MARKET units if desired.
contract DeployMarketSuite is Script {
    function run() external {
        uint256 key = vm.envUint("PRIVATE_KEY");
        address treasury = vm.addr(key);
        uint256 airdropFund = vm.envOr("AIRDROP_FUND", uint256(100_000_000));
        uint256 stakingFund = vm.envOr("STAKING_FUND", uint256(100_000_000));

        vm.startBroadcast(key);
        MarketToken token = new MarketToken(treasury);
        MarketAirdrop airdrop = new MarketAirdrop(token);
        MarketStaking staking = new MarketStaking(token);
        token.transfer(address(airdrop), airdropFund * 1 ether);
        token.transfer(address(staking), stakingFund * 1 ether);
        vm.stopBroadcast();

        console2.log("MARKET_TOKEN", address(token));
        console2.log("MARKET_AIRDROP", address(airdrop));
        console2.log("MARKET_STAKING", address(staking));
        console2.log("TREASURY", treasury);
        console2.log("AIRDROP_FUNDED", airdropFund);
        console2.log("STAKING_FUNDED", stakingFund);
    }
}
