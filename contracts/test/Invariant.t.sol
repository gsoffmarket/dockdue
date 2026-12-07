// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base} from "./Base.sol";
import {DockDueSettlement, Terms} from "../src/DockDueSettlement.sol";
import {TestUSD8} from "./Fixtures.sol";

/// Handler drives random sequences of funding, evidence, disputes and closures through the core.
contract Handler is Base {
    bytes32[] public ids;
    uint256 public funded;
    uint256 public released;

    constructor(DockDueSettlement core_, TestUSD8 usd8_, uint256 agentId_) {
        core = core_;
        usd8 = usd8_;
        agentId = agentId_;
        payer = vm.addr(payerKey);
        carrier = vm.addr(carrierKey);
        driver = vm.addr(driverKey);
        facility = vm.addr(facilityKey);
        agent = vm.addr(agentKey);
        resolver = vm.addr(resolverKey);
    }

    function fundOne() external {
        if (ids.length >= 20) return;
        Terms memory t = controlledTerms();
        ids.push(fund(t));
        funded += t.maxPayoutMicros;
    }

    function stop(uint256 index, uint16 wait) external {
        if (ids.length == 0) return;
        bytes32 id = ids[index % ids.length];
        DockDueSettlement.State memory s = core.getState(id);
        if (s.status != DockDueSettlement.Status.Funded || core.getFacts(id, s.revision)[0] != 0) return;
        Terms memory t = core.getTerms(id);
        uint64 arrival = uint64(block.timestamp) > t.arrivalOpenAt ? uint64(block.timestamp) : t.arrivalOpenAt;
        if (arrival > t.arrivalCloseAt) return;
        vm.warp(arrival);
        recordStop(id, arrival, arrival + uint64(bound(wait, 0, 3000)), s.revision);
    }

    function settle(uint256 index) external {
        if (ids.length == 0) return;
        bytes32 id = ids[index % ids.length];
        if (core.getState(id).status != DockDueSettlement.Status.Candidate) return;
        DockDueSettlement.State memory s = core.getState(id);
        vm.prank(carrier);
        core.settleManual(id, s.revision);
        released += s.reserve;
    }

    function dispute(uint256 index) external {
        if (ids.length == 0) return;
        bytes32 id = ids[index % ids.length];
        DockDueSettlement.Status status = core.getState(id).status;
        if (status != DockDueSettlement.Status.Funded && status != DockDueSettlement.Status.Candidate) {
            return;
        }
        if (block.timestamp >= core.hardDeadline(id)) return;
        vm.prank(payer);
        core.openDispute(id, bytes32(0));
    }

    function elapse(uint32 seconds_) external {
        vm.warp(block.timestamp + bound(seconds_, 1, 2 days));
    }

    function timeout(uint256 index) external {
        if (ids.length == 0) return;
        bytes32 id = ids[index % ids.length];
        uint256 reserve = core.getState(id).reserve;
        try core.timeout(id) {
            released += reserve;
        } catch {}
    }

    function count() external view returns (uint256) {
        return ids.length;
    }
}

contract InvariantTest is Base {
    Handler internal handler;

    function setUp() public override {
        super.setUp();
        handler = new Handler(core, usd8, agentId);
        targetContract(address(handler));
        bytes4[] memory actions = new bytes4[](6);
        actions[0] = Handler.fundOne.selector;
        actions[1] = Handler.stop.selector;
        actions[2] = Handler.settle.selector;
        actions[3] = Handler.dispute.selector;
        actions[4] = Handler.elapse.selector;
        actions[5] = Handler.timeout.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: actions}));
    }

    /// The core always holds at least every live reserve, and live reserves equal funded minus released.
    function invariant_reservesAreFullyBacked() public view {
        assertGe(usd8.balanceOf(address(core)), core.totalReserved());
        assertEq(core.totalReserved(), handler.funded() - handler.released());
    }

    /// Every closed agreement has paid out its whole reserve and no more than its cap.
    function invariant_closedAgreementsHoldNothing() public view {
        for (uint256 i; i < handler.count(); ++i) {
            bytes32 id = handler.ids(i);
            DockDueSettlement.State memory s = core.getState(id);
            if (uint8(s.status) >= uint8(DockDueSettlement.Status.ClosedPaid)) assertEq(s.reserve, 0);
            assertLe(s.payout, core.getTerms(id).maxPayoutMicros);
        }
    }
}
