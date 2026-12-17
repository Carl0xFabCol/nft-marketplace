// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {DeployLaunchPadSeaport} from "../script/DeployLaunchPadSeaport.s.sol";
import {LaunchPad} from "../src/LaunchPad.sol";

contract LiveDeployLaunchPadSeaport is DeployLaunchPadSeaport {
    mapping(bytes32 => string) private _vars;

    function setVar(string calldata name, string calldata value) external {
        _vars[keccak256(bytes(name))] = value;
    }

    function _env(string memory name) internal view override returns (string memory) {
        return _vars[keccak256(bytes(name))];
    }

    function _isLive() internal pure override returns (bool) {
        return true;
    }
}

contract DeployLaunchPadSeaportTest is Test {
    uint256 internal constant PK = 0xA11CE;
    address internal deployer;
    address internal safe = address(0x5AFE);
    LiveDeployLaunchPadSeaport internal script;

    function setUp() public {
        deployer = vm.addr(PK);
        vm.deal(deployer, 10 ether);
        script = new LiveDeployLaunchPadSeaport();
        script.setVar("NETWORK", "anvil");
        script.setVar("PRIVATE_KEY", vm.toString(PK));
        script.setVar("CONFIRM_DEPLOY_LAUNCHPAD", "true");
        script.setVar("LAUNCH_FEE", "250000000000000000");
    }

    function test_DeploysStandaloneLaunchPadWithFeeAndPendingSafeOwner() public {
        script.setVar("LAUNCHPAD_OWNER", vm.toString(safe));
        LaunchPad lp = script.run();
        assertEq(address(lp.core()), address(0));
        assertEq(lp.launchFee(), 0.25 ether);
        assertEq(lp.owner(), deployer);
        assertEq(lp.pendingOwner(), safe);

        vm.prank(safe);
        lp.acceptOwnership();
        assertEq(lp.owner(), safe);
    }

    function test_DeployerKeepsOwnershipWithoutSafe() public {
        LaunchPad lp = script.run();
        assertEq(lp.owner(), deployer);
        assertEq(lp.pendingOwner(), address(0));
    }

    function test_RequiresConfirmationAndFee() public {
        script.setVar("CONFIRM_DEPLOY_LAUNCHPAD", "");
        vm.expectRevert(bytes("Set CONFIRM_DEPLOY_LAUNCHPAD=true to deploy the LaunchPad"));
        script.run();

        script.setVar("CONFIRM_DEPLOY_LAUNCHPAD", "true");
        script.setVar("LAUNCH_FEE", "");
        vm.expectRevert(bytes("LAUNCH_FEE is required (wei, 0 allowed)"));
        script.run();
    }
}
