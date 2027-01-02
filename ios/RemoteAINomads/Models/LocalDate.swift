import Foundation

/// Pure Gregorian local calendar date. Never derived from elapsed seconds.
struct LocalDate: Hashable, Comparable, Codable, CustomStringConvertible {
    let year: Int
    let month: Int
    let day: Int

    static let gregorianUTC: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        return calendar
    }()

    init?(year: Int, month: Int, day: Int) {
        guard (1...9999).contains(year), (1...12).contains(month), (1...31).contains(day) else { return nil }
        var components = DateComponents()
        components.calendar = Self.gregorianUTC
        components.timeZone = Self.gregorianUTC.timeZone
        components.year = year
        components.month = month
        components.day = day
        guard let date = Self.gregorianUTC.date(from: components) else { return nil }
        let back = Self.gregorianUTC.dateComponents([.year, .month, .day], from: date)
        guard back.year == year, back.month == month, back.day == day else { return nil }
        self.year = year
        self.month = month
        self.day = day
    }

    init?(parsing value: String, defaultYear: Int? = nil) {
        let pattern = #"^(?:(\d{4})-)?(\d{2})-(\d{2})$"#
        guard let regex = try? NSRegularExpression(pattern: pattern),
              let match = regex.firstMatch(in: value, range: NSRange(value.startIndex..., in: value)),
              match.range.location == 0, match.range.length == value.utf16.count else {
            return nil
        }
        func group(_ index: Int) -> String? {
            let range = match.range(at: index)
            guard range.location != NSNotFound, let swiftRange = Range(range, in: value) else { return nil }
            return String(value[swiftRange])
        }
        let year: Int
        if let yearText = group(1) {
            guard let parsed = Int(yearText) else { return nil }
            year = parsed
        } else if let fallback = defaultYear {
            year = fallback
        } else {
            return nil
        }
        guard let month = group(2).flatMap(Int.init), let day = group(3).flatMap(Int.init) else { return nil }
        self.init(year: year, month: month, day: day)
    }

    init?(date: Date) {
        let parts = Self.gregorianUTC.dateComponents([.year, .month, .day], from: date)
        guard let year = parts.year, let month = parts.month, let day = parts.day else { return nil }
        self.init(year: year, month: month, day: day)
    }

    /// Gregorian calendar date in the given time zone (used for UI defaults).
    static func localDate(from date: Date, timeZone: TimeZone) -> LocalDate? {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        guard let year = parts.year, let month = parts.month, let day = parts.day else { return nil }
        return LocalDate(year: year, month: month, day: day)
    }

    static func today(timeZone: TimeZone = .current) -> LocalDate? {
        localDate(from: Date(), timeZone: timeZone)
    }

    var date: Date? {
        var components = DateComponents()
        components.calendar = Self.gregorianUTC
        components.timeZone = Self.gregorianUTC.timeZone
        components.year = year
        components.month = month
        components.day = day
        return Self.gregorianUTC.date(from: components)
    }

    var iso: String {
        String(format: "%04d-%02d-%02d", year, month, day)
    }

    var description: String { iso }

    func adding(days: Int) -> LocalDate? {
        guard let base = date, let shifted = Self.gregorianUTC.date(byAdding: .day, value: days, to: base) else { return nil }
        return LocalDate(date: shifted)
    }

    func days(until other: LocalDate) -> Int? {
        guard let start = date, let end = other.date else { return nil }
        return Self.gregorianUTC.dateComponents([.day], from: start, to: end).day
    }

    static func < (lhs: LocalDate, rhs: LocalDate) -> Bool {
        (lhs.year, lhs.month, lhs.day) < (rhs.year, rhs.month, rhs.day)
    }

    /// Local calendar span including both entry and exit days.
    static func inclusiveSpan(entry: LocalDate, exit: LocalDate) -> Int? {
        guard let diff = entry.days(until: exit), diff >= 0 else { return nil }
        return diff + 1
    }

    /// First-screen "只数天数": inclusive local calendar span without quota verdict.
    static func span(entry: String, exit: String, defaultYear: Int = 2027) throws -> Int {
        guard let entryDate = LocalDate(parsing: entry, defaultYear: defaultYear) else {
            throw SpanError.invalidDate(entry)
        }
        guard let exitDate = LocalDate(parsing: exit, defaultYear: defaultYear) else {
            throw SpanError.invalidDate(exit)
        }
        guard exitDate >= entryDate, let span = inclusiveSpan(entry: entryDate, exit: exitDate) else {
            throw SpanError.reversed
        }
        return span
    }
}

enum SpanError: Error, Equatable {
    case invalidDate(String)
    case reversed
}
