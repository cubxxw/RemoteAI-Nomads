import Foundation

enum StayCalcMode: String, CaseIterable {
    case spanOnly = "只数天数"
    case quota = "额度试算"
}

struct StayHistoryRecordDraft: Identifiable, Equatable {
    let id = UUID()
    var entry: String = ""
    var exit: String = ""
}

extension CapType {
    var displayName: String {
        switch self {
        case .singleEntry: return "单次"
        case .fixedTotal: return "固定总额"
        case .rollingWindow: return "滚动 90/180"
        case .crossJurisdictionSum: return "不同辖区相加"
        case .pendingExtension: return "延期仅申请"
        }
    }

    var isUnsupported: Bool { !isSupportedFixedCap }
}

extension ValidityScope {
    var displayName: String {
        switch self {
        case .unconfirmed: return "未确认"
        case .notApplicable: return "不涉及有效期"
        case .entryOnly: return "仅限入境使用"
        case .exitDeadline: return "已确认离境上限"
        }
    }
}

extension HistoryConfirmation {
    var displayName: String {
        switch self {
        case .unconfirmed: return "未确认"
        case .confirmedComplete: return "已确认完整"
        case .confirmedDeduplicated: return "已确认汇总已去重"
        case .confirmedNotApplicable: return "单次明确不适用"
        case .summaryUnconfirmed: return "仅填汇总未确认去重"
        }
    }
}

struct StayCheckFormState {
    var mode: StayMode = .plan
    var calculation: StayCalcMode = .spanOnly
    var entry: String
    var exit: String
    var timeZoneLabel: String = "local"
    var cityName: String? = nil
    var capType: CapType = .singleEntry
    var daysText: String = "30"
    var usedDaysText: String = ""
    var samePermission: Bool = false
    var capBasis: Bool = false
    var positiveIntegerDays: Bool = false
    var inclusiveEntryExit: Bool = false
    var history: HistoryConfirmation = .unconfirmed
    var validityScope: ValidityScope = .unconfirmed
    var entryDeadline: String = ""
    var exitDeadline: String = ""
    var historyRecords: [StayHistoryRecordDraft] = []
    var trialBaselineExit: String? = nil

    init(city: City? = nil) {
        let today = LocalDate(date: Date()) ?? LocalDate(year: 2027, month: 3, day: 6)!
        self.entry = today.iso
        self.exit = (today.adding(days: 7) ?? today).iso
        if let city {
            self.timeZoneLabel = city.timezone
            self.cityName = city.name
        }
    }

    var trimmedEntry: String { entry.trimmingCharacters(in: .whitespacesAndNewlines) }
    var trimmedExit: String { exit.trimmingCharacters(in: .whitespacesAndNewlines) }

    var historyOptions: [HistoryConfirmation] {
        switch capType {
        case .singleEntry:
            return [.unconfirmed, .confirmedNotApplicable]
        case .fixedTotal:
            return [.unconfirmed, .confirmedComplete, .confirmedDeduplicated, .summaryUnconfirmed]
        default:
            return [.unconfirmed]
        }
    }

    mutating func selectCapType(_ newType: CapType) {
        capType = newType
        if !historyOptions.contains(history) {
            history = .unconfirmed
        }
    }

    func makeInput() -> StayCheckInput {
        let trimmedDays = daysText.trimmingCharacters(in: .whitespacesAndNewlines)
        let days = Int(trimmedDays) ?? 0
        let usedTrimmed = usedDaysText.trimmingCharacters(in: .whitespacesAndNewlines)
        let usedDays: Int? = capType == .fixedTotal ? (usedTrimmed.isEmpty ? nil : Int(usedTrimmed)) : nil
        let samePermissionValue: Bool? = capType == .fixedTotal ? samePermission : nil
        let cap = StayCap(
            type: capType,
            days: days,
            usedDays: usedDays,
            samePermission: samePermissionValue,
            windowDays: capType == .rollingWindow ? 180 : nil,
            jurisdictions: capType == .crossJurisdictionSum ? ["synthetic-a", "synthetic-b"] : nil,
            extensionStatus: capType == .pendingExtension ? "applied" : nil
        )
        let records: [StayHistoryRecord] = historyRecords.compactMap { draft in
            let e = draft.entry.trimmingCharacters(in: .whitespacesAndNewlines)
            let x = draft.exit.trimmingCharacters(in: .whitespacesAndNewlines)
            if e.isEmpty && x.isEmpty { return nil }
            return StayHistoryRecord(kind: "actual", entry: e, exit: x)
        }
        let entryDeadlineText = entryDeadline.trimmingCharacters(in: .whitespacesAndNewlines)
        let exitDeadlineText = exitDeadline.trimmingCharacters(in: .whitespacesAndNewlines)
        return StayCheckInput(
            mode: mode,
            trip: StayTrip(entry: trimmedEntry, exit: trimmedExit, timeZone: timeZoneLabel),
            cap: cap,
            confirmations: StayConfirmations(
                capBasis: capBasis ? .confirmed : .unconfirmed,
                positiveIntegerDays: positiveIntegerDays ? .confirmed : .unconfirmed,
                inclusiveEntryExit: inclusiveEntryExit ? .confirmed : .unconfirmed,
                history: history,
                validityScope: validityScope
            ),
            validity: StayValidity(
                entryDeadline: entryDeadlineText.isEmpty ? nil : entryDeadlineText,
                exitDeadline: exitDeadlineText.isEmpty ? nil : exitDeadlineText
            ),
            historyRecords: records
        )
    }

    func evaluate() -> StayCheckResult {
        StayCheckEngine.evaluate(id: "app", input: makeInput())
    }

    func spanOnlyResult() -> Result<Int, SpanError> {
        do {
            return .success(try LocalDate.span(entry: trimmedEntry, exit: trimmedExit, defaultYear: StayCheckEngine.defaultYear))
        } catch let error as SpanError {
            return .failure(error)
        } catch {
            return .failure(.reversed)
        }
    }

    mutating func stepExitBackOneDay() {
        if trialBaselineExit == nil { trialBaselineExit = exit }
        guard let current = LocalDate(parsing: trimmedExit, defaultYear: StayCheckEngine.defaultYear),
              let previous = current.adding(days: -1) else { return }
        exit = previous.iso
    }

    mutating func restoreTrialExit() {
        if let baseline = trialBaselineExit {
            exit = baseline
            trialBaselineExit = nil
        }
    }
}
