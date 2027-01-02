import SwiftUI

struct GuideDetailView: View {
    let guide: Guide

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                header
                ForEach(Array(guide.blocks.enumerated()), id: \.offset) { _, block in
                    GuideBlockView(block: block)
                }
                if !guide.sources.isEmpty {
                    AppCard {
                        VStack(alignment: .leading, spacing: 8) {
                            Label("资料来源", systemImage: "link")
                                .font(.headline)
                            ForEach(Array(guide.sources.enumerated()), id: \.offset) { _, source in
                                VStack(alignment: .leading, spacing: 2) {
                                    if let url = URL(string: source.url), source.url.hasPrefix("http") {
                                        Link(source.title, destination: url)
                                            .font(.subheadline.weight(.medium))
                                    } else {
                                        Text(source.title).font(.subheadline.weight(.medium))
                                    }
                                    if !source.scope.isEmpty {
                                        Text(source.scope).font(.caption).foregroundStyle(AppTheme.muted)
                                    }
                                    if !source.checkedOn.isEmpty {
                                        Text("核读日：\(source.checkedOn)").font(.caption2).foregroundStyle(AppTheme.muted)
                                    }
                                }
                                .padding(.top, 4)
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                }
                if guide.relatedStayCheck {
                    NavigationLink {
                        StayCheckView()
                    } label: {
                        Label("核对我的停留日期", systemImage: "calendar.badge.checkmark")
                            .font(.headline.weight(.semibold))
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                            .background(AppTheme.accent)
                            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("guide.openStayCheck")
                    .padding(.horizontal, 16)
                    .padding(.top, 4)
                }
            }
            .padding(.vertical, 10)
            .padding(.bottom, 90)
        }
        .background(AppTheme.background.ignoresSafeArea())
        .navigationTitle("指南")
        .navigationBarTitleDisplayMode(.inline)
    }

    private var summaryDuplicatedInBody: Bool {
        guard let first = guide.blocks.first(where: { $0.type == "paragraph" })?.text, !first.isEmpty else { return false }
        let base = guide.summary.hasSuffix("…") ? String(guide.summary.dropLast()) : guide.summary
        return !base.isEmpty && first.hasPrefix(base)
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                TagChip(text: guide.category)
                if guide.relatedStayCheck { TagChip(text: "可配合停留核对", color: AppTheme.warm) }
            }
            Text(guide.title)
                .font(.system(size: 27, weight: .bold, design: .rounded))
                .foregroundStyle(AppTheme.ink)
            if !guide.summary.isEmpty && !summaryDuplicatedInBody {
                Text(guide.summary)
                    .font(.body)
                    .foregroundStyle(AppTheme.muted)
                    .lineSpacing(4)
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.surface)
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(AppTheme.border, lineWidth: 1))
        .padding(.horizontal, 16)
    }
}

struct GuideBlockView: View {
    let block: GuideBlock

    var body: some View {
        switch block.type {
        case "heading":
            let level = block.level ?? 2
            Text(block.text ?? "")
                .font(level <= 2 ? .system(.title3, design: .rounded).weight(.bold) : .headline)
                .foregroundStyle(AppTheme.ink)
                .padding(.horizontal, 20)
                .padding(.top, level <= 2 ? 8 : 2)
        case "bullet":
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Circle().fill(AppTheme.accent).frame(width: 6, height: 6).offset(y: -2)
                Text(block.text ?? "").font(.body).foregroundStyle(AppTheme.ink).lineSpacing(4)
            }
            .padding(.horizontal, 20)
        case "quote":
            HStack(alignment: .top, spacing: 10) {
                RoundedRectangle(cornerRadius: 2).fill(AppTheme.warm.opacity(0.75)).frame(width: 3)
                Text(block.text ?? "")
                    .font(.subheadline)
                    .foregroundStyle(AppTheme.muted)
                    .lineSpacing(4)
            }
            .padding(.horizontal, 20)
        case "table":
            if let rows = block.rows, !rows.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    Grid(alignment: .leading, horizontalSpacing: 12, verticalSpacing: 6) {
                        ForEach(Array(rows.enumerated()), id: \.offset) { rowIndex, row in
                            GridRow {
                                ForEach(Array(row.enumerated()), id: \.offset) { _, cell in
                                    Text(cell)
                                        .font(rowIndex == 0 ? .caption.weight(.bold) : .caption)
                                        .foregroundStyle(AppTheme.ink)
                                        .padding(.vertical, 4)
                                        .padding(.horizontal, 6)
                                        .background(rowIndex == 0 ? AppTheme.surfaceElevated : Color.clear)
                                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                }
                            }
                        }
                    }
                    .padding(12)
                    .background(AppTheme.surface)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(AppTheme.border, lineWidth: 1))
                }
                .padding(.horizontal, 16)
            }
        default:
            if let text = block.text, !text.isEmpty {
                Text(text)
                    .font(.body)
                    .foregroundStyle(AppTheme.ink)
                    .lineSpacing(5)
                    .padding(.horizontal, 20)
                    .textSelection(.enabled)
            }
        }
    }
}
