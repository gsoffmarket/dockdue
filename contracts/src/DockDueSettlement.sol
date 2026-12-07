// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {DetentionMath} from "./DetentionMath.sol";

/// ReceiveWithAuthorization is the EIP-3009 entry point tUSD8 exposes (USDC-style FiatToken v2).
interface IReceiveWithAuthorization {
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
}

/// AgentIdentityRegistry is the part of the ERC-8004-style registry on Aevum that a grant reads.
interface IAgentIdentityRegistry {
    function ownerOf(uint256 agentId) external view returns (address);
    function getAgentWallet(uint256 agentId) external view returns (address);
}

/// Terms are the detention terms both parties sign. Every field is fixed once funded.
/// The agreement id is the EIP-712 struct hash of the terms, so anyone can recompute it.
struct Terms {
    address payer;
    address carrierSigner;
    address beneficiary;
    address refundAddress;
    address driverSigner;
    address facilitySigner;
    address resolver;
    bytes32 stopRef;
    bytes32 policyHash;
    uint256 offerNonce;
    uint64 offerExpiry;
    uint64 appointmentAt;
    uint64 arrivalOpenAt;
    uint64 arrivalCloseAt;
    uint64 evidenceDeadline;
    uint8 anchorMode;
    uint8 roundingMode;
    uint32 freeSeconds;
    uint32 billableWindowSeconds;
    uint32 roundingIncrementSec;
    uint32 maxDwellSec;
    uint32 timeToleranceSec;
    uint32 challengeSeconds;
    uint32 resolutionWindowSec;
    uint128 rateMicrosPerHour;
    uint128 maxPayoutMicros;
    uint128 timeoutSplitMicros;
}

/// DockEvent is one signed statement about the stop: who saw the truck arrive or leave, and when.
struct DockEvent {
    bytes32 agreementId;
    uint8 eventType;
    uint8 role;
    uint64 occurredAt;
    bytes32 evidenceHash;
    uint32 revision;
}

/// SignedDockEvent pairs an event with the signature of the signer the terms name for its role.
struct SignedDockEvent {
    DockEvent ev;
    bytes signature;
}

/// Authorization carries a payer's EIP-3009 ReceiveWithAuthorization signature for the reserve.
struct Authorization {
    uint256 validAfter;
    uint256 validBefore;
    uint8 v;
    bytes32 r;
    bytes32 s;
}

/// DockDueSettlement holds detention reserves in tUSD8 and pays them out by the agreed terms.
///
/// Design. One immutable contract owns the whole money path: funding, evidence, the candidate
/// amount, the agent mandate, disputes and every terminal transfer. Splitting these into separate
/// contracts would make funding and refunds cross-contract and non-atomic for no gain. There is
/// no owner, no pause, no upgrade and no sweep: once funded, a reserve leaves only through one of
/// the terminal paths below, to the beneficiary and refund address the parties signed.
///
/// Lifecycle (on-chain states only; offers live off-chain until funded):
///   FUNDED    -> CANDIDATE        complete, matching driver and facility times
///   FUNDED    -> DISPUTED         either party, before the hard deadline
///   FUNDED    -> CLOSED_CANCELLED both parties sign, before the arrival window opens
///   FUNDED    -> CLOSED_TIMEOUT   no candidate by the hard deadline; pays the agreed timeout split
///   CANDIDATE -> FUNDED           both parties sign an evidence amendment
///   CANDIDATE -> DISPUTED         either party, before settlement
///   CANDIDATE -> CLOSED_PAID/ZERO the agent (within its grant) or either party, after the challenge
///   DISPUTED  -> CLOSED_RESOLVED  both parties, or the named resolver, sign an amount
///   DISPUTED  -> CLOSED_TIMEOUT   resolution deadline passes; pays the agreed timeout split
///
/// Trust. Signatures prove who stated a time, not that the truck was there. The tUSD8 issuer can
/// pause the token or blacklist an address; if a transfer fails the whole call reverts and the
/// reserve stays where it was.
contract DockDueSettlement is EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Status {
        None,
        Funded,
        Candidate,
        Disputed,
        ClosedPaid,
        ClosedZero,
        ClosedResolved,
        ClosedCancelled,
        ClosedTimeout
    }

    /// Reason codes returned by preview and carried in CandidateRecorded.
    uint8 public constant REASON_OK = 0;
    uint8 public constant REASON_MISSING = 1;
    uint8 public constant REASON_CONFLICT = 2;
    uint8 public constant REASON_OUT_OF_WINDOW = 3;
    uint8 public constant REASON_INVALID_STATE = 4;

    uint8 public constant EVENT_ARRIVAL = 1;
    uint8 public constant EVENT_DEPARTURE = 2;
    uint8 public constant ROLE_DRIVER = 1;
    uint8 public constant ROLE_FACILITY = 2;

    uint256 public constant MAX_EVENTS_PER_CALL = 8;
    uint256 public constant MAX_GRANT_SCOPE = 64;
    uint256 public constant MAX_LIFETIME = 90 days;

    bytes32 public constant UNRESOLVED_TIMEOUT = keccak256("UNRESOLVED_TIMEOUT");

    // If you change Terms, update TERMS_TYPE, web/src/lib/typed-data.ts and the deploy manifest together.
    bytes internal constant TERMS_TYPE =
        "Terms(address payer,address carrierSigner,address beneficiary,address refundAddress,address driverSigner,address facilitySigner,address resolver,bytes32 stopRef,bytes32 policyHash,uint256 offerNonce,uint64 offerExpiry,uint64 appointmentAt,uint64 arrivalOpenAt,uint64 arrivalCloseAt,uint64 evidenceDeadline,uint8 anchorMode,uint8 roundingMode,uint32 freeSeconds,uint32 billableWindowSeconds,uint32 roundingIncrementSec,uint32 maxDwellSec,uint32 timeToleranceSec,uint32 challengeSeconds,uint32 resolutionWindowSec,uint128 rateMicrosPerHour,uint128 maxPayoutMicros,uint128 timeoutSplitMicros)";
    bytes32 public constant TERMS_TYPEHASH = keccak256(TERMS_TYPE);
    bytes32 public constant ACCEPT_TYPEHASH =
        keccak256(abi.encodePacked("AcceptTerms(Terms terms)", TERMS_TYPE));
    bytes32 public constant DOCK_EVENT_TYPEHASH = keccak256(
        "DockEvent(bytes32 agreementId,uint8 eventType,uint8 role,uint64 occurredAt,bytes32 evidenceHash,uint32 revision)"
    );
    bytes32 public constant AMENDMENT_TYPEHASH =
        keccak256("EvidenceAmendment(bytes32 agreementId,uint32 fromRevision)");
    bytes32 public constant CANCELLATION_TYPEHASH = keccak256("Cancellation(bytes32 agreementId)");
    bytes32 public constant RESOLUTION_TYPEHASH = keccak256(
        "Resolution(bytes32 agreementId,uint128 payoutMicros,bytes32 reasonHash,uint64 resolutionDeadline)"
    );

    /// State is the mutable part of an agreement.
    struct State {
        Status status;
        uint32 revision;
        uint64 fundedAt;
        uint64 challengeEnd;
        uint64 resolutionDeadline;
        uint64 arrival;
        uint64 departure;
        uint128 reserve;
        uint128 payout;
    }

    struct Grant {
        address payer;
        address agent;
        uint256 agentId;
        uint128 perCallCapMicros;
        uint128 totalCapMicros;
        uint128 spentMicros;
        uint64 validFrom;
        uint64 validUntil;
        bool revoked;
    }

    IERC20 public immutable token;
    IAgentIdentityRegistry public immutable identityRegistry;

    /// totalReserved is the sum of every live reserve. token.balanceOf(this) >= totalReserved always.
    uint256 public totalReserved;

    mapping(bytes32 id => Terms) internal _terms;
    mapping(bytes32 id => State) internal _state;
    // facts[id][revision] = occurredAt per slot: arrival/driver, arrival/facility, departure/driver, departure/facility.
    mapping(bytes32 id => mapping(uint32 revision => uint64[4])) internal _facts;
    mapping(address payer => mapping(uint256 nonce => bool)) public offerNonceUsed;
    mapping(bytes32 grantId => Grant) internal _grants;
    mapping(bytes32 grantId => mapping(bytes32 id => bool)) public grantCovers;
    mapping(address payer => uint256) public grantNonce;

    event AgreementFunded(
        bytes32 indexed id,
        address indexed payer,
        address indexed carrierSigner,
        uint128 reserve,
        bool gasless
    );
    event OfferInvalidated(address indexed payer, uint256 nonce);
    event EvidenceAccepted(
        bytes32 indexed id,
        uint8 eventType,
        uint8 role,
        uint32 revision,
        uint64 occurredAt,
        bytes32 evidenceHash
    );
    event EvidenceAmended(bytes32 indexed id, uint32 fromRevision, uint32 toRevision);
    event CandidateRecorded(
        bytes32 indexed id,
        uint32 revision,
        uint64 arrival,
        uint64 departure,
        uint128 payout,
        uint64 challengeEnd
    );
    event AgentGranted(
        bytes32 indexed grantId,
        address indexed payer,
        address indexed agent,
        uint256 agentId,
        uint128 perCallCapMicros,
        uint128 totalCapMicros,
        uint64 validUntil
    );
    event AgentScopeAdded(bytes32 indexed grantId, bytes32 indexed id);
    event AgentRevoked(bytes32 indexed grantId);
    event AgentSpent(bytes32 indexed grantId, bytes32 indexed id, uint128 amount, uint128 spentMicros);
    event DisputeOpened(
        bytes32 indexed id, address indexed by, bytes32 reasonHash, uint64 resolutionDeadline
    );
    event AgreementClosed(
        bytes32 indexed id,
        Status status,
        uint128 payout,
        uint128 refund,
        address beneficiary,
        address refundAddress,
        bytes32 reasonHash
    );

    error InvalidTerms(string field);
    error Unauthorized();
    error OfferExpired();
    error NonceUsed();
    error AlreadyFunded();
    error InvalidSignature();
    error InvalidEvidence();
    error EvidenceAlreadyRecorded();
    error EvidenceIncomplete(uint8 reason);
    error InvalidState();
    error WrongVersion();
    error ChallengeActive();
    error GrantInactive();
    error ScopeViolation();
    error CapExceeded();
    error IdentityMismatch();
    error DeadlineNotReached();
    error DeadlinePassed();
    error TransferMismatch();

    constructor(IERC20 token_, IAgentIdentityRegistry identityRegistry_) EIP712("DockDue", "1") {
        if (address(token_) == address(0) || address(identityRegistry_) == address(0)) {
            revert InvalidTerms("constructor");
        }
        token = token_;
        identityRegistry = identityRegistry_;
    }

    // Funding

    /// fund reserves the cap from the payer's own allowance. Sending the transaction is the payer's acceptance.
    function fund(Terms calldata t, bytes calldata carrierSig) external nonReentrant returns (bytes32 id) {
        if (msg.sender != t.payer) revert Unauthorized();
        id = _open(t, carrierSig, false);
        _pull(t.maxPayoutMicros, t.payer);
    }

    /// fundWithAuthorization reserves the cap with one off-chain payer signature and no payer gas.
    ///
    /// The payer signs tUSD8's ReceiveWithAuthorization with nonce keccak256(id, offerNonce). The id is
    /// the hash of the full terms, so that one signature both moves the reserve and accepts the exact
    /// terms. receiveWithAuthorization (not transferWithAuthorization) means only this contract can use
    /// it, so a relayer that sees it in the mempool cannot redirect the funds. Anyone may submit.
    function fundWithAuthorization(Terms calldata t, bytes calldata carrierSig, Authorization calldata auth)
        external
        nonReentrant
        returns (bytes32 id)
    {
        id = _open(t, carrierSig, true);
        uint256 before = token.balanceOf(address(this));
        IReceiveWithAuthorization(address(token))
            .receiveWithAuthorization(
                t.payer,
                address(this),
                t.maxPayoutMicros,
                auth.validAfter,
                auth.validBefore,
                fundingNonce(id, t.offerNonce),
                auth.v,
                auth.r,
                auth.s
            );
        if (token.balanceOf(address(this)) - before != t.maxPayoutMicros) revert TransferMismatch();
    }

    /// invalidateOffer burns an offer nonce so a signed but unfunded offer can never be funded.
    function invalidateOffer(uint256 offerNonce) external {
        offerNonceUsed[msg.sender][offerNonce] = true;
        emit OfferInvalidated(msg.sender, offerNonce);
    }

    function _open(Terms calldata t, bytes calldata carrierSig, bool gasless) internal returns (bytes32 id) {
        _validate(t);
        id = hashTerms(t);
        if (_state[id].status != Status.None) revert AlreadyFunded();
        if (offerNonceUsed[t.payer][t.offerNonce]) revert NonceUsed();
        bytes32 acceptDigest = _hashTypedDataV4(keccak256(abi.encode(ACCEPT_TYPEHASH, id)));
        if (!SignatureChecker.isValidSignatureNow(t.carrierSigner, acceptDigest, carrierSig)) {
            revert InvalidSignature();
        }

        offerNonceUsed[t.payer][t.offerNonce] = true;
        _terms[id] = t;
        State storage s = _state[id];
        s.status = Status.Funded;
        s.fundedAt = uint64(block.timestamp);
        s.reserve = t.maxPayoutMicros;
        totalReserved += t.maxPayoutMicros;
        emit AgreementFunded(id, t.payer, t.carrierSigner, t.maxPayoutMicros, gasless);
    }

    function _pull(uint128 amount, address from) internal {
        uint256 before = token.balanceOf(address(this));
        token.safeTransferFrom(from, address(this), amount);
        if (token.balanceOf(address(this)) - before != amount) revert TransferMismatch();
    }

    function _validate(Terms calldata t) internal view {
        if (
            t.payer == address(0) || t.carrierSigner == address(0) || t.beneficiary == address(0)
                || t.refundAddress == address(0) || t.driverSigner == address(0)
                || t.facilitySigner == address(0)
        ) revert InvalidTerms("zero address");
        if (t.payer == t.carrierSigner) revert InvalidTerms("payer is carrier");
        if (t.driverSigner == t.facilitySigner) revert InvalidTerms("driver is facility");
        if (t.resolver != address(0) && (t.resolver == t.payer || t.resolver == t.carrierSigner)) {
            revert InvalidTerms("resolver is a party");
        }
        if (block.timestamp > t.offerExpiry) revert OfferExpired();
        // Funding must come before the stop can start; no retroactive reserves.
        if (!(t.offerExpiry <= t.arrivalOpenAt && block.timestamp < t.arrivalOpenAt)) {
            revert InvalidTerms("window open");
        }
        if (!(t.arrivalOpenAt <= t.appointmentAt && t.appointmentAt <= t.arrivalCloseAt)) {
            revert InvalidTerms("appointment");
        }
        if (t.maxDwellSec == 0 || uint256(t.arrivalCloseAt) + t.maxDwellSec > t.evidenceDeadline) {
            revert InvalidTerms("evidence deadline");
        }
        if (t.resolutionWindowSec == 0) revert InvalidTerms("resolution window");
        if (
            uint256(t.evidenceDeadline) + t.challengeSeconds + t.resolutionWindowSec - block.timestamp
                > MAX_LIFETIME
        ) revert InvalidTerms("lifetime");
        if (t.anchorMode > DetentionMath.ANCHOR_LATER_OF) revert InvalidTerms("anchor");
        if (t.roundingMode > DetentionMath.ROUND_NEAREST) revert InvalidTerms("rounding");
        if (t.billableWindowSeconds == 0 || t.rateMicrosPerHour == 0 || t.maxPayoutMicros == 0) {
            revert InvalidTerms("amounts");
        }
        if (t.roundingMode == DetentionMath.ROUND_PRORATE) {
            if (t.roundingIncrementSec != 1) revert InvalidTerms("increment");
        } else if (t.roundingIncrementSec == 0 || t.roundingIncrementSec > t.billableWindowSeconds) {
            revert InvalidTerms("increment");
        }
        if (t.maxPayoutMicros > DetentionMath.maxFormulaPayout(t.rateMicrosPerHour, t.billableWindowSeconds))
        {
            revert InvalidTerms("cap above formula");
        }
        if (t.timeoutSplitMicros > t.maxPayoutMicros) revert InvalidTerms("timeout split");
    }

    // Evidence

    /// submitEvidence records signed arrival and departure times. Anyone may relay valid signatures.
    function submitEvidence(bytes32 id, SignedDockEvent[] calldata events) external {
        State storage s = _state[id];
        if (s.status != Status.Funded) revert InvalidState();
        Terms storage t = _terms[id];
        if (block.timestamp > t.evidenceDeadline) revert DeadlinePassed();
        if (events.length == 0 || events.length > MAX_EVENTS_PER_CALL) revert InvalidEvidence();

        uint64[4] storage facts = _facts[id][s.revision];
        for (uint256 i; i < events.length; ++i) {
            DockEvent calldata ev = events[i].ev;
            if (ev.agreementId != id || ev.revision != s.revision) revert InvalidEvidence();
            if (ev.occurredAt < s.fundedAt || ev.occurredAt > block.timestamp) revert InvalidEvidence();
            uint256 slot = _slot(ev.eventType, ev.role);
            if (facts[slot] != 0) revert EvidenceAlreadyRecorded();

            address signer = ev.role == ROLE_DRIVER ? t.driverSigner : t.facilitySigner;
            bytes32 digest = _hashTypedDataV4(
                keccak256(
                    abi.encode(
                        DOCK_EVENT_TYPEHASH,
                        ev.agreementId,
                        ev.eventType,
                        ev.role,
                        ev.occurredAt,
                        ev.evidenceHash,
                        ev.revision
                    )
                )
            );
            if (!SignatureChecker.isValidSignatureNow(signer, digest, events[i].signature)) {
                revert InvalidSignature();
            }

            facts[slot] = ev.occurredAt;
            emit EvidenceAccepted(id, ev.eventType, ev.role, ev.revision, ev.occurredAt, ev.evidenceHash);
        }
    }

    /// recordCandidate fixes the payable amount once all four times are in and agree. Anyone may call it;
    /// it moves no money.
    function recordCandidate(bytes32 id, uint32 expectedRevision) external {
        State storage s = _state[id];
        if (s.status != Status.Funded) revert InvalidState();
        if (s.revision != expectedRevision) revert WrongVersion();
        Terms storage t = _terms[id];
        if (block.timestamp > t.evidenceDeadline) revert DeadlinePassed();

        (uint8 reason, uint128 amount, uint64 arrival, uint64 departure) = _evaluate(id, s.revision);
        if (reason != REASON_OK) revert EvidenceIncomplete(reason);

        s.status = Status.Candidate;
        s.arrival = arrival;
        s.departure = departure;
        s.payout = amount;
        s.challengeEnd = uint64(block.timestamp) + t.challengeSeconds;
        emit CandidateRecorded(id, s.revision, arrival, departure, amount, s.challengeEnd);
    }

    /// amendEvidence starts a new evidence revision when both parties agree the recorded times were wrong.
    /// Old facts stay readable; the candidate, if any, is discarded and the challenge restarts later.
    function amendEvidence(bytes32 id, bytes calldata payerSig, bytes calldata carrierSig) external {
        State storage s = _state[id];
        if (s.status != Status.Funded && s.status != Status.Candidate) revert InvalidState();
        Terms storage t = _terms[id];
        if (block.timestamp > t.evidenceDeadline) revert DeadlinePassed();
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(AMENDMENT_TYPEHASH, id, s.revision)));
        _requireBothParties(t, digest, payerSig, carrierSig);

        uint32 from = s.revision;
        s.revision = from + 1;
        s.status = Status.Funded;
        s.challengeEnd = 0;
        s.arrival = 0;
        s.departure = 0;
        s.payout = 0;
        emit EvidenceAmended(id, from, from + 1);
    }

    function _evaluate(bytes32 id, uint32 revision)
        internal
        view
        returns (uint8 reason, uint128 amount, uint64 arrival, uint64 departure)
    {
        uint64[4] storage f = _facts[id][revision];
        if (f[0] == 0 || f[1] == 0 || f[2] == 0 || f[3] == 0) return (REASON_MISSING, 0, 0, 0);
        Terms storage t = _terms[id];
        if (_gap(f[0], f[1]) > t.timeToleranceSec || _gap(f[2], f[3]) > t.timeToleranceSec) {
            return (REASON_CONFLICT, 0, 0, 0);
        }
        // The facility's gate time is canonical once the driver's statement agrees within tolerance.
        arrival = f[1];
        departure = f[3];
        if (arrival < t.arrivalOpenAt || arrival > t.arrivalCloseAt) return (REASON_OUT_OF_WINDOW, 0, 0, 0);
        if (departure < arrival || departure - arrival > t.maxDwellSec) {
            return (REASON_OUT_OF_WINDOW, 0, 0, 0);
        }
        amount = DetentionMath.payout(_policy(t), arrival, departure);
    }

    // Agent mandate

    /// grantAgent lets one agent account settle the listed agreements, within per-call and total caps,
    /// until validUntil. The agent must hold or be the wallet of agentId in the identity registry.
    /// The agent can never change who is paid: settlement pays the signed beneficiary.
    function grantAgent(
        address agent,
        uint256 agentId,
        uint128 perCallCapMicros,
        uint128 totalCapMicros,
        uint64 validFrom,
        uint64 validUntil,
        bytes32[] calldata agreementIds
    ) external returns (bytes32 grantId) {
        if (agent == address(0) || agent == msg.sender) {
            revert InvalidTerms("agent");
        }
        if (perCallCapMicros == 0 || perCallCapMicros > totalCapMicros) revert InvalidTerms("caps");
        if (validUntil <= validFrom || validUntil <= block.timestamp) revert InvalidTerms("validity");
        // An empty scope is allowed: the payer can grant first and add agreements as they are funded.
        if (agreementIds.length > MAX_GRANT_SCOPE) revert InvalidTerms("scope");
        if (identityRegistry.ownerOf(agentId) != agent && identityRegistry.getAgentWallet(agentId) != agent) {
            revert IdentityMismatch();
        }

        grantId =
            keccak256(abi.encode(msg.sender, agent, grantNonce[msg.sender]++, block.chainid, address(this)));
        _grants[grantId] = Grant({
            payer: msg.sender,
            agent: agent,
            agentId: agentId,
            perCallCapMicros: perCallCapMicros,
            totalCapMicros: totalCapMicros,
            spentMicros: 0,
            validFrom: validFrom,
            validUntil: validUntil,
            revoked: false
        });
        emit AgentGranted(grantId, msg.sender, agent, agentId, perCallCapMicros, totalCapMicros, validUntil);
        _addScope(grantId, agreementIds);
    }

    /// addGrantScope adds agreements to a live grant. Caps and expiry do not change.
    function addGrantScope(bytes32 grantId, bytes32[] calldata agreementIds) external {
        Grant storage g = _grants[grantId];
        if (g.payer != msg.sender) revert Unauthorized();
        if (g.revoked) revert GrantInactive();
        if (agreementIds.length == 0 || agreementIds.length > MAX_GRANT_SCOPE) revert InvalidTerms("scope");
        _addScope(grantId, agreementIds);
    }

    /// revokeAgent stops the agent. Agreements stay funded and either party can still settle them.
    function revokeAgent(bytes32 grantId) external {
        Grant storage g = _grants[grantId];
        if (g.payer != msg.sender) revert Unauthorized();
        g.revoked = true;
        emit AgentRevoked(grantId);
    }

    function _addScope(bytes32 grantId, bytes32[] calldata agreementIds) internal {
        for (uint256 i; i < agreementIds.length; ++i) {
            grantCovers[grantId][agreementIds[i]] = true;
            emit AgentScopeAdded(grantId, agreementIds[i]);
        }
    }

    // Settlement

    /// settle is the agent's only power: close a candidate the grant covers. The amount comes from the
    /// recorded candidate, never from the caller, and goes to the signed beneficiary.
    function settle(bytes32 id, bytes32 grantId, uint32 expectedRevision) external nonReentrant {
        Grant storage g = _grants[grantId];
        if (msg.sender != g.agent) revert Unauthorized();
        if (g.revoked || block.timestamp < g.validFrom || block.timestamp > g.validUntil) {
            revert GrantInactive();
        }
        if (!grantCovers[grantId][id] || _terms[id].payer != g.payer) revert ScopeViolation();

        State storage s = _requireSettleable(id, expectedRevision);
        uint128 amount = s.payout;
        if (amount > g.perCallCapMicros || g.spentMicros + amount > g.totalCapMicros) revert CapExceeded();
        g.spentMicros += amount;
        emit AgentSpent(grantId, id, amount, g.spentMicros);
        _close(id, amount == 0 ? Status.ClosedZero : Status.ClosedPaid, amount, bytes32(0));
    }

    /// settleManual lets the payer or the carrier close a candidate themselves, with or without an agent.
    /// A valid candidate never becomes unclaimable because a grant expired or was revoked.
    function settleManual(bytes32 id, uint32 expectedRevision) external nonReentrant {
        Terms storage t = _terms[id];
        if (msg.sender != t.payer && msg.sender != t.carrierSigner) revert Unauthorized();
        State storage s = _requireSettleable(id, expectedRevision);
        uint128 amount = s.payout;
        _close(id, amount == 0 ? Status.ClosedZero : Status.ClosedPaid, amount, bytes32(0));
    }

    function _requireSettleable(bytes32 id, uint32 expectedRevision) internal view returns (State storage s) {
        s = _state[id];
        if (s.status != Status.Candidate) revert InvalidState();
        if (s.revision != expectedRevision) revert WrongVersion();
        if (block.timestamp < s.challengeEnd) revert ChallengeActive();
    }

    // Disputes, cancellation and timeout

    /// openDispute freezes settlement. Funds stay reserved until a signed resolution or the timeout.
    function openDispute(bytes32 id, bytes32 reasonHash) external {
        State storage s = _state[id];
        Terms storage t = _terms[id];
        if (msg.sender != t.payer && msg.sender != t.carrierSigner) revert Unauthorized();
        if (s.status != Status.Funded && s.status != Status.Candidate) revert InvalidState();
        uint256 hard = _hardDeadline(t);
        if (block.timestamp >= hard) revert DeadlinePassed();

        uint256 deadline =
            Math.min(hard, Math.max(t.evidenceDeadline, block.timestamp) + t.resolutionWindowSec);
        s.status = Status.Disputed;
        s.resolutionDeadline = uint64(deadline);
        emit DisputeOpened(id, msg.sender, reasonHash, uint64(deadline));
    }

    /// resolve closes a dispute at a signed amount: both parties agree, or the resolver they named decides.
    /// Destinations cannot change and the amount cannot exceed the reserve.
    function resolve(
        bytes32 id,
        uint128 payoutMicros,
        bytes32 reasonHash,
        bytes calldata payerSig,
        bytes calldata carrierSig,
        bytes calldata resolverSig
    ) external nonReentrant {
        State storage s = _state[id];
        Terms storage t = _terms[id];
        if (s.status != Status.Disputed) revert InvalidState();
        if (block.timestamp > s.resolutionDeadline) revert DeadlinePassed();
        if (payoutMicros > s.reserve) revert CapExceeded();

        bytes32 digest = _hashTypedDataV4(
            keccak256(abi.encode(RESOLUTION_TYPEHASH, id, payoutMicros, reasonHash, s.resolutionDeadline))
        );
        bool byParties = SignatureChecker.isValidSignatureNow(t.payer, digest, payerSig)
            && SignatureChecker.isValidSignatureNow(t.carrierSigner, digest, carrierSig);
        bool byResolver =
            t.resolver != address(0) && SignatureChecker.isValidSignatureNow(t.resolver, digest, resolverSig);
        if (!byParties && !byResolver) revert InvalidSignature();
        _close(id, Status.ClosedResolved, payoutMicros, reasonHash);
    }

    /// cancelBeforeArrival returns the full reserve when both parties call the stop off before it starts.
    function cancelBeforeArrival(bytes32 id, bytes calldata payerSig, bytes calldata carrierSig)
        external
        nonReentrant
    {
        State storage s = _state[id];
        Terms storage t = _terms[id];
        if (s.status != Status.Funded) revert InvalidState();
        if (block.timestamp >= t.arrivalOpenAt) revert DeadlinePassed();
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(CANCELLATION_TYPEHASH, id)));
        _requireBothParties(t, digest, payerSig, carrierSig);
        _close(id, Status.ClosedCancelled, 0, bytes32(0));
    }

    /// timeout ends an agreement nobody resolved in time, paying the timeout split both parties signed.
    /// Anyone may call it. A recorded candidate is never timed out: it stays payable.
    function timeout(bytes32 id) external nonReentrant {
        State storage s = _state[id];
        Terms storage t = _terms[id];
        if (s.status == Status.Disputed) {
            if (block.timestamp <= s.resolutionDeadline) revert DeadlineNotReached();
        } else if (s.status == Status.Funded) {
            if (block.timestamp <= _hardDeadline(t)) revert DeadlineNotReached();
        } else {
            revert InvalidState();
        }
        _close(id, Status.ClosedTimeout, t.timeoutSplitMicros, UNRESOLVED_TIMEOUT);
    }

    function _close(bytes32 id, Status status, uint128 payoutMicros, bytes32 reasonHash) internal {
        State storage s = _state[id];
        Terms storage t = _terms[id];
        uint128 reserve = s.reserve;
        assert(payoutMicros <= reserve);
        uint128 refund = reserve - payoutMicros;

        s.status = status;
        s.payout = payoutMicros;
        s.reserve = 0;
        totalReserved -= reserve;

        if (payoutMicros > 0) token.safeTransfer(t.beneficiary, payoutMicros);
        if (refund > 0) token.safeTransfer(t.refundAddress, refund);
        emit AgreementClosed(id, status, payoutMicros, refund, t.beneficiary, t.refundAddress, reasonHash);
    }

    function _requireBothParties(
        Terms storage t,
        bytes32 digest,
        bytes calldata payerSig,
        bytes calldata carrierSig
    ) internal view {
        if (
            !SignatureChecker.isValidSignatureNow(t.payer, digest, payerSig)
                || !SignatureChecker.isValidSignatureNow(t.carrierSigner, digest, carrierSig)
        ) revert InvalidSignature();
    }

    // Views

    /// hashTerms returns the agreement id: the EIP-712 struct hash of the terms.
    function hashTerms(Terms calldata t) public pure returns (bytes32) {
        return keccak256(abi.encode(TERMS_TYPEHASH, t));
    }

    /// fundingNonce is the EIP-3009 nonce a payer signs to fund agreement id.
    function fundingNonce(bytes32 id, uint256 offerNonce) public pure returns (bytes32) {
        return keccak256(abi.encode(id, offerNonce));
    }

    /// acceptDigest is the EIP-712 digest the carrier signs to accept terms with this id.
    function acceptDigest(bytes32 id) external view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(ACCEPT_TYPEHASH, id)));
    }

    function getTerms(bytes32 id) external view returns (Terms memory) {
        return _terms[id];
    }

    function getState(bytes32 id) external view returns (State memory) {
        return _state[id];
    }

    function getGrant(bytes32 grantId) external view returns (Grant memory) {
        return _grants[grantId];
    }

    /// getFacts returns the recorded times for a revision: arrival by driver and facility, then departure.
    function getFacts(bytes32 id, uint32 revision) external view returns (uint64[4] memory) {
        return _facts[id][revision];
    }

    /// preview evaluates the current evidence without changing state. A nonzero reason means no amount is due yet.
    function preview(bytes32 id) external view returns (uint8 reason, uint128 payoutMicros) {
        State storage s = _state[id];
        if (s.status == Status.Candidate) return (REASON_OK, s.payout);
        if (s.status != Status.Funded) return (REASON_INVALID_STATE, 0);
        (reason, payoutMicros,,) = _evaluate(id, s.revision);
    }

    /// hardDeadline is when an agreement without a candidate may be timed out.
    function hardDeadline(bytes32 id) external view returns (uint256) {
        return _hardDeadline(_terms[id]);
    }

    function _hardDeadline(Terms storage t) internal view returns (uint256) {
        return uint256(t.evidenceDeadline) + t.challengeSeconds + t.resolutionWindowSec;
    }

    function _policy(Terms storage t) internal view returns (DetentionMath.Policy memory) {
        return DetentionMath.Policy({
            anchorMode: t.anchorMode,
            roundingMode: t.roundingMode,
            appointmentAt: t.appointmentAt,
            freeSeconds: t.freeSeconds,
            billableWindowSeconds: t.billableWindowSeconds,
            roundingIncrementSec: t.roundingIncrementSec,
            rateMicrosPerHour: t.rateMicrosPerHour,
            maxPayoutMicros: t.maxPayoutMicros
        });
    }

    function _slot(uint8 eventType, uint8 role) internal pure returns (uint256) {
        if (
            (eventType != EVENT_ARRIVAL && eventType != EVENT_DEPARTURE)
                || (role != ROLE_DRIVER && role != ROLE_FACILITY)
        ) {
            revert InvalidEvidence();
        }
        return (eventType - 1) * 2 + (role - 1);
    }

    function _gap(uint64 a, uint64 b) internal pure returns (uint256) {
        return a > b ? a - b : b - a;
    }
}
