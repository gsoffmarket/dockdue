// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {DockDueSettlement, IAgentIdentityRegistry} from "../src/DockDueSettlement.sol";

/// Deploy places one immutable DockDueSettlement bound to tUSD8 and the Aevum identity registry.
/// forge script script/Deploy.s.sol --rpc-url aevum --broadcast --legacy --private-key "$DEPLOYER_PRIVATE_KEY"
contract Deploy is Script {
    function run() external returns (DockDueSettlement core) {
        require(block.chainid == 44005, "deploy only to Aevum testnet (chain 44005)");
        IERC20 token = IERC20(vm.envAddress("TUSD8_ADDRESS"));
        IAgentIdentityRegistry registry = IAgentIdentityRegistry(vm.envAddress("IDENTITY_REGISTRY_ADDRESS"));
        vm.startBroadcast();
        core = new DockDueSettlement(token, registry);
        vm.stopBroadcast();
        console.log("DockDueSettlement", address(core));
    }
}
