import Foundation

enum StayMode: String, Codable, CaseIterable {
    case plan
    case actual
}

enum CapType: String, Codable, CaseIterable {
    case fixedTotal = "fixed_total"
    case singleEntry = "single_entry"
    case rollingWindow = "rolling_window"
    case crossJurisdictionSum = "cross_jurisdiction_sum"
    case pendingExtension = "pending_extension"

    var isSupportedFixedCap: Bool { self == .fixedTotal || self == .singleEntry }
}

enum CapBasis: String, Codable { case confirmed, unconfirmed }
enum PositiveDaysConfirmation: String, Codable { case confirmed, unconfirmed }
enum DayCountingConfirmation: String, Codable { case confirmed, unconfirmed, declined }

enum HistoryConfirmation: String, Codable {
    case confirmedComplete = "confirmed_complete"
    case confirmedNotApplicable = "confirmed_not_applicable"
    case confirmedDeduplicated = "confirmed_deduplicated"
    case unconfirmed
    case summaryUnconfirmed = "summary_unconfirmed"
}

enum ValidityScope: String, Codable, CaseIterable {
    case notApplicable = "not_applicable"
    case entryOnly = "entry_only"
    case exitDeadline = "exit_deadline"
    case unconfirmed
}

enum StayStatus: String, Codable {
    case invalid
    case needsReview = "needs_review"
    case over
    case atLimit = "at_limit"
    case within
}

struct StayTrip: Codable, Equatable {
    var entry: String
    var exit: String
    var timeZone: String

    enum CodingKeys: String, CodingKey {
        case entry, exit
        case timeZone = "time_zone"
    }
}

struct StayCap: Codable, Equatable {
    var type: CapType
    var days: Int
    var usedDays: Int?
    var samePermission: Bool?
    var windowDays: Int?
    var jurisdictions: [String]?
    var extensionStatus: String?

    enum CodingKeys: String, CodingKey {
        case type, days
        case usedDays = "used_days"
        case samePermission = "same_permission"
        case windowDays = "window_days"
        case jurisdictions
        case extensionStatus = "extension_status"
    }
}

struct StayConfirmations: Codable, Equatable {
    var capBasis: CapBasis
    var positiveIntegerDays: PositiveDaysConfirmation
    var inclusiveEntryExit: DayCountingConfirmation
    var history: HistoryConfirmation
    var validityScope: ValidityScope

    enum CodingKeys: String, CodingKey {
        case capBasis = "cap_basis"
        case positiveIntegerDays = "positive_integer_days"
        case inclusiveEntryExit = "inclusive_entry_exit"
        case history
        case validityScope = "validity_scope"
    }
}

struct StayValidity: Codable, Equatable {
    var entryDeadline: String?
    var exitDeadline: String?

    enum CodingKeys: String, CodingKey {
        case entryDeadline = "entry_deadline"
        case exitDeadline = "exit_deadline"
    }
}

struct StayHistoryRecord: Codable, Equatable {
    var kind: String
    var entry: String
    var exit: String
}

struct StayCheckInput: Codable, Equatable {
    var mode: StayMode
    var trip: StayTrip
    var cap: StayCap
    var confirmations: StayConfirmations
    var validity: StayValidity
    var historyRecords: [StayHistoryRecord]

    enum CodingKeys: String, CodingKey {
        case mode, trip, cap, confirmations, validity
        case historyRecords = "history_records"
    }
}

struct StayConflict: Codable, Equatable {
    let date: String
    let reason: String
}

struct StayCheckResult: Codable, Equatable {
    var id: String
    var mode: StayMode
    var status: StayStatus
    var entryDate: String?
    var exitDate: String?
    var timeZone: String
    var spanDays: Int?
    var remainingDays: Int?
    var overByDays: Int?
    var latestDepartureDate: String?
    var missing: [String]
    var unsupported: [String]
    var reasons: [String]
    var conflicts: [StayConflict]
    var firstConflictDate: String?
    var premise: String
    var message: String
    var review: [String]

    enum CodingKeys: String, CodingKey {
        case id, mode, status
        case entryDate = "entry_date"
        case exitDate = "exit_date"
        case timeZone = "time_zone"
        case spanDays = "span_days"
        case remainingDays = "remaining_days"
        case overByDays = "over_by_days"
        case latestDepartureDate = "latest_departure_date"
        case missing, unsupported, reasons, conflicts
        case firstConflictDate = "first_conflict_date"
        case premise, message, review
    }
}

struct StayVectorCase: Codable {
    var id: String
    var title: String
    var input: StayCheckInput
    var expected: StayCheckResult
}

struct StayVectorsDocument: Codable {
    var version: String
    var contractVersion: String
    var defaultYear: Int
    var statusVocabulary: [String]
    var cases: [StayVectorCase]
}
