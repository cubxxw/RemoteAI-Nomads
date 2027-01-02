import Foundation

/// Pure Swift port of docs/stay-check-v1/verify.py.
/// Fresh state per call, local Gregorian calendar dates only, no clock or history writes.
struct StayCheckEngine {
    static let defaultYear = 2027
    static let statusVocabulary = ["invalid", "needs_review", "over", "at_limit", "within"]

    enum DateProblem: String {
        case invalidDateFormat = "invalid_date_format"
        case invalidCalendarDate = "invalid_calendar_date"
    }

    static let datePattern = #"^(?:(\d{4})-)?(\d{2})-(\d{2})$"#

    static let reviewText: [String: String] = [
        "missing_cap_basis": "确认本次上限或同一许可内固定总额",
        "missing_positive_integer_days": "确认上限为正整数天数",
        "missing_day_counting": "确认入离境日都计入",
        "unsupported_day_counting": "仅支持入离境日都计入的口径，请重新确认计日方式",
        "missing_history": "确认历史完整（固定总额需已用天数及同一许可；单次明确不适用）",
        "history_dedup_unconfirmed": "确认历史汇总数已去重",
        "missing_same_permission": "确认为同一许可内固定总额",
        "missing_validity_scope": "确认有效期用途（仅限入境使用、已确认离境上限或不涉及有效期）",
        "missing_entry_deadline": "补充已确认的入境截止日期",
        "missing_exit_deadline": "补充已确认的离境上限日期",
        "history_duplicate": "核对并去重既往记录后再试算",
        "history_overlap": "核对并去重既往记录后再试算",
        "unsupported_rolling_window": "按滚动窗口官方口径另行核对，不作固定额度推算",
        "unsupported_cross_jurisdiction_sum": "不同辖区分别核对，不将额度相加",
        "unsupported_pending_extension": "延期以获批结果为准，申请中不计入额度",
        "invalid_date_range": "检查入境与离境日期及公历有效性",
        "invalid_calendar_date": "检查入境与离境日期及公历有效性",
        "invalid_date_format": "检查入境与离境日期及公历有效性",
        "invalid_cap": "填写正整数上限天数",
        "invalid_used_days": "填写已用天数与非负整数",
    ]

    static let unsupportedRules: [CapType: (reason: String, review: String)] = [
        .rollingWindow: ("unsupported_rolling_window", "按滚动窗口官方口径另行核对，不作固定额度推算"),
        .crossJurisdictionSum: ("unsupported_cross_jurisdiction_sum", "不同辖区分别核对，不将额度相加"),
        .pendingExtension: ("unsupported_pending_extension", "延期以获批结果为准，申请中不计入额度"),
    ]

    static func looksLikeDateFormat(_ value: String) -> Bool {
        guard let regex = try? NSRegularExpression(pattern: datePattern) else { return false }
        let range = NSRange(value.startIndex..., in: value)
        guard let match = regex.firstMatch(in: value, range: range) else { return false }
        return match.range.location == 0 && match.range.length == value.utf16.count
    }

    static func parseDate(_ value: String, defaultYear: Int) -> (LocalDate?, DateProblem?) {
        if let date = LocalDate(parsing: value, defaultYear: defaultYear) {
            return (date, nil)
        }
        return (nil, looksLikeDateFormat(value) ? .invalidCalendarDate : .invalidDateFormat)
    }

    static func blankResult(id: String, mode: StayMode, entryISO: String?, exitISO: String?, timeZone: String) -> StayCheckResult {
        StayCheckResult(
            id: id, mode: mode, status: .invalid, entryDate: entryISO, exitDate: exitISO, timeZone: timeZone,
            spanDays: nil, remainingDays: nil, overByDays: nil, latestDepartureDate: nil,
            missing: [], unsupported: [], reasons: [], conflicts: [], firstConflictDate: nil,
            premise: "", message: "", review: []
        )
    }

    static func invalidResult(_ base: StayCheckResult, reason: String, rawProblem: String?) -> StayCheckResult {
        var result = base
        result.status = .invalid
        result.reasons = [reason]
        result.premise = "输入无效，不作试算（非官方裁决）"
        result.review = [reviewText[reason] ?? "检查输入日期与上限"]
        switch reason {
        case "invalid_date_range":
            result.message = "无法计算：离境日期 \(result.exitDate ?? "None") 早于入境日期 \(result.entryDate ?? "None")，请检查日期顺序。"
        case "invalid_calendar_date":
            result.message = "无法计算：\(rawProblem ?? "") 不是有效公历日期。"
        case "invalid_date_format":
            result.message = "无法计算：\(rawProblem ?? "") 不是 YYYY-MM-DD 或 MM-DD 日期格式。"
        case "invalid_cap":
            result.message = "无法计算：上限天数必须是正整数。"
        case "invalid_used_days":
            result.message = "无法计算：已用天数必须是非负整数且不超过所填上限。"
        default:
            result.message = "无法计算：输入无效。"
        }
        return result
    }

    static func addReason(_ reasons: inout [String], _ text: String) {
        if !reasons.contains(text) { reasons.append(text) }
    }

    static func collectConflicts(_ conflicts: [StayConflict]) -> [StayConflict] {
        conflicts.sorted { lhs, rhs in
            if lhs.date == rhs.date { return lhs.reason < rhs.reason }
            return lhs.date < rhs.date
        }
    }

    static func isoValue(_ value: String?, defaultYear: Int) -> String? {
        guard let value else { return nil }
        let (parsed, problem) = parseDate(value, defaultYear: defaultYear)
        guard problem == nil, let parsed else { return nil }
        return parsed.iso
    }

    static func confirmedPremise(_ input: StayCheckInput, defaultYear: Int = 2027) -> String {
        let cap = input.cap
        let conf = input.confirmations
        let validity = input.validity
        var parts = ["含首尾"]
        if cap.type == .fixedTotal {
            parts.append("固定总额上限\(cap.days)天·已用\(cap.usedDays ?? 0)天")
        } else if cap.type == .singleEntry {
            parts.append("单次上限\(cap.days)天")
        }
        if conf.history == .confirmedDeduplicated {
            parts.append("历史汇总已确认去重")
        } else if cap.type == .fixedTotal {
            parts.append("历史已确认完整")
        } else {
            parts.append("单次不适用历史")
        }
        let entryDeadline = isoValue(validity.entryDeadline, defaultYear: defaultYear)
        let exitDeadline = isoValue(validity.exitDeadline, defaultYear: defaultYear)
        switch conf.validityScope {
        case .notApplicable:
            parts.append("不涉及有效期")
        case .entryOnly:
            parts.append("有效期仅限入境使用（入境截止\(entryDeadline ?? "None")，不截短停留天数）")
            if let exitDeadline { parts.append("另有已确认离境上限\(exitDeadline)") }
        case .exitDeadline:
            parts.append("已确认离境上限\(exitDeadline ?? "None")")
        case .unconfirmed:
            break
        }
        return "按你确认的条件试算：" + parts.joined(separator: "·") + "（非官方裁决）"
    }

    static func evaluate(id: String, input: StayCheckInput, defaultYear: Int = StayCheckEngine.defaultYear) -> StayCheckResult {
        let mode = input.mode
        let trip = input.trip
        let timeZone = trip.timeZone
        let (entryDate, eProblem) = parseDate(trip.entry, defaultYear: defaultYear)
        let (exitDate, xProblem) = parseDate(trip.exit, defaultYear: defaultYear)
        var result = blankResult(
            id: id, mode: mode,
            entryISO: entryDate?.iso, exitISO: exitDate?.iso, timeZone: timeZone
        )
        if let problem = eProblem ?? xProblem {
            let raw = eProblem != nil ? trip.entry : trip.exit
            return invalidResult(result, reason: problem.rawValue, rawProblem: raw)
        }
        guard let entry = entryDate, let exit = exitDate else {
            return invalidResult(result, reason: "invalid_date_format", rawProblem: trip.entry)
        }
        if exit < entry {
            return invalidResult(result, reason: "invalid_date_range", rawProblem: nil)
        }

        let cap = input.cap
        let conf = input.confirmations
        let validity = input.validity
        let capType = cap.type
        let days = cap.days
        if days <= 0 {
            return invalidResult(result, reason: "invalid_cap", rawProblem: nil)
        }
        if capType == .fixedTotal {
            guard let usedDays = cap.usedDays, usedDays >= 0, usedDays <= days else {
                return invalidResult(result, reason: "invalid_used_days", rawProblem: nil)
            }
        }

        let inclusiveOK = conf.inclusiveEntryExit == .confirmed
        let spanDays: Int? = inclusiveOK ? LocalDate.inclusiveSpan(entry: entry, exit: exit) : nil
        result.spanDays = spanDays

        var missing: [String] = []
        var unsupported: [String] = []
        var reasons: [String] = []
        var conflicts: [StayConflict] = []
        var review: [String] = []

        if let rule = unsupportedRules[capType] {
            unsupported.append(capType.rawValue)
            addReason(&reasons, rule.reason)
            review.append(rule.review)
        }
        if conf.capBasis != .confirmed {
            missing.append("cap_basis")
            addReason(&reasons, "missing_cap_basis")
        }
        if conf.positiveIntegerDays != .confirmed {
            missing.append("positive_integer_days")
            addReason(&reasons, "missing_positive_integer_days")
        }
        if conf.inclusiveEntryExit == .unconfirmed {
            missing.append("day_counting")
            addReason(&reasons, "missing_day_counting")
        } else if conf.inclusiveEntryExit == .declined {
            unsupported.append("day_counting")
            addReason(&reasons, "unsupported_day_counting")
        }
        if capType == .fixedTotal {
            if conf.history != .confirmedComplete && conf.history != .confirmedDeduplicated {
                missing.append("history")
                if conf.history == .summaryUnconfirmed {
                    addReason(&reasons, "history_dedup_unconfirmed")
                } else {
                    addReason(&reasons, "missing_history")
                }
            }
            if cap.samePermission != true {
                missing.append("same_permission")
                addReason(&reasons, "missing_same_permission")
            }
        } else if capType == .singleEntry && conf.history != .confirmedNotApplicable {
            missing.append("history")
            if conf.history == .summaryUnconfirmed {
                addReason(&reasons, "history_dedup_unconfirmed")
            } else {
                addReason(&reasons, "missing_history")
            }
        }
        let scope = conf.validityScope
        if scope == .unconfirmed {
            missing.append("validity_scope")
            addReason(&reasons, "missing_validity_scope")
        } else if scope == .entryOnly {
            if validity.entryDeadline == nil {
                missing.append("entry_deadline")
                addReason(&reasons, "missing_entry_deadline")
            }
        } else if scope == .exitDeadline {
            if validity.exitDeadline == nil {
                missing.append("exit_deadline")
                addReason(&reasons, "missing_exit_deadline")
            }
        }

        var entryDeadline: LocalDate?
        var exitDeadline: LocalDate?
        if let raw = validity.entryDeadline {
            let (parsed, problem) = parseDate(raw, defaultYear: defaultYear)
            if let problem {
                return invalidResult(result, reason: problem.rawValue, rawProblem: raw)
            }
            if scope == .entryOnly { entryDeadline = parsed }
        }
        if let raw = validity.exitDeadline {
            let (parsed, problem) = parseDate(raw, defaultYear: defaultYear)
            if let problem {
                return invalidResult(result, reason: problem.rawValue, rawProblem: raw)
            }
            if scope == .entryOnly || scope == .exitDeadline { exitDeadline = parsed }
        }

        if let deadline = entryDeadline, entry > deadline {
            conflicts.append(StayConflict(date: entry.iso, reason: "entry_deadline_exceeded"))
        }
        if let deadline = exitDeadline, exit > deadline, let first = deadline.adding(days: 1) {
            conflicts.append(StayConflict(date: first.iso, reason: "exit_deadline_exceeded"))
        }

        var historyProblem = false
        var parsedRecords: [(LocalDate, LocalDate)] = []
        for record in input.historyRecords {
            let (recEntry, recEProblem) = parseDate(record.entry, defaultYear: defaultYear)
            let (recExit, recXProblem) = parseDate(record.exit, defaultYear: defaultYear)
            if let problem = recEProblem ?? recXProblem {
                let raw = recEProblem != nil ? record.entry : record.exit
                return invalidResult(result, reason: problem.rawValue, rawProblem: raw)
            }
            guard let recEntry, let recExit else {
                return invalidResult(result, reason: "invalid_date_format", rawProblem: record.entry)
            }
            if recExit < recEntry {
                return invalidResult(result, reason: "invalid_date_range", rawProblem: nil)
            }
            parsedRecords.append((recEntry, recExit))
        }
        var historyConflictReasons: [String] = []
        if parsedRecords.count >= 2 {
            for i in 0..<(parsedRecords.count - 1) {
                for j in (i + 1)..<parsedRecords.count {
                    let a = parsedRecords[i]
                    let b = parsedRecords[j]
                    if a.0 == b.0 && a.1 == b.1 {
                        conflicts.append(StayConflict(date: a.0.iso, reason: "history_duplicate"))
                        if !historyConflictReasons.contains("history_duplicate") {
                            historyConflictReasons.append("history_duplicate")
                        }
                    } else {
                        let overlapStart = max(a.0, b.0)
                        let overlapEnd = min(a.1, b.1)
                        if overlapStart <= overlapEnd {
                            conflicts.append(StayConflict(date: overlapStart.iso, reason: "history_overlap"))
                            if !historyConflictReasons.contains("history_overlap") {
                                historyConflictReasons.append("history_overlap")
                            }
                        }
                    }
                }
            }
        }
        if !historyConflictReasons.isEmpty {
            historyProblem = true
            for code in historyConflictReasons { addReason(&reasons, code) }
        }

        let deterministicReady = unsupported.isEmpty && missing.isEmpty && !historyProblem && inclusiveOK && capType.isSupportedFixedCap
        if !deterministicReady {
            result.status = .needsReview
            result.missing = missing
            result.unsupported = unsupported
            result.conflicts = collectConflicts(conflicts)
            result.firstConflictDate = result.conflicts.first?.date
            for conflict in result.conflicts { addReason(&reasons, conflict.reason) }
            result.reasons = reasons
            result.premise = "待核：条件未完整确认或规则不支持，仅给出已知跨度、缺项与复核入口，不作额度判断（非官方裁决）"
            if !missing.isEmpty {
                var reviewFromMissing = review
                let mapping = [
                    "cap_basis": "missing_cap_basis",
                    "positive_integer_days": "missing_positive_integer_days",
                    "day_counting": "missing_day_counting",
                    "same_permission": "missing_same_permission",
                    "validity_scope": "missing_validity_scope",
                    "entry_deadline": "missing_entry_deadline",
                    "exit_deadline": "missing_exit_deadline",
                ]
                for key in missing {
                    let code: String?
                    if key == "history" {
                        code = reasons.contains("history_dedup_unconfirmed") ? "history_dedup_unconfirmed" : "missing_history"
                    } else {
                        code = mapping[key]
                    }
                    if let code, let text = reviewText[code], !reviewFromMissing.contains(text) {
                        reviewFromMissing.append(text)
                    }
                }
                review = reviewFromMissing
            }
            for code in historyConflictReasons {
                if let text = reviewText[code], !review.contains(text) { review.append(text) }
            }
            for code in reasons where code.hasPrefix("unsupported_") {
                if let text = reviewText[code], !review.contains(text) { review.append(text) }
            }
            result.review = review
            result.message = needsReviewMessage(
                input: input, spanDays: spanDays, reasons: reasons,
                firstConflictDate: result.firstConflictDate,
                exitDeadlineISO: exitDeadline?.iso, exitDateISO: exit.iso
            )
            return result
        }

        let available: Int
        if capType == .fixedTotal {
            available = days - (cap.usedDays ?? 0)
        } else {
            available = days
        }
        guard let span = spanDays else {
            return invalidResult(result, reason: "invalid_date_format", rawProblem: trip.entry)
        }
        let capOverBy = max(0, span - available)
        let remaining = max(0, available - span)
        let capLatest: LocalDate? = available > 0 ? entry.adding(days: available - 1) : nil
        if capOverBy > 0, let firstConflict = entry.adding(days: available) {
            conflicts.append(StayConflict(date: firstConflict.iso, reason: "cap_exceeded"))
        }
        conflicts = collectConflicts(conflicts)
        var exitOverBy = 0
        if let deadline = exitDeadline, exit > deadline {
            exitOverBy = deadline.days(until: exit) ?? 0
        }
        var entryOverBy = 0
        if let deadline = entryDeadline, entry > deadline {
            entryOverBy = deadline.days(until: entry) ?? 0
        }
        let overBy = max(capOverBy, max(exitOverBy, entryOverBy))

        var latest = capLatest
        if let current = latest, let deadline = exitDeadline {
            latest = min(current, deadline)
        }
        if let current = latest, current < entry {
            latest = nil
        }

        let status: StayStatus
        var finalReasons: [String]
        if !conflicts.isEmpty {
            status = .over
            var statusReasons: [String] = []
            for conflict in conflicts { addReason(&statusReasons, conflict.reason) }
            finalReasons = statusReasons
        } else if span == available {
            status = .atLimit
            finalReasons = ["at_limit"]
        } else {
            status = .within
            finalReasons = ["within_cap"]
        }

        result.status = status
        result.remainingDays = remaining
        result.overByDays = overBy
        result.latestDepartureDate = latest?.iso
        result.reasons = finalReasons
        result.conflicts = conflicts
        result.firstConflictDate = conflicts.first?.date
        result.premise = confirmedPremise(input, defaultYear: defaultYear)
        result.message = confirmedMessage(
            input: input, status: status, span: span, remaining: remaining, overBy: overBy,
            latestISO: latest?.iso, conflicts: conflicts,
            firstConflictDate: conflicts.first?.date,
            entryISO: entry.iso, exitISO: exit.iso,
            entryDeadlineISO: entryDeadline?.iso, exitDeadlineISO: exitDeadline?.iso
        )
        result.review = []
        return result
    }

    static func needsReviewMessage(
        input: StayCheckInput,
        spanDays: Int?,
        reasons: [String],
        firstConflictDate: String?,
        exitDeadlineISO: String?,
        exitDateISO: String
    ) -> String {
        let dateSpan = spanDays.map { "已知含首尾跨度\($0)天。" } ?? ""
        var text: String
        if reasons.contains("missing_validity_scope") {
            text = "待核：缺有效期用途，暂不试算。"
            if let spanDays { text += "已知含首尾跨度\(spanDays)天；" }
            text += "请先确认有效期用途（仅限入境使用、已确认离境上限或不涉及有效期）。"
        } else if reasons.contains("missing_history") {
            text = "待核：缺历史完整确认，暂不试算。"
            if let spanDays { text += "已知含首尾跨度\(spanDays)天；" }
            text += "请确认历史完整（固定总额需已用天数及同一许可；单次明确不适用）。"
        } else if reasons.contains("history_dedup_unconfirmed") {
            text = "待核：仅填历史汇总数，无法替你查重；请确认该汇总数已去重，暂不试算。"
            if let spanDays { text += "已知含首尾跨度\(spanDays)天。" }
        } else if reasons.contains("missing_day_counting") {
            text = "待核：缺计日口径，暂不试算；日期区间已填，但入离境日是否都计入尚未确认，不给出天数和额度判断。"
        } else if reasons.contains("unsupported_rolling_window") {
            text = "待核：滚动90/180规则不支持按固定额度继续推算；" + dateSpan + "请按该规则官方口径另行核对。"
        } else if reasons.contains("unsupported_cross_jurisdiction_sum") {
            text = "待核：不同辖区额度不能相加后当作固定额度继续推算；" + dateSpan + "请按各辖区规则分别核对。"
        } else if reasons.contains("unsupported_pending_extension") {
            text = "待核：延期仅提交申请，不能把期望延期当作固定额度继续推算；" + dateSpan + "请以获批结果为准。"
        } else if reasons.contains("history_duplicate") {
            text = "待核：既往记录存在重复（首次冲突日 \(firstConflictDate ?? "None")），请先核对并去重，不静默双计。" + dateSpan
        } else if reasons.contains("history_overlap") {
            text = "待核：既往记录日期重叠（首次重叠日 \(firstConflictDate ?? "None")），请先核对并去重，不静默双计。" + dateSpan
        } else if reasons.contains("missing_cap_basis") {
            text = "待核：缺本次上限或同一许可内固定总额确认，暂不试算。"
        } else if reasons.contains("missing_positive_integer_days") {
            text = "待核：缺正整数天数确认，暂不试算。"
        } else if reasons.contains("missing_same_permission") {
            text = "待核：缺同一许可内固定总额确认，暂不试算。"
        } else if reasons.contains("missing_entry_deadline") {
            text = "待核：缺已确认的入境截止日期，暂不试算。"
        } else if reasons.contains("missing_exit_deadline") {
            text = "待核：缺已确认的离境上限日期，暂不试算。"
        } else if reasons.contains("unsupported_day_counting") {
            text = "待核：仅支持入离境日都计入的计日口径，当前口径不支持，暂不试算。"
        } else {
            text = "待核：条件未完整确认，暂不试算。"
        }

        let unsupportedNotes: [(String, String)] = [
            ("unsupported_rolling_window", "滚动90/180规则不支持按固定额度继续推算"),
            ("unsupported_cross_jurisdiction_sum", "不同辖区额度不能相加后当作固定额度继续推算"),
            ("unsupported_pending_extension", "延期仅提交申请，不能把期望延期当作固定额度继续推算"),
        ]
        let unsupportedInReasons = unsupportedNotes.filter { reasons.contains($0.0) }
        let alreadyUnsupportedBranch = text.contains("滚动90/180") || text.contains("不同辖区额度") || text.contains("延期仅提交申请")
        if !unsupportedInReasons.isEmpty && !alreadyUnsupportedBranch {
            let notes = unsupportedInReasons.map { $0.1 }.joined(separator: "；")
            if text.hasSuffix("。") { text.removeLast() }
            text += "。 另：\(notes)。"
            if !text.hasSuffix("。") { text += "。" }
        }
        if let exitDeadlineISO, !exitDeadlineISO.isEmpty, reasons.contains("exit_deadline_exceeded") {
            let conflictFirst = firstConflictDate ?? exitDateISO
            text += " 同时已确认离境上限 \(exitDeadlineISO) 与离境日期 \(exitDateISO) 存在独立冲突（首次冲突日 \(conflictFirst)），未知项不掩盖该冲突。"
        }
        if !text.hasSuffix("。") { text += "。" }
        text += "非官方裁决。"
        return text
    }

    static func confirmedMessage(
        input: StayCheckInput,
        status: StayStatus,
        span: Int,
        remaining: Int,
        overBy: Int,
        latestISO: String?,
        conflicts: [StayConflict],
        firstConflictDate: String?,
        entryISO: String,
        exitISO: String,
        entryDeadlineISO: String?,
        exitDeadlineISO: String?
    ) -> String {
        let cap = input.cap
        let conf = input.confirmations
        let prefix = "按你确认的条件试算："
        var validityNote = ""
        let conflictReasons = conflicts.map(\.reason)
        if conf.validityScope == .entryOnly, let entryDeadlineISO {
            validityNote = "有效期截止 \(entryDeadlineISO) 仅用于入境核对（入境日 \(entryISO) 在其内），不截短停留天数；"
        } else if conf.validityScope == .exitDeadline, let exitDeadlineISO, !conflictReasons.contains("exit_deadline_exceeded") {
            validityNote = "已确认离境上限 \(exitDeadlineISO) 未被超过；"
        }
        if status == .within {
            return "\(prefix)共\(span)天，在所填天数内，余\(remaining)天；\(validityNote)按所填上限最晚离境日 \(latestISO ?? "None")。非官方裁决。"
        }
        if status == .atLimit {
            return "\(prefix)共\(span)天，已达所填上限（余0天）；\(validityNote)按所填上限最晚离境日 \(latestISO ?? "None")。非官方裁决。"
        }
        let capName = cap.type == .fixedTotal ? "固定总额上限" : "单次上限"
        if conflictReasons.contains("exit_deadline_exceeded") && !conflictReasons.contains("cap_exceeded") {
            return "\(prefix)共\(span)天，\(capName)内余\(remaining)天，但已确认离境上限 \(exitDeadlineISO ?? "None") 被超过\(overBy)天（首次冲突日 \(firstConflictDate ?? "None")）；受该上限约束最晚离境日 \(latestISO ?? "None")。非官方裁决。"
        }
        if conflictReasons.contains("entry_deadline_exceeded") && !conflictReasons.contains("cap_exceeded") {
            return "\(prefix)共\(span)天，已确认入境截止 \(entryDeadlineISO ?? "None") 被超过（首次冲突日 \(firstConflictDate ?? "None")）。非官方裁决。"
        }
        if conflictReasons.contains("cap_exceeded") {
            if latestISO == nil {
                return "\(prefix)共\(span)天，按所填上限超\(overBy)天；当前已无可用日期，不输出入境前日期。非官方裁决。"
            }
            return "\(prefix)共\(span)天，按所填上限超\(overBy)天；按所填上限最晚离境日 \(latestISO ?? "None")。非官方裁决。"
        }
        return "\(prefix)共\(span)天，与已确认条件存在冲突（首次冲突日 \(firstConflictDate ?? "None")）。非官方裁决。"
    }
}
