// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base} from "./Base.sol";
import {DockDueSettlement, Terms, SignedDockEvent, Authorization} from "../src/DockDueSettlement.sol";

contract FundingTest is Base {
    function test_fund_reservesExactCapFromAllowance() public {
        Terms memory t = controlledTerms();
        bytes32 id = fund(t);

        DockDueSettlement.State memory s = core.getState(id);
        assertEq(uint8(s.status), uint8(DockDueSettlement.Status.Funded));
        assertEq(s.reserve, 2e6);
        assertEq(usd8.balanceOf(address(core)), 2e6);
        assertEq(core.totalReserved(), 2e6);
        assertEq(id, core.hashTerms(t));
    }

    function test_fundWithAuthorization_oneSignatureNoPayerGas() public {
        Terms memory t = controlledTerms();
        bytes memory carrierSig = carrierAccepts(t);
        Authorization memory auth = authorize(t, payerKey);
        uint256 payerBefore = usd8.balanceOf(payer);

        vm.prank(relayer);
        bytes32 id = core.fundWithAuthorization(t, carrierSig, auth);

        assertEq(usd8.balanceOf(payer), payerBefore - 2e6);
        assertEq(core.getState(id).reserve, 2e6);
    }

    function test_fundWithAuthorization_rejectsAuthorizationForOtherTerms() public {
        Terms memory signedTerms = controlledTerms();
        Authorization memory auth = authorize(signedTerms, payerKey);
        Terms memory changed = signedTerms;
        changed.beneficiary = relayer;
        bytes memory carrierSig = carrierAccepts(changed);

        vm.prank(relayer);
        vm.expectRevert("invalid signature");
        core.fundWithAuthorization(changed, carrierSig, auth);
    }

    function test_fund_rejectsTermsCarrierDidNotSign() public {
        Terms memory t = controlledTerms();
        bytes memory sig = carrierAccepts(t);
        t.maxPayoutMicros = 1e6;
        vm.prank(payer);
        vm.expectRevert(DockDueSettlement.InvalidSignature.selector);
        core.fund(t, sig);
    }

    function test_fund_rejectsCallerOtherThanPayer() public {
        Terms memory t = controlledTerms();
        bytes memory sig = carrierAccepts(t);
        vm.prank(relayer);
        vm.expectRevert(DockDueSettlement.Unauthorized.selector);
        core.fund(t, sig);
    }

    function test_fund_rejectsReusedOfferNonce() public {
        Terms memory t = controlledTerms();
        fund(t);
        t.stopRef = keccak256("another stop");
        bytes memory sig = carrierAccepts(t);
        vm.prank(payer);
        vm.expectRevert(DockDueSettlement.NonceUsed.selector);
        core.fund(t, sig);
    }

    function test_fund_rejectsInvalidatedOffer() public {
        Terms memory t = controlledTerms();
        bytes memory sig = carrierAccepts(t);
        vm.startPrank(payer);
        core.invalidateOffer(t.offerNonce);
        vm.expectRevert(DockDueSettlement.NonceUsed.selector);
        core.fund(t, sig);
        vm.stopPrank();
    }

    function test_fund_rejectsExpiredOffer() public {
        Terms memory t = controlledTerms();
        bytes memory sig = carrierAccepts(t);
        vm.warp(t.offerExpiry + 1);
        vm.prank(payer);
        vm.expectRevert(DockDueSettlement.OfferExpired.selector);
        core.fund(t, sig);
    }

    function test_fund_rejectsCapAboveFormula() public {
        Terms memory t = controlledTerms();
        t.maxPayoutMicros = 5_000_001; // 360/h over 50 s is at most 5 tUSD8
        bytes memory sig = carrierAccepts(t);
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(DockDueSettlement.InvalidTerms.selector, "cap above formula"));
        core.fund(t, sig);
    }

    function test_fund_rejectsSameDriverAndFacility() public {
        Terms memory t = controlledTerms();
        t.facilitySigner = driver;
        bytes memory sig = carrierAccepts(t);
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(DockDueSettlement.InvalidTerms.selector, "driver is facility"));
        core.fund(t, sig);
    }

    function test_fund_rejectsInsufficientBalance() public {
        Terms memory t = controlledTerms();
        bytes memory sig = carrierAccepts(t);
        vm.startPrank(payer);
        usd8.transfer(relayer, usd8.balanceOf(payer));
        vm.expectRevert();
        core.fund(t, sig);
        vm.stopPrank();
        assertEq(core.totalReserved(), 0);
    }
}

contract EvidenceTest is Base {
    bytes32 internal id;
    uint64 internal arrival;

    function setUp() public override {
        super.setUp();
        Terms memory t = controlledTerms();
        id = fund(t);
        arrival = t.arrivalOpenAt + 5;
        vm.warp(arrival);
    }

    function test_submitEvidence_rejectsWrongSigner() public {
        SignedDockEvent[] memory events = new SignedDockEvent[](1);
        events[0] = dockEvent(driverKey, id, 1, 2, arrival, 0); // driver key signing as facility
        vm.expectRevert(DockDueSettlement.InvalidSignature.selector);
        core.submitEvidence(id, events);
    }

    function test_submitEvidence_rejectsReplay() public {
        SignedDockEvent[] memory events = new SignedDockEvent[](1);
        events[0] = dockEvent(driverKey, id, 1, 1, arrival, 0);
        core.submitEvidence(id, events);
        vm.expectRevert(DockDueSettlement.EvidenceAlreadyRecorded.selector);
        core.submitEvidence(id, events);
    }

    function test_submitEvidence_rejectsFutureTime() public {
        SignedDockEvent[] memory events = new SignedDockEvent[](1);
        events[0] = dockEvent(driverKey, id, 1, 1, arrival + 1, 0);
        vm.expectRevert(DockDueSettlement.InvalidEvidence.selector);
        core.submitEvidence(id, events);
    }

    function test_submitEvidence_rejectsEventSignedForAnotherAgreement() public {
        Terms memory other = controlledTerms();
        other.offerExpiry = uint64(block.timestamp + 10);
        other.arrivalOpenAt = uint64(block.timestamp + 10);
        other.appointmentAt = other.arrivalOpenAt;
        bytes32 otherId = fund(other);
        SignedDockEvent[] memory events = new SignedDockEvent[](1);
        events[0] = dockEvent(driverKey, otherId, 1, 1, arrival, 0);
        vm.expectRevert(DockDueSettlement.InvalidEvidence.selector);
        core.submitEvidence(id, events);
    }

    function test_recordCandidate_holdsWhenTimesDiffer() public {
        submitStop(id, arrival, arrival + 61, arrival + 30, arrival + 30, 0);
        (uint8 reason,) = core.preview(id);
        assertEq(reason, core.REASON_CONFLICT());
        vm.expectRevert(abi.encodeWithSelector(DockDueSettlement.EvidenceIncomplete.selector, uint8(2)));
        core.recordCandidate(id, 0);
        assertEq(usd8.balanceOf(address(core)), 2e6, "reserve must stay locked while held");
    }

    function test_recordCandidate_rejectsMissingFacilityDeparture() public {
        SignedDockEvent[] memory events = new SignedDockEvent[](3);
        vm.warp(arrival + 30);
        events[0] = dockEvent(driverKey, id, 1, 1, arrival, 0);
        events[1] = dockEvent(facilityKey, id, 1, 2, arrival, 0);
        events[2] = dockEvent(driverKey, id, 2, 1, arrival + 30, 0);
        core.submitEvidence(id, events);
        vm.expectRevert(abi.encodeWithSelector(DockDueSettlement.EvidenceIncomplete.selector, uint8(1)));
        core.recordCandidate(id, 0);
    }

    function test_amendEvidence_lets_corrected_times_settle() public {
        submitStop(id, arrival, arrival + 120, arrival + 20, arrival + 20, 0);
        bytes32 amendment = digest(keccak256(abi.encode(core.AMENDMENT_TYPEHASH(), id, uint32(0))));
        core.amendEvidence(id, sign(payerKey, amendment), sign(carrierKey, amendment));
        assertEq(core.getState(id).revision, 1);

        recordStop(id, arrival, arrival + 20, 1);
        vm.prank(carrier);
        core.settleManual(id, 1);
        assertEq(usd8.balanceOf(beneficiary), 1e6);
    }

    function test_amendEvidence_rejectsOneSidedChange() public {
        bytes32 amendment = digest(keccak256(abi.encode(core.AMENDMENT_TYPEHASH(), id, uint32(0))));
        vm.expectRevert(DockDueSettlement.InvalidSignature.selector);
        core.amendEvidence(id, sign(payerKey, amendment), sign(payerKey, amendment));
    }
}

contract SettlementTest is Base {
    Terms internal terms;
    bytes32 internal id;
    uint64 internal arrival;

    function setUp() public override {
        super.setUp();
        terms = controlledTerms();
        id = fund(terms);
        arrival = terms.arrivalOpenAt + 5;
    }

    function test_settle_agentPaysCarrierAndReturnsRest() public {
        bytes32 grantId = grant(one(id), 2e6, 10e6);
        recordStop(id, arrival, arrival + 20, 0); // 10 s free, 10 s billable at 360/h = 1 tUSD8
        uint256 payerBefore = usd8.balanceOf(payer);

        vm.prank(agent);
        core.settle(id, grantId, 0);

        assertEq(usd8.balanceOf(beneficiary), 1e6);
        assertEq(usd8.balanceOf(payer), payerBefore + 1e6);
        assertEq(core.totalReserved(), 0);
        assertEq(usd8.balanceOf(address(core)), 0);
        assertEq(uint8(core.getState(id).status), uint8(DockDueSettlement.Status.ClosedPaid));
        assertEq(core.getGrant(grantId).spentMicros, 1e6);
    }

    function test_settle_zeroDueClosesWithFullRefund() public {
        bytes32 grantId = grant(one(id), 2e6, 10e6);
        recordStop(id, arrival, arrival + 8, 0);
        vm.prank(agent);
        core.settle(id, grantId, 0);
        assertEq(usd8.balanceOf(beneficiary), 0);
        assertEq(uint8(core.getState(id).status), uint8(DockDueSettlement.Status.ClosedZero));
    }

    function test_settle_cannotRunTwice() public {
        bytes32 grantId = grant(one(id), 2e6, 10e6);
        recordStop(id, arrival, arrival + 20, 0);
        vm.startPrank(agent);
        core.settle(id, grantId, 0);
        vm.expectRevert(DockDueSettlement.InvalidState.selector);
        core.settle(id, grantId, 0);
        vm.stopPrank();
    }

    function test_settle_rejectsAnyoneButTheAgent() public {
        bytes32 grantId = grant(one(id), 2e6, 10e6);
        recordStop(id, arrival, arrival + 20, 0);
        vm.prank(relayer);
        vm.expectRevert(DockDueSettlement.Unauthorized.selector);
        core.settle(id, grantId, 0);
    }

    function test_settle_rejectsAgreementOutsideScope() public {
        Terms memory other = controlledTerms();
        bytes32 otherId = fund(other);
        bytes32 grantId = grant(one(otherId), 2e6, 10e6);
        recordStop(id, arrival, arrival + 20, 0);
        vm.prank(agent);
        vm.expectRevert(DockDueSettlement.ScopeViolation.selector);
        core.settle(id, grantId, 0);
    }

    function test_settle_rejectsRevokedGrant_thenCarrierSettlesManually() public {
        bytes32 grantId = grant(one(id), 2e6, 10e6);
        recordStop(id, arrival, arrival + 20, 0);
        vm.prank(payer);
        core.revokeAgent(grantId);

        vm.prank(agent);
        vm.expectRevert(DockDueSettlement.GrantInactive.selector);
        core.settle(id, grantId, 0);

        vm.prank(carrier);
        core.settleManual(id, 0);
        assertEq(usd8.balanceOf(beneficiary), 1e6);
    }

    function test_settle_rejectsExpiredGrant() public {
        bytes32 grantId = grant(one(id), 2e6, 10e6);
        recordStop(id, arrival, arrival + 20, 0);
        vm.warp(block.timestamp + 8 days);
        vm.prank(agent);
        vm.expectRevert(DockDueSettlement.GrantInactive.selector);
        core.settle(id, grantId, 0);
    }

    function test_settle_enforcesPerCallCap() public {
        bytes32 grantId = grant(one(id), 0.5e6, 10e6);
        recordStop(id, arrival, arrival + 20, 0);
        vm.prank(agent);
        vm.expectRevert(DockDueSettlement.CapExceeded.selector);
        core.settle(id, grantId, 0);
    }

    function test_settle_enforcesTotalCapAcrossAgreements() public {
        Terms memory second = controlledTerms();
        bytes32 secondId = fund(second);
        bytes32[] memory ids = new bytes32[](2);
        ids[0] = id;
        ids[1] = secondId;
        bytes32 grantId = grant(ids, 1e6, 1.5e6);

        recordStop(id, arrival, arrival + 20, 0);
        recordStop(secondId, arrival, arrival + 20, 0);
        vm.startPrank(agent);
        core.settle(id, grantId, 0);
        vm.expectRevert(DockDueSettlement.CapExceeded.selector);
        core.settle(secondId, grantId, 0);
        vm.stopPrank();
    }

    function test_settle_rejectsStaleRevision() public {
        bytes32 grantId = grant(one(id), 2e6, 10e6);
        recordStop(id, arrival, arrival + 20, 0);
        vm.prank(agent);
        vm.expectRevert(DockDueSettlement.WrongVersion.selector);
        core.settle(id, grantId, 1);
    }

    function test_settle_waitsForChallengeWindow() public {
        Terms memory t = controlledTerms();
        t.challengeSeconds = 900;
        bytes32 challenged = fund(t);
        bytes32 grantId = grant(one(challenged), 2e6, 10e6);
        recordStop(challenged, arrival, arrival + 20, 0);

        vm.prank(agent);
        vm.expectRevert(DockDueSettlement.ChallengeActive.selector);
        core.settle(challenged, grantId, 0);

        vm.warp(block.timestamp + 900);
        vm.prank(agent);
        core.settle(challenged, grantId, 0);
    }

    function test_settle_revertsAtomicallyWhenTokenPaused() public {
        bytes32 grantId = grant(one(id), 2e6, 10e6);
        recordStop(id, arrival, arrival + 20, 0);
        usd8.setPaused(true);
        vm.prank(agent);
        vm.expectRevert("paused");
        core.settle(id, grantId, 0);
        assertEq(uint8(core.getState(id).status), uint8(DockDueSettlement.Status.Candidate));
        assertEq(core.getGrant(grantId).spentMicros, 0);
        assertEq(core.totalReserved(), 2e6);
    }

    function test_grantAgent_requiresRegisteredIdentity() public {
        uint256 strangerId = registry.register(relayer);
        vm.prank(payer);
        vm.expectRevert(DockDueSettlement.IdentityMismatch.selector);
        core.grantAgent(
            agent, strangerId, 1e6, 1e6, uint64(block.timestamp), uint64(block.timestamp + 1 days), one(id)
        );
    }

    function test_settleManual_rejectsStranger() public {
        recordStop(id, arrival, arrival + 20, 0);
        vm.prank(relayer);
        vm.expectRevert(DockDueSettlement.Unauthorized.selector);
        core.settleManual(id, 0);
    }
}

contract DisputeTest is Base {
    Terms internal terms;
    bytes32 internal id;
    uint64 internal arrival;

    function setUp() public override {
        super.setUp();
        terms = controlledTerms();
        terms.timeoutSplitMicros = 0.5e6;
        id = fund(terms);
        arrival = terms.arrivalOpenAt + 5;
    }

    function resolution(uint128 amount, bytes32 reason) internal view returns (bytes32) {
        uint64 deadline = core.getState(id).resolutionDeadline;
        return digest(keccak256(abi.encode(core.RESOLUTION_TYPEHASH(), id, amount, reason, deadline)));
    }

    function test_openDispute_freezesSettlement() public {
        bytes32 grantId = grant(one(id), 2e6, 10e6);
        recordStop(id, arrival, arrival + 20, 0);
        vm.prank(payer);
        core.openDispute(id, keccak256("gate log disagrees"));

        vm.prank(agent);
        vm.expectRevert(DockDueSettlement.InvalidState.selector);
        core.settle(id, grantId, 0);
        vm.prank(carrier);
        vm.expectRevert(DockDueSettlement.InvalidState.selector);
        core.settleManual(id, 0);
    }

    function test_resolve_byBothParties() public {
        vm.prank(carrier);
        core.openDispute(id, keccak256("missing departure"));
        bytes32 h = resolution(0.75e6, keccak256("split"));
        core.resolve(id, 0.75e6, keccak256("split"), sign(payerKey, h), sign(carrierKey, h), "");
        assertEq(usd8.balanceOf(beneficiary), 0.75e6);
        assertEq(uint8(core.getState(id).status), uint8(DockDueSettlement.Status.ClosedResolved));
    }

    function test_resolve_byNamedResolver() public {
        vm.prank(carrier);
        core.openDispute(id, keccak256("missing departure"));
        bytes32 h = resolution(1e6, keccak256("award"));
        core.resolve(id, 1e6, keccak256("award"), "", "", sign(resolverKey, h));
        assertEq(usd8.balanceOf(beneficiary), 1e6);
    }

    function test_resolve_rejectsAmountNobodySigned() public {
        vm.prank(carrier);
        core.openDispute(id, bytes32(0));
        bytes32 h = resolution(0.5e6, bytes32(0));
        vm.expectRevert(DockDueSettlement.InvalidSignature.selector);
        core.resolve(id, 2e6, bytes32(0), sign(payerKey, h), sign(carrierKey, h), "");
    }

    function test_resolve_rejectsAboveReserve() public {
        vm.prank(carrier);
        core.openDispute(id, bytes32(0));
        vm.expectRevert(DockDueSettlement.CapExceeded.selector);
        core.resolve(id, 3e6, bytes32(0), "", "", "");
    }

    function test_timeout_paysAgreedSplitAfterResolutionDeadline() public {
        vm.prank(carrier);
        core.openDispute(id, bytes32(0));
        vm.expectRevert(DockDueSettlement.DeadlineNotReached.selector);
        core.timeout(id);

        vm.warp(core.getState(id).resolutionDeadline + 1);
        core.timeout(id);
        assertEq(usd8.balanceOf(beneficiary), 0.5e6);
        assertEq(uint8(core.getState(id).status), uint8(DockDueSettlement.Status.ClosedTimeout));
    }

    function test_timeout_closesAbandonedAgreementAfterHardDeadline() public {
        vm.warp(core.hardDeadline(id) + 1);
        core.timeout(id);
        assertEq(usd8.balanceOf(beneficiary), 0.5e6);
        assertEq(core.totalReserved(), 0);
    }

    function test_timeout_neverRefundsARecordedCandidate() public {
        recordStop(id, arrival, arrival + 20, 0);
        vm.warp(core.hardDeadline(id) + 1);
        vm.expectRevert(DockDueSettlement.InvalidState.selector);
        core.timeout(id);
        vm.prank(carrier);
        core.settleManual(id, 0);
        assertEq(usd8.balanceOf(beneficiary), 1e6);
    }

    function test_cancelBeforeArrival_returnsFullReserve() public {
        uint256 before = usd8.balanceOf(payer);
        bytes32 h = digest(keccak256(abi.encode(core.CANCELLATION_TYPEHASH(), id)));
        core.cancelBeforeArrival(id, sign(payerKey, h), sign(carrierKey, h));
        assertEq(usd8.balanceOf(payer), before + 2e6);
        assertEq(uint8(core.getState(id).status), uint8(DockDueSettlement.Status.ClosedCancelled));
    }

    function test_cancelBeforeArrival_rejectsPayerAlone() public {
        bytes32 h = digest(keccak256(abi.encode(core.CANCELLATION_TYPEHASH(), id)));
        vm.expectRevert(DockDueSettlement.InvalidSignature.selector);
        core.cancelBeforeArrival(id, sign(payerKey, h), sign(payerKey, h));
    }

    function test_cancelBeforeArrival_rejectsOnceWindowOpens() public {
        vm.warp(terms.arrivalOpenAt);
        bytes32 h = digest(keccak256(abi.encode(core.CANCELLATION_TYPEHASH(), id)));
        vm.expectRevert(DockDueSettlement.DeadlinePassed.selector);
        core.cancelBeforeArrival(id, sign(payerKey, h), sign(carrierKey, h));
    }

    function test_openDispute_rejectsStranger() public {
        vm.prank(relayer);
        vm.expectRevert(DockDueSettlement.Unauthorized.selector);
        core.openDispute(id, bytes32(0));
    }
}

contract SettlementFuzzTest is Base {
    /// Whatever the times, the payout never exceeds the cap and payout plus refund equals the reserve.
    function testFuzz_settlementConservesReserve(uint32 waitSeconds, uint32 lateness) public {
        Terms memory t = controlledTerms();
        bytes32 id = fund(t);
        uint64 arrival = t.arrivalOpenAt + uint64(bound(lateness, 0, 1 hours));
        uint64 departure = arrival + uint64(bound(waitSeconds, 0, t.maxDwellSec));
        vm.warp(arrival);
        recordStop(id, arrival, departure, 0);

        uint256 payerBefore = usd8.balanceOf(payer);
        vm.prank(carrier);
        core.settleManual(id, 0);

        uint256 paid = usd8.balanceOf(beneficiary);
        uint256 refunded = usd8.balanceOf(payer) - payerBefore;
        assertLe(paid, t.maxPayoutMicros);
        assertEq(paid + refunded, t.maxPayoutMicros);
        assertEq(core.totalReserved(), 0);
    }
}

contract GrantScopeTest is Base {
    function test_grantWithEmptyScope_settlesNothingUntilScopeAdded() public {
        Terms memory t = controlledTerms();
        bytes32 id = fund(t);
        bytes32 grantId = grant(new bytes32[](0), 2e6, 10e6);
        uint64 arrival = t.arrivalOpenAt + 5;
        recordStop(id, arrival, arrival + 20, 0);

        vm.prank(agent);
        vm.expectRevert(DockDueSettlement.ScopeViolation.selector);
        core.settle(id, grantId, 0);

        vm.prank(payer);
        core.addGrantScope(grantId, one(id));
        vm.prank(agent);
        core.settle(id, grantId, 0);
        assertEq(usd8.balanceOf(beneficiary), 1e6);
    }

    function test_addGrantScope_rejectsOtherPayer() public {
        bytes32 grantId = grant(new bytes32[](0), 2e6, 10e6);
        vm.prank(carrier);
        vm.expectRevert(DockDueSettlement.Unauthorized.selector);
        core.addGrantScope(grantId, one(keccak256("x")));
    }
}
