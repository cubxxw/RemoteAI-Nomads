import SwiftUI

struct ChoiceChip: View {
    let title: String
    let selected: Bool
    let id: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(selected ? Color.white : AppTheme.ink)
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(selected ? AppTheme.accent : AppTheme.surfaceElevated)
                .clipShape(Capsule())
                .overlay(Capsule().stroke(selected ? Color.clear : AppTheme.border, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier(id)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

struct StayTextFieldRow: View {
    let label: String
    let placeholder: String
    @Binding var text: String
    let id: String
    var keyboard: UIKeyboardType = .numbersAndPunctuation

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            Text(label)
                .font(.subheadline.weight(.medium))
                .foregroundStyle(AppTheme.ink)
                .frame(width: 112, alignment: .leading)
                .lineLimit(2)
                .minimumScaleFactor(0.8)
                .fixedSize(horizontal: false, vertical: true)
            TextField(placeholder, text: $text)
                .font(.subheadline.monospacedDigit())
                .accessibilityLabel(label)
                .keyboardType(keyboard)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
                .background(AppTheme.background)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(AppTheme.border, lineWidth: 1))
                .accessibilityIdentifier(id)
        }
    }
}

struct ConfirmToggleRow: View {
    let title: String
    @Binding var isOn: Bool
    let id: String

    var body: some View {
        Toggle(isOn: $isOn) {
            Text(title)
                .font(.subheadline)
                .foregroundStyle(AppTheme.ink)
                .fixedSize(horizontal: false, vertical: true)
        }
        .toggleStyle(.switch)
        .tint(AppTheme.accent)
        .accessibilityIdentifier(id)
    }
}

struct MetricTile: View {
    let title: String
    let value: String

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title)
                .font(.caption)
                .foregroundStyle(AppTheme.muted)
            Text(value)
                .font(.system(.headline, design: .rounded).weight(.semibold))
                .foregroundStyle(AppTheme.ink)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(AppTheme.background)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

struct StatusBadge: View {
    let status: StayStatus
    var reasons: [String] = []

    var title: String {
        switch status {
        case .invalid: return "输入无效"
        case .needsReview: return "待核"
        case .over: return StayDisplayText.statusTitle(status: status, reasons: reasons)
        case .atLimit: return "已达所填上限"
        case .within: return "在所填天数内"
        }
    }

    var color: Color {
        switch status {
        case .invalid: return AppTheme.muted
        case .needsReview: return AppTheme.warning
        case .over: return AppTheme.danger
        case .atLimit: return AppTheme.warning
        case .within: return AppTheme.success
        }
    }

    var icon: String {
        switch status {
        case .invalid: return "xmark.octagon.fill"
        case .needsReview: return "questionmark.circle.fill"
        case .over: return "exclamationmark.triangle.fill"
        case .atLimit: return "equal.circle.fill"
        case .within: return "checkmark.circle.fill"
        }
    }

    var body: some View {
        Label(title, systemImage: icon)
            .font(.subheadline.weight(.bold))
            .foregroundStyle(.white)
            .padding(.horizontal, 12)
            .padding(.vertical, 7)
            .background(color)
            .clipShape(Capsule())
            .accessibilityIdentifier("stay.result.status")
    }
}

struct HistoryRecordRow: View {
    @Binding var record: StayHistoryRecordDraft
    let onDelete: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("实际历史记录")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(AppTheme.muted)
                Spacer()
                Button(role: .destructive, action: onDelete) {
                    Label("删除", systemImage: "trash")
                        .font(.caption.weight(.semibold))
                }
                .buttonStyle(.plain)
                .foregroundStyle(AppTheme.danger)
            }
            StayTextFieldRow(label: "入境", placeholder: "2027-01-10", text: $record.entry, id: "stay.historyRecord.\(record.id.uuidString).entry")
            StayTextFieldRow(label: "离境", placeholder: "2027-01-12", text: $record.exit, id: "stay.historyRecord.\(record.id.uuidString).exit")
        }
        .padding(12)
        .background(AppTheme.background)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

enum StayDisplayText {
    static func statusTitle(status: StayStatus, reasons: [String]) -> String {
        switch status {
        case .invalid: return "输入无效"
        case .needsReview: return "待核"
        case .over:
            if reasons.contains("cap_exceeded") { return "超出所填上限" }
            if reasons.contains("exit_deadline_exceeded") { return "超出已确认离境上限" }
            if reasons.contains("entry_deadline_exceeded") { return "超过已确认入境截止" }
            return "与已确认条件冲突"
        case .atLimit: return "已达所填上限"
        case .within: return "在所填天数内"
        }
    }

    static func missing(_ code: String) -> String {
        switch code {
        case "cap_basis": return "本次上限或同一许可内固定总额"
        case "positive_integer_days": return "正整数天数"
        case "day_counting": return "计日口径（入离境日都计入）"
        case "history": return "历史完整（单次明确不适用）"
        case "same_permission": return "同一许可内固定总额"
        case "validity_scope": return "有效期用途"
        case "entry_deadline": return "入境截止日期"
        case "exit_deadline": return "离境上限日期"
        default: return code
        }
    }

    static func unsupported(_ code: String) -> String {
        switch code {
        case "rolling_window": return "滚动 90/180"
        case "cross_jurisdiction_sum": return "不同辖区相加"
        case "pending_extension": return "延期仅申请"
        case "day_counting": return "非含首尾计日口径"
        default: return code
        }
    }

    static func conflict(_ reason: String) -> String {
        switch reason {
        case "cap_exceeded": return "超出所填上限"
        case "entry_deadline_exceeded": return "超过已确认入境截止"
        case "exit_deadline_exceeded": return "超过已确认离境上限"
        case "history_duplicate": return "历史记录重复"
        case "history_overlap": return "历史记录日期重叠"
        default: return reason
        }
    }
}
