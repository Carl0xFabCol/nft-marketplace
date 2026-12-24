// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "./TestSetup.sol";
import {DeployStaking} from "../script/DeployStaking.s.sol";
import {LaunchPad} from "../src/LaunchPad.sol";
import {MarketToken} from "../src/MarketToken.sol";
import {Staking} from "../src/Staking.sol";

/// The script with its environment in memory.
contract DeployStakingHarness is DeployStaking {
    mapping(string => string) private vars;

    function set(string calldata name, string calldata value) external {
        vars[name] = value;
    }

    function _env(string memory name) internal view override returns (string memory) {
        return vars[name];
    }

    function _isLive() internal pure override returns (bool) {
        return true;
    }
}

contract DeployStakingTest is TestSetup {
    uint256 private constant OWNER_KEY = 1; // TestSetup: owner = vm.addr(1)

    DeployStakingHarness private script;
    MarketToken private token;
    LaunchPad private launchpad;

    function setUp() public override {
        super.setUp();
        token = new MarketToken(owner);
        vm.startPrank(owner);
        launchpad = new LaunchPad(address(core));
        marketplace.setAuthorizedLaunchpad(address(launchpad), true);
        vm.stopPrank();

        script = new DeployStakingHarness();
        script.set("NETWORK", "anvil");
        script.set("PRIVATE_KEY", vm.toString(OWNER_KEY));
        script.set("USE_ENV_ADDRESSES", "true");
        script.set("CORE_ADDRESS", vm.toString(address(core)));
        script.set("BIDS_ADDRESS", vm.toString(address(bids)));
        script.set("MARKETPLACE_ADDRESS", vm.toString(address(marketplace)));
        script.set("LAUNCHPAD_ADDRESS", vm.toString(address(launchpad)));
        script.set("STAKING_TOKEN", vm.toString(address(token)));
        script.set("CONFIRM_DEPLOY_STAKING", "true");
    }

    function test_DeploysWithoutTouchingTheFees() public {
        Staking staking = script.run();
        assertEq(staking.owner(), owner);
        assertEq(staking.minStakingAmount(), 1 ether);
        assertEq(address(staking.stakingToken()), address(token));
        assertEq(marketplace.feeReceiver(), feeReceiverAddr);
    }

    function test_RoutesTheFees() public {
        vm.prank(seller);
        launchpad.createCollection{value: 1 ether}("Test", "TEST", 0, address(0), 0, "ipfs://x/", 0, 0);

        script.set("ROUTE_FEES", "true");
        Staking staking = script.run();
        assertEq(marketplace.feeReceiver(), address(staking));
        assertEq(address(staking).balance, 1 ether);
        assertEq(launchpad.accruedFees(), 0);
    }

    function test_RoutesTheFeesToAnExistingStaking() public {
        Staking staking = script.run();
        script.set("CONFIRM_DEPLOY_STAKING", "");
        script.set("STAKING_ADDRESS", vm.toString(address(staking)));
        script.set("ROUTE_FEES", "true");
        assertEq(address(script.run()), address(staking));
        assertEq(marketplace.feeReceiver(), address(staking));
        // Again: nothing left to do.
        script.run();
    }

    function test_NeedsConfirmation() public {
        script.set("CONFIRM_DEPLOY_STAKING", "");
        vm.expectRevert(bytes("Set CONFIRM_DEPLOY_STAKING=true to deploy the staking contract"));
        script.run();
    }

    function test_RefusesTheStakingOfAnotherMarketplace() public {
        MarketplaceCore otherCore = new MarketplaceCore(0, owner);
        Staking other = new Staking(address(token), address(otherCore), address(bids), owner, 0);
        script.set("STAKING_ADDRESS", vm.toString(address(other)));
        vm.expectRevert(bytes("Staking collects from another marketplace"));
        script.run();
    }

    function test_OnlyTheRouterOwnerRoutesFees() public {
        script.set("PRIVATE_KEY", "2");
        script.set("ROUTE_FEES", "true");
        vm.expectRevert(bytes("Only the owner of the router can route its fees"));
        script.run();
    }
}
