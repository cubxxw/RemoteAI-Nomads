import SwiftUI
import UIKit

struct StayCheckView: View {
    @State private var state: StayCheckFormState
    @ScaledMetric(relativeTo: .largeTitle) private var spanFontSize: CGFloat = 56

    init(city: City? = nil) {
        _state = State(initialValue: StayCheckFormState(city: city))
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    intro
                    modeCard
                    datesCard
                    if state.calculation == .spanOnly {
                        spanResultCard
                    } else {
                        quotaOptionsCard
                        confirmationsCard
                        historyRecordsCard
                        ResultCard(result: state.evaluate())
                    }
                    footerNote
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .padding(.bottom, 90)
            }
            .background(AppTheme.background.ignoresSafeArea())
            .navigationTitle("停留核对")
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar {
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button("完成") { hideKeyboard() }
                }
            }
        }
    }

    private var intro: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("同一份行程，两端算出同一天")
                .font(.system(.title3, design: .rounded).weight(.bold))
                .foregroundStyle(AppTheme.ink)
            Text("只核对用户填写的日期，按当地公历 YYYY-MM-DD（省略年份按 2027）；不代替官方文件核对。")
                .font(.footnote)
                .foregroundStyle(AppTheme.muted)
        }
        .padding(.horizontal, 4)
        .padding(.top, 4)
    }

    private var modeCard: some View {
        AppCard {
            VStack(alignment: .leading, spacing: 10) {
                SectionTitle(title: "怎么核对")
                HStack(spacing: 10) {
                    ChoiceChip(title: "只数天数", selected: state.calculation == .spanOnly, id: "stay.calc.spanOnly") {
                        state.calculation = .spanOnly
                    }
                    ChoiceChip(title: "额度试算", selected: state.calculation == .quota, id: "stay.calc.quota") {
                        state.calculation = .quota
                    }
                }
                Text(state.calculation == .spanOnly
                     ? "首屏只给日期跨度，不要求额度条件。"
                     : "额度试算前需逐项明确确认；未确认项会显示待核，不会自动替你勾选。")
                    .font(.footnote)
                    .foregroundStyle(AppTheme.muted)
            }
        }
    }

    private var datesCard: some View {
        AppCard {
            VStack(alignment: .leading, spacing: 12) {
                SectionTitle(title: "行程日期")
                if let city = state.cityName {
                    Label("按 \(city) 当地公历 · \(state.timeZoneLabel)", systemImage: "globe.asia.australia.fill")
                        .font(.footnote.weight(.medium))
                        .foregroundStyle(AppTheme.accent)
                } else {
                    Text("日期口径：当地公历（\(state.timeZoneLabel)）")
                        .font(.footnote)
                        .foregroundStyle(AppTheme.muted)
                }
                StayTextFieldRow(label: "入境日期", placeholder: "2027-03-06", text: $state.entry, id: "stay.entry")
                StayTextFieldRow(label: "离境日期", placeholder: "2027-03-18", text: $state.exit, id: "stay.exit")
                HStack(spacing: 8) {
                    Button {
                        state.stepExitBackOneDay()
                    } label: {
                        Label("提前一天试算", systemImage: "minus.circle")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(AppTheme.accent)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 7)
                            .background(AppTheme.accent.opacity(0.12))
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("stay.trial.minusOne")
                    if state.trialBaselineExit != nil {
                        Button("还原") { state.restoreTrialExit() }
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(AppTheme.muted)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 7)
                            .background(AppTheme.surfaceElevated)
                            .clipShape(Capsule())
                            .buttonStyle(.plain)
                            .accessibilityIdentifier("stay.trial.restore")
                    }
                    Spacer()
                    Button("重新填写") { reset() }
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(AppTheme.muted)
                        .accessibilityIdentifier("stay.reset")
                }
                if let baseline = state.trialBaselineExit {
                    Text("正在试改：原始离境日 \(baseline)，连续试改只按当次输入重算，不累加。")
                        .font(.caption)
                        .foregroundStyle(AppTheme.muted)
                }
            }
        }
    }

    @ViewBuilder
    private var spanResultCard: some View {
        switch state.spanOnlyResult() {
        case .success(let span):
            AppCard {
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text("日期跨度")
                            .font(.system(.headline, design: .rounded).weight(.semibold))
                            .foregroundStyle(AppTheme.ink)
                        Spacer()
                        TagChip(text: "只数天数")
                    }
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text("\(span)")
                            .font(.system(size: spanFontSize, weight: .bold, design: .rounded))
                            .foregroundStyle(AppTheme.accent)
                            .accessibilityIdentifier("stay.span.days")
                        Text("天")
                            .font(.title3.weight(.semibold))
                            .foregroundStyle(AppTheme.muted)
                    }
                    Text("按当地公历含首尾计算：入境日与离境日都计入。")
                        .font(.subheadline)
                        .foregroundStyle(AppTheme.ink)
                    Text("这里只给日期跨度，不计算额度，也不判断是否用尽，不显示余量或最晚日期。需要额度请切换「额度试算」。")
                        .font(.footnote)
                        .foregroundStyle(AppTheme.muted)
                    Text("非官方裁决。")
                        .font(.caption2)
                        .foregroundStyle(AppTheme.muted)
                }
            }
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("stay.span.result")
        case .failure(let error):
            AppCard {
                VStack(alignment: .leading, spacing: 8) {
                    StatusBadge(status: .invalid)
                    Text(Self.spanErrorMessage(error))
                        .font(.body.weight(.medium))
                        .foregroundStyle(AppTheme.ink)
                        .accessibilityIdentifier("stay.span.error")
                    Text("请检查日期格式（YYYY-MM-DD 或 MM-DD）与先后顺序。")
                        .font(.footnote)
                        .foregroundStyle(AppTheme.muted)
                }
            }
        }
    }

    static func spanErrorMessage(_ error: SpanError) -> String {
        switch error {
        case .invalidDate(let value):
            return "无法计算：\(value) 不是有效公历日期。"
        case .reversed:
            return "无法计算：离境日期早于入境日期，请检查日期顺序。"
        }
    }

    private var quotaOptionsCard: some View {
        AppCard {
            VStack(alignment: .leading, spacing: 12) {
                SectionTitle(title: "额度与规则")
                HStack(spacing: 8) {
                    ChoiceChip(title: "计划", selected: state.mode == .plan, id: "stay.record.plan") { state.mode = .plan }
                    ChoiceChip(title: "实绩", selected: state.mode == .actual, id: "stay.record.actual") { state.mode = .actual }
                    Spacer()
                    if state.mode == .plan {
                        Text("计划不写入实际历史")
                            .font(.caption)
                            .foregroundStyle(AppTheme.muted)
                    }
                }
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(CapType.allCases, id: \.self) { type in
                            ChoiceChip(title: type.displayName, selected: state.capType == type, id: "stay.capType.\(type.rawValue)") {
                                state.selectCapType(type)
                            }
                        }
                    }
                }
                if state.capType.isUnsupported {
                    Label("该规则不支持按固定额度继续推算，结果会标为待核并给出复核入口。", systemImage: "exclamationmark.triangle.fill")
                        .font(.footnote)
                        .foregroundStyle(AppTheme.warning)
                }
                StayTextFieldRow(label: "上限天数", placeholder: "30", text: $state.daysText, id: "stay.days", keyboard: .numberPad)
                if state.capType == .fixedTotal {
                    StayTextFieldRow(label: "已用天数", placeholder: "2", text: $state.usedDaysText, id: "stay.usedDays", keyboard: .numberPad)
                    Text("固定总额需明确已用天数，并确认为同一许可内固定总额。")
                        .font(.caption)
                        .foregroundStyle(AppTheme.muted)
                }
            }
        }
    }

    private var confirmationsCard: some View {
        AppCard {
            VStack(alignment: .leading, spacing: 12) {
                SectionTitle(title: "条件确认")
                Text("以下条件默认都未确认；未确认项不会被自动勾选。")
                    .font(.caption)
                    .foregroundStyle(AppTheme.muted)
                ConfirmToggleRow(title: "本次上限或同一许可内固定总上限", isOn: $state.capBasis, id: "stay.confirm.capBasis")
                ConfirmToggleRow(title: "上限为正整数天数", isOn: $state.positiveIntegerDays, id: "stay.confirm.positiveIntegerDays")
                ConfirmToggleRow(title: "入离境日都计入（含首尾）", isOn: $state.inclusiveEntryExit, id: "stay.confirm.inclusive")
                if state.capType == .fixedTotal {
                    ConfirmToggleRow(title: "同一许可内固定总额", isOn: $state.samePermission, id: "stay.confirm.samePermission")
                }
                Divider()
                Text("历史完整 / 单次不适用")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.ink)
                if state.capType.isUnsupported {
                    Text("当前规则不支持，历史确认不参与固定额度试算。")
                        .font(.footnote)
                        .foregroundStyle(AppTheme.muted)
                } else {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(state.historyOptions, id: \.self) { option in
                                ChoiceChip(title: option.displayName, selected: state.history == option, id: "stay.history.\(option.rawValue)") {
                                    state.history = option
                                }
                            }
                        }
                    }
                }
                Divider()
                Text("有效期用途")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.ink)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(ValidityScope.allCases, id: \.self) { scope in
                            ChoiceChip(title: scope.displayName, selected: state.validityScope == scope, id: "stay.validity.\(scope.rawValue)") {
                                state.validityScope = scope
                            }
                        }
                    }
                }
                if state.validityScope == .unconfirmed {
                    Text("未确认是否仅限入境使用、已确认离境上限或不涉及有效期；不会把签证截止日直接当成离境期限。")
                        .font(.caption)
                        .foregroundStyle(AppTheme.muted)
                }
                if state.validityScope == .entryOnly {
                    StayTextFieldRow(label: "入境截止日期", placeholder: "2027-03-08", text: $state.entryDeadline, id: "stay.entryDeadline")
                    StayTextFieldRow(label: "另有离境上限", placeholder: "可选 2027-03-09", text: $state.exitDeadline, id: "stay.exitDeadline")
                    Text("入境截止只核对入境日，不截短停留天数；另填的离境上限才会作为独立约束。")
                        .font(.caption)
                        .foregroundStyle(AppTheme.muted)
                } else if state.validityScope == .exitDeadline {
                    StayTextFieldRow(label: "离境上限日期", placeholder: "2027-03-09", text: $state.exitDeadline, id: "stay.exitDeadline")
                }
            }
        }
    }

    private var historyRecordsCard: some View {
        AppCard {
            VStack(alignment: .leading, spacing: 10) {
                SectionTitle(title: "既往记录查重（可选）")
                Text("添加实际历史记录可检查重复或重叠；只接受一个历史汇总数时，请在上方选择历史状态并确认是否已去重。发现重复或重叠会先待核，不静默双计。")
                    .font(.caption)
                    .foregroundStyle(AppTheme.muted)
                ForEach($state.historyRecords) { $record in
                    HistoryRecordRow(record: $record) {
                        state.historyRecords.removeAll { $0.id == record.id }
                    }
                }
                Button {
                    state.historyRecords.append(StayHistoryRecordDraft())
                } label: {
                    Label("添加既往记录", systemImage: "plus.circle.fill")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(AppTheme.accent)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("stay.historyRecord.add")
            }
        }
    }

    private var footerNote: some View {
        Text("所有结果仅按你确认的条件做日期算术，标有“非官方裁决”，不代替官方文件核对。信息不完整时只给已知跨度、缺项和复核入口，不显示余量、最晚日期或是否用尽等确定性判断。")
            .font(.caption)
            .foregroundStyle(AppTheme.muted)
            .padding(.horizontal, 4)
            .padding(.bottom, 20)
    }

    private func reset() {
        let cityName = state.cityName
        let timeZone = state.timeZoneLabel
        var fresh = StayCheckFormState()
        fresh.cityName = cityName
        fresh.timeZoneLabel = timeZone
        state = fresh
    }

    private func hideKeyboard() {
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    }
}

struct ResultCard: View {
    let result: StayCheckResult

    var body: some View {
        AppCard {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .center, spacing: 8) {
                    StatusBadge(status: result.status, reasons: result.reasons)
                    Spacer()
                    TagChip(text: result.mode == .plan ? "计划" : "实绩", color: result.mode == .plan ? AppTheme.accent : AppTheme.warm)
                }
                Text(result.message)
                    .font(.body.weight(.medium))
                    .foregroundStyle(AppTheme.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("stay.result.message")
                if !result.premise.isEmpty {
                    Text(result.premise)
                        .font(.footnote)
                        .foregroundStyle(AppTheme.muted)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityIdentifier("stay.result.premise")
                }
                metrics
                if !result.missing.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("缺项 / 待确认").font(.caption.weight(.semibold)).foregroundStyle(AppTheme.warning)
                        ForEach(result.missing, id: \.self) { code in
                            Label(StayDisplayText.missing(code), systemImage: "circle.dashed")
                                .font(.footnote)
                                .foregroundStyle(AppTheme.ink)
                        }
                    }
                }
                if !result.unsupported.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("不支持的规则口径").font(.caption.weight(.semibold)).foregroundStyle(AppTheme.warning)
                        ForEach(result.unsupported, id: \.self) { code in
                            Label(StayDisplayText.unsupported(code), systemImage: "nosign")
                                .font(.footnote)
                                .foregroundStyle(AppTheme.ink)
                        }
                    }
                }
                if !result.conflicts.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("已确认冲突").font(.caption.weight(.semibold)).foregroundStyle(AppTheme.danger)
                        ForEach(Array(result.conflicts.enumerated()), id: \.offset) { _, conflict in
                            Label("\(conflict.date) · \(StayDisplayText.conflict(conflict.reason))", systemImage: "exclamationmark.triangle")
                                .font(.footnote)
                                .foregroundStyle(AppTheme.ink)
                        }
                    }
                }
                if !result.review.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("复核入口").font(.caption.weight(.semibold)).foregroundStyle(AppTheme.accent)
                        ForEach(result.review, id: \.self) { item in
                            Label(item, systemImage: "arrow.right.circle")
                                .font(.footnote)
                                .foregroundStyle(AppTheme.ink)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                Text("仅按你确认的条件做日期算术，非官方裁决，不代替官方文件核对。")
                    .font(.caption2)
                    .foregroundStyle(AppTheme.muted)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("stay.result.card")
    }

    @ViewBuilder
    private var metrics: some View {
        if result.spanDays != nil || result.remainingDays != nil || result.latestDepartureDate != nil || (result.overByDays ?? 0) > 0 {
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                if let span = result.spanDays {
                    MetricTile(title: "含首尾跨度", value: "\(span) 天")
                }
                if let remaining = result.remainingDays {
                    MetricTile(title: "所填额度余量", value: "\(remaining) 天")
                }
                if let overBy = result.overByDays, overBy > 0 {
                    MetricTile(title: "超出已确认约束", value: "\(overBy) 天")
                }
                if let latest = result.latestDepartureDate {
                    MetricTile(title: "最晚离境日", value: latest)
                }
            }
        }
    }
}
