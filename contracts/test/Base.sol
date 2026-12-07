// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {
    DockDueSettlement,
    IAgentIdentityRegistry,
    Terms,
    DockEvent,
    SignedDockEvent,
    Authorization
} from "../src/DockDueSettlement.sol";
import {TestUSD8, TestIdentityRegistry} from "./Fixtures.sol";

/// Base deploys the settlement core against test doubles and gives tests the signing helpers
/// every party in a stop needs.
abstract contract Base is Test {
    TestUSD8 internal usd8;
    TestIdentityRegistry internal registry;
    DockDueSettlement internal core;

    uint256 internal payerKey = 0xA11CE;
    uint256 internal carrierKey = 0xCA221E2;
    uint256 internal driverKey = 0xD21;
    uint256 internal facilityKey = 0xFAC;
    uint256 internal agentKey = 0xA6E;
    uint256 internal resolverKey = 0x2E5;

    address internal payer;
    address internal carrier;
    address internal driver;
    address internal facility;
    address internal agent;
    address internal resolver;
    address internal beneficiary = makeAddr("beneficiary");
    address internal relayer = makeAddr("relayer");

    uint256 internal agentId;
    uint256 internal nextOfferNonce = 1;

    uint64 internal constant T0 = 1_800_000_000;

    function setUp() public virtual {
        vm.warp(T0);
        payer = vm.addr(payerKey);
        carrier = vm.addr(carrierKey);
        driver = vm.addr(driverKey);
        facility = vm.addr(facilityKey);
        agent = vm.addr(agentKey);
        resolver = vm.addr(resolverKey);

        usd8 = new TestUSD8();
        registry = new TestIdentityRegistry();
        core = new DockDueSettlement(IERC20(address(usd8)), IAgentIdentityRegistry(address(registry)));
        agentId = registry.register(agent);

        usd8.mint(payer, 1_000e6);
        vm.prank(payer);
        usd8.approve(address(core), type(uint256).max);
    }

    /// controlledTerms are the live demo terms: 360 tUSD8/hour, 10 s free, 50 s window, cap 2, no challenge.
    function controlledTerms() internal returns (Terms memory t) {
        t.payer = payer;
        t.carrierSigner = carrier;
        t.beneficiary = beneficiary;
        t.refundAddress = payer;
        t.driverSigner = driver;
        t.facilitySigner = facility;
        t.resolver = resolver;
        t.stopRef = keccak256(abi.encode("stop", nextOfferNonce));
        t.policyHash = keccak256("policy-v1");
        t.offerNonce = nextOfferNonce++;
        t.offerExpiry = uint64(block.timestamp + 60);
        t.arrivalOpenAt = uint64(block.timestamp + 60);
        t.appointmentAt = t.arrivalOpenAt;
        t.arrivalCloseAt = uint64(block.timestamp + 1 days);
        t.maxDwellSec = 1 hours;
        t.evidenceDeadline = t.arrivalCloseAt + t.maxDwellSec;
        t.anchorMode = 0;
        t.roundingMode = 0;
        t.freeSeconds = 10;
        t.billableWindowSeconds = 50;
        t.roundingIncrementSec = 1;
        t.timeToleranceSec = 60;
        t.challengeSeconds = 0;
        t.resolutionWindowSec = 1 days;
        t.rateMicrosPerHour = 360e6;
        t.maxPayoutMicros = 2e6;
        t.timeoutSplitMicros = 0;
    }

    function digest(bytes32 structHash) internal view returns (bytes32) {
        (, string memory name, string memory version, uint256 chainId, address verifying,,) =
            core.eip712Domain();
        bytes32 domain = keccak256(
            abi.encode(
                keccak256(
                    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
                ),
                keccak256(bytes(name)),
                keccak256(bytes(version)),
                chainId,
                verifying
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domain, structHash));
    }

    function sign(uint256 key, bytes32 hash) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, hash);
        return abi.encodePacked(r, s, v);
    }

    function carrierAccepts(Terms memory t) internal view returns (bytes memory) {
        return sign(carrierKey, core.acceptDigest(core.hashTerms(t)));
    }

    function fund(Terms memory t) internal returns (bytes32 id) {
        bytes memory sig = carrierAccepts(t);
        vm.prank(payer);
        id = core.fund(t, sig);
    }

    function authorize(Terms memory t, uint256 key) internal view returns (Authorization memory auth) {
        bytes32 id = core.hashTerms(t);
        auth.validAfter = 0;
        auth.validBefore = block.timestamp + 1 hours;
        bytes32 structHash = keccak256(
            abi.encode(
                usd8.RECEIVE_WITH_AUTHORIZATION_TYPEHASH(),
                vm.addr(key),
                address(core),
                uint256(t.maxPayoutMicros),
                auth.validAfter,
                auth.validBefore,
                core.fundingNonce(id, t.offerNonce)
            )
        );
        bytes32 hash = keccak256(abi.encodePacked("\x19\x01", usd8.DOMAIN_SEPARATOR(), structHash));
        (auth.v, auth.r, auth.s) = vm.sign(key, hash);
    }

    function dockEvent(uint256 key, bytes32 id, uint8 eventType, uint8 role, uint64 at, uint32 revision)
        internal
        view
        returns (SignedDockEvent memory signed)
    {
        signed.ev = DockEvent({
            agreementId: id,
            eventType: eventType,
            role: role,
            occurredAt: at,
            evidenceHash: keccak256(abi.encode(id, eventType, role, at)),
            revision: revision
        });
        bytes32 structHash = keccak256(
            abi.encode(
                core.DOCK_EVENT_TYPEHASH(),
                signed.ev.agreementId,
                signed.ev.eventType,
                signed.ev.role,
                signed.ev.occurredAt,
                signed.ev.evidenceHash,
                signed.ev.revision
            )
        );
        signed.signature = sign(key, digest(structHash));
    }

    /// recordStop submits all four signed times at the current block time and records the candidate.
    function recordStop(bytes32 id, uint64 arrival, uint64 departure, uint32 revision) internal {
        submitStop(id, arrival, arrival, departure, departure, revision);
        core.recordCandidate(id, revision);
    }

    function submitStop(
        bytes32 id,
        uint64 driverArrival,
        uint64 facilityArrival,
        uint64 driverDeparture,
        uint64 facilityDeparture,
        uint32 revision
    ) internal {
        uint64 latest = driverDeparture > facilityDeparture ? driverDeparture : facilityDeparture;
        if (facilityArrival > latest) latest = facilityArrival;
        if (driverArrival > latest) latest = driverArrival;
        if (block.timestamp < latest) vm.warp(latest);
        SignedDockEvent[] memory events = new SignedDockEvent[](4);
        events[0] = dockEvent(driverKey, id, 1, 1, driverArrival, revision);
        events[1] = dockEvent(facilityKey, id, 1, 2, facilityArrival, revision);
        events[2] = dockEvent(driverKey, id, 2, 1, driverDeparture, revision);
        events[3] = dockEvent(facilityKey, id, 2, 2, facilityDeparture, revision);
        vm.prank(relayer);
        core.submitEvidence(id, events);
    }

    function grant(bytes32[] memory ids, uint128 perCall, uint128 total) internal returns (bytes32 grantId) {
        vm.prank(payer);
        grantId = core.grantAgent(
            agent, agentId, perCall, total, uint64(block.timestamp), uint64(block.timestamp + 7 days), ids
        );
    }

    function one(bytes32 id) internal pure returns (bytes32[] memory ids) {
        ids = new bytes32[](1);
        ids[0] = id;
    }
}
