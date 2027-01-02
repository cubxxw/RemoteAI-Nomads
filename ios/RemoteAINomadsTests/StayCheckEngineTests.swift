import XCTest
@testable import RemoteAINomads

final class StayCheckEngineTests: XCTestCase {
    private func loadVectors() throws -> StayVectorsDocument {
        let bundle = Bundle(for: StayCheckEngineTests.self)
        let url = try XCTUnwrap(bundle.url(forResource: "stay_check_vectors", withExtension: "json"))
        let data = try Data(contentsOf: url)
        return try JSONDecoder().decode(StayVectorsDocument.self, from: data)
    }

    func testAllSyntheticVectorsMatchPythonContract() throws {
        let document = try loadVectors()
        XCTAssertEqual(document.version, "1.0.0")
        XCTAssertEqual(document.contractVersion, "1")
        XCTAssertEqual(document.cases.count, 25)
        XCTAssertEqual(document.statusVocabulary, StayCheckEngine.statusVocabulary)
        var failures: [String] = []
        for vector in document.cases {
            let computed = StayCheckEngine.evaluate(id: vector.id, input: vector.input, defaultYear: document.defaultYear)
            if computed != vector.expected {
                failures.append("\(vector.id): expected=\(vector.expected) computed=\(computed)")
            }
        }
        XCTAssertTrue(failures.isEmpty, failures.joined(separator: "\n"))
    }

    func testRepresentativeCasesExplicitly() throws {
        let doc = try loadVectors()
        func expected(_ id: String) throws -> StayCheckResult {
            try XCTUnwrap(doc.cases.first { $0.id == id }?.expected)
        }
        let s01 = try expected("S01")
        XCTAssertEqual(s01.status, .over)
        XCTAssertEqual(s01.spanDays, 13)
        XCTAssertEqual(s01.overByDays, 1)
        XCTAssertEqual(s01.remainingDays, 0)
        XCTAssertEqual(s01.latestDepartureDate, "2027-03-17")
        XCTAssertEqual(s01.firstConflictDate, "2027-03-18")
        let s02 = try expected("S02")
        XCTAssertEqual(s02.status, .atLimit)
        XCTAssertEqual(s02.remainingDays, 0)
        let s03 = try expected("S03")
        XCTAssertEqual(s03.status, .within)
        XCTAssertEqual(s03.remainingDays, 1)
        let s08 = try expected("S08")
        XCTAssertEqual(s08.spanDays, 3)
        XCTAssertEqual(s08.timeZone, "America/New_York")
        let s09b = try expected("S09b")
        XCTAssertEqual(s09b.status, .invalid)
        XCTAssertNil(s09b.spanDays)
        XCTAssertNil(s09b.latestDepartureDate)
        let s10 = try expected("S10")
        XCTAssertNil(s10.latestDepartureDate)
        let s11a = try expected("S11a")
        XCTAssertEqual(s11a.status, .needsReview)
        XCTAssertNil(s11a.remainingDays)
        XCTAssertTrue(s11a.message.hasPrefix("待核：缺有效期用途，暂不试算"))
        let s12a = try expected("S12a")
        XCTAssertEqual(s12a.status, .within)
        XCTAssertEqual(s12a.spanDays, 5)
        XCTAssertEqual(s12a.latestDepartureDate, "2027-03-15")
        let s12b = try expected("S12b")
        XCTAssertEqual(s12b.status, .over)
        XCTAssertEqual(s12b.firstConflictDate, "2027-03-10")
        let s13a = try expected("S13a")
        XCTAssertEqual(s13a.unsupported, ["rolling_window"])
    }

    func testSpanOnlyAndInvalidInputs() throws {
        XCTAssertEqual(try LocalDate.span(entry: "03-06", exit: "03-18"), 13)
        XCTAssertEqual(try LocalDate.span(entry: "07-02", exit: "07-02"), 1)
        XCTAssertEqual(try LocalDate.span(entry: "2028-02-28", exit: "2028-03-01"), 3)
        XCTAssertEqual(try LocalDate.span(entry: "2026-12-31", exit: "2027-01-02"), 3)
        XCTAssertEqual(try LocalDate.span(entry: "2027-03-13", exit: "2027-03-15"), 3)
        XCTAssertThrowsError(try LocalDate.span(entry: "03-18", exit: "03-06"))
        XCTAssertThrowsError(try LocalDate.span(entry: "2027-02-29", exit: "03-05"))
        XCTAssertNil(LocalDate(parsing: "2027-02-29", defaultYear: 2027))
        XCTAssertNil(LocalDate(parsing: "2027/03/06", defaultYear: 2027))
    }

    func testPlanAndActualModesSeparation() throws {
        let doc = try loadVectors()
        let s04 = try XCTUnwrap(doc.cases.first { $0.id == "S04" })
        var actualInput = s04.input
        actualInput.mode = .actual
        let actual = StayCheckEngine.evaluate(id: "ACTUAL", input: actualInput)
        XCTAssertEqual(actual.mode, .actual)
        XCTAssertEqual(actual.status, .atLimit)
        XCTAssertTrue(actualInput.historyRecords.isEmpty)
        let plan = StayCheckEngine.evaluate(id: "PLAN", input: s04.input)
        XCTAssertEqual(plan.mode, .plan)
        XCTAssertEqual(plan.status, .atLimit)
    }

    func testExitDeadlineBeforeEntryMatchesContractPlaceholder() {
        let input = StayCheckInput(
            mode: .plan,
            trip: StayTrip(entry: "2027-03-06", exit: "2027-03-15", timeZone: "local"),
            cap: StayCap(type: .singleEntry, days: 14, usedDays: nil, samePermission: nil, windowDays: nil, jurisdictions: nil, extensionStatus: nil),
            confirmations: StayConfirmations(
                capBasis: .confirmed,
                positiveIntegerDays: .confirmed,
                inclusiveEntryExit: .confirmed,
                history: .confirmedNotApplicable,
                validityScope: .exitDeadline
            ),
            validity: StayValidity(entryDeadline: nil, exitDeadline: "2027-03-05"),
            historyRecords: []
        )
        let result = StayCheckEngine.evaluate(id: "EARLY", input: input)
        XCTAssertEqual(result.status, .over)
        XCTAssertNil(result.latestDepartureDate)
        XCTAssertEqual(result.reasons, ["exit_deadline_exceeded"])
        XCTAssertEqual(
            result.message,
            "按你确认的条件试算：共10天，单次上限内余4天，但已确认离境上限 2027-03-05 被超过10天（首次冲突日 2027-03-06）；受该上限约束最晚离境日 None。非官方裁决。"
        )
        XCTAssertFalse(result.message.contains("nil"))
    }

    func testLocalDateUsesRequestedTimeZone() throws {
        let date = try XCTUnwrap(ISO8601DateFormatter().date(from: "2027-01-01T23:30:00Z"))
        XCTAssertEqual(LocalDate.localDate(from: date, timeZone: try XCTUnwrap(TimeZone(identifier: "Asia/Shanghai")))?.iso, "2027-01-02")
        XCTAssertEqual(LocalDate.localDate(from: date, timeZone: try XCTUnwrap(TimeZone(identifier: "UTC")))?.iso, "2027-01-01")
    }

    func testOverStatusTitleReflectsConflictReason() {
        XCTAssertEqual(StayDisplayText.statusTitle(status: .over, reasons: ["cap_exceeded"]), "超出所填上限")
        XCTAssertEqual(StayDisplayText.statusTitle(status: .over, reasons: ["exit_deadline_exceeded"]), "超出已确认离境上限")
        XCTAssertEqual(StayDisplayText.statusTitle(status: .over, reasons: ["entry_deadline_exceeded"]), "超过已确认入境截止")
        XCTAssertEqual(StayDisplayText.statusTitle(status: .over, reasons: ["history_duplicate"]), "与已确认条件冲突")
    }

    func testFormStateBuildsExpectedS01Input() {
        var state = StayCheckFormState()
        state.calculation = .quota
        state.entry = "2027-03-06"
        state.exit = "2027-03-18"
        state.selectCapType(.fixedTotal)
        state.daysText = "14"
        state.usedDaysText = "2"
        state.samePermission = true
        state.capBasis = true
        state.positiveIntegerDays = true
        state.inclusiveEntryExit = true
        state.history = .confirmedComplete
        state.validityScope = .notApplicable
        let result = state.evaluate()
        XCTAssertEqual(result.status, .over)
        XCTAssertEqual(result.spanDays, 13)
        XCTAssertEqual(result.remainingDays, 0)
        XCTAssertEqual(result.latestDepartureDate, "2027-03-17")
        XCTAssertEqual(result.message, "按你确认的条件试算：共13天，按所填上限超1天；按所填上限最晚离境日 2027-03-17。非官方裁决。")
    }
}
