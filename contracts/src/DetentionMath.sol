// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// DetentionMath computes the detention payout from agreed terms and canonical dock times.
///
/// The same formula is implemented in TypeScript (web/src/lib/detention.ts) and both are
/// checked against the same hand-worked vectors, so the amount a user previews is the amount
/// the contract pays. All money is in tUSD8 micro-units (6 decimals); all times are UTC seconds.
///
///   anchor   = ARRIVAL ? arrival : APPOINTMENT ? appointment : max(arrival, appointment)
///   start    = anchor + freeSeconds
///   end      = min(departure, start + billableWindowSeconds)
///   raw      = max(0, end - max(start, arrival))
///   rounded  = per rounding mode (prorate keeps seconds)
///   billable = min(rounded, billableWindowSeconds)
///   payout   = min(floor(rate * billable / 3600), maxPayout)
library DetentionMath {
    uint8 internal constant ANCHOR_ARRIVAL = 0;
    uint8 internal constant ANCHOR_APPOINTMENT = 1;
    uint8 internal constant ANCHOR_LATER_OF = 2;

    uint8 internal constant ROUND_PRORATE = 0;
    uint8 internal constant ROUND_FLOOR = 1;
    uint8 internal constant ROUND_CEIL = 2;
    uint8 internal constant ROUND_NEAREST = 3;

    /// Policy is the subset of agreed terms the formula reads.
    struct Policy {
        uint8 anchorMode;
        uint8 roundingMode;
        uint64 appointmentAt;
        uint32 freeSeconds;
        uint32 billableWindowSeconds;
        uint32 roundingIncrementSec;
        uint128 rateMicrosPerHour;
        uint128 maxPayoutMicros;
    }

    /// billableSeconds returns the payable waiting time after anchoring, free time, the window and rounding.
    function billableSeconds(Policy memory p, uint64 arrival, uint64 departure)
        internal
        pure
        returns (uint256)
    {
        assert(departure >= arrival);

        uint256 anchor;
        if (p.anchorMode == ANCHOR_ARRIVAL) anchor = arrival;
        else if (p.anchorMode == ANCHOR_APPOINTMENT) anchor = p.appointmentAt;
        else anchor = Math.max(arrival, p.appointmentAt);

        uint256 start = anchor + p.freeSeconds;
        uint256 end = Math.min(departure, start + p.billableWindowSeconds);
        uint256 from = Math.max(start, arrival);
        if (end <= from) return 0;
        uint256 raw = end - from;

        uint256 inc = p.roundingIncrementSec;
        uint256 rounded;
        if (p.roundingMode == ROUND_PRORATE) rounded = raw;
        else if (p.roundingMode == ROUND_FLOOR) rounded = (raw / inc) * inc;
        else if (p.roundingMode == ROUND_CEIL) rounded = Math.ceilDiv(raw, inc) * inc;
        else rounded = ((raw + inc / 2) / inc) * inc; // half up on whole seconds

        return Math.min(rounded, p.billableWindowSeconds);
    }

    /// payout returns the amount owed to the carrier, never more than the cap.
    function payout(Policy memory p, uint64 arrival, uint64 departure) internal pure returns (uint128) {
        uint256 calculated = Math.mulDiv(p.rateMicrosPerHour, billableSeconds(p, arrival, departure), 3600);
        return uint128(Math.min(calculated, p.maxPayoutMicros));
    }

    /// maxFormulaPayout is the most the formula can ever produce; the agreed cap may not exceed it.
    function maxFormulaPayout(uint128 rateMicrosPerHour, uint32 billableWindowSeconds)
        internal
        pure
        returns (uint256)
    {
        return Math.mulDiv(rateMicrosPerHour, billableWindowSeconds, 3600);
    }
}
