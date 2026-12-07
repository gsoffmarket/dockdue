// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {DetentionMath} from "../src/DetentionMath.sol";

/// Vectors are worked by hand from the formula in DetentionMath, not produced by running it.
/// web/src/lib/detention.test.ts checks the TypeScript port against the same table.
contract DetentionMathTest is Test {
    uint64 internal constant H = 3600;
    uint64 internal constant TEN = 1_800_036_000; // an arbitrary 10:00

    function policy(uint8 anchor, uint8 rounding, uint32 increment, uint32 free, uint32 window, uint128 cap)
        internal
        pure
        returns (DetentionMath.Policy memory)
    {
        return DetentionMath.Policy({
            anchorMode: anchor,
            roundingMode: rounding,
            appointmentAt: TEN,
            freeSeconds: free,
            billableWindowSeconds: window,
            roundingIncrementSec: increment,
            rateMicrosPerHour: 40e6,
            maxPayoutMicros: cap
        });
    }

    function test_appointmentAnchor_earlyArrival_paysFromAppointmentPlusFree() public pure {
        // appointment 10:00, arrival 09:55, departure 13:30, 2 h free: 1.5 h at 40/h = 60
        DetentionMath.Policy memory p = policy(1, 0, 1, 2 hours, 5 hours, 200e6);
        assertEq(DetentionMath.payout(p, TEN - 300, TEN + 3 * H + 1800), 60e6);
    }

    function test_noWaitBeyondFreeTime_paysNothing() public pure {
        DetentionMath.Policy memory p = policy(0, 0, 1, 2 hours, 5 hours, 200e6);
        assertEq(DetentionMath.payout(p, TEN, TEN + 2 * H), 0);
    }

    function test_longStop_isLimitedByWindowAndCap() public pure {
        DetentionMath.Policy memory p = policy(0, 0, 1, 2 hours, 5 hours, 200e6);
        assertEq(DetentionMath.payout(p, TEN, TEN + 9 * H), 200e6);
    }

    function test_ceilRounding_61SecondsBecomesQuarterHour() public pure {
        DetentionMath.Policy memory p = policy(0, 2, 900, 0, 5 hours, 200e6);
        assertEq(DetentionMath.payout(p, TEN, TEN + 61), 10e6);
    }

    function test_floorRounding_899SecondsIsNothing() public pure {
        DetentionMath.Policy memory p = policy(0, 1, 900, 0, 5 hours, 200e6);
        assertEq(DetentionMath.payout(p, TEN, TEN + 899), 0);
    }

    function test_nearestRounding_halfUp() public pure {
        DetentionMath.Policy memory p = policy(0, 3, 900, 0, 5 hours, 200e6);
        assertEq(DetentionMath.payout(p, TEN, TEN + 450), 10e6);
        assertEq(DetentionMath.payout(p, TEN, TEN + 449), 0);
    }

    function test_prorate_oneSecond() public pure {
        DetentionMath.Policy memory p = policy(0, 0, 1, 0, 5 hours, 200e6);
        assertEq(DetentionMath.payout(p, TEN, TEN + 1), 11_111); // floor(40e6 / 3600)
    }

    function test_capBelowFormula_paysCap() public pure {
        DetentionMath.Policy memory p = policy(0, 0, 1, 0, 5 hours, 50e6);
        assertEq(DetentionMath.payout(p, TEN, TEN + H + 1800), 50e6);
    }

    function test_controlledDemoTerms_tenPayableSecondsPayOne() public pure {
        DetentionMath.Policy memory p = DetentionMath.Policy({
            anchorMode: 0,
            roundingMode: 0,
            appointmentAt: TEN,
            freeSeconds: 10,
            billableWindowSeconds: 50,
            roundingIncrementSec: 1,
            rateMicrosPerHour: 360e6,
            maxPayoutMicros: 2e6
        });
        assertEq(DetentionMath.payout(p, TEN, TEN + 20), 1e6);
    }

    function test_lateArrival_appointmentAnchor_billsOnlyFromArrival() public pure {
        // appointment 10:00 with 30 min free, truck arrives 11:00 and leaves 12:00: billed 11:00 to 12:00
        DetentionMath.Policy memory p = policy(1, 0, 1, 30 minutes, 5 hours, 200e6);
        assertEq(DetentionMath.payout(p, TEN + H, TEN + 2 * H), 40e6);
    }

    function testFuzz_payoutNeverExceedsCapOrWindow(uint32 wait, uint8 rounding, uint32 increment)
        public
        pure
    {
        rounding = uint8(bound(rounding, 0, 3));
        increment = rounding == 0 ? 1 : uint32(bound(increment, 1, 5 hours));
        DetentionMath.Policy memory p = policy(0, rounding, increment, 2 hours, 5 hours, 150e6);
        uint64 departure = TEN + uint64(bound(wait, 0, 7 days));
        assertLe(DetentionMath.payout(p, TEN, departure), 150e6);
        assertLe(DetentionMath.billableSeconds(p, TEN, departure), 5 hours);
    }
}
