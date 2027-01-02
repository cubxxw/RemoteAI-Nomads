import SwiftUI

struct GuideListView: View {
    let guides: [Guide]
    @State private var query = ""
    @State private var selectedCategory = "全部"

    private var categories: [String] {
        var result = ["全部"]
        for guide in guides where !result.contains(guide.category) {
            result.append(guide.category)
        }
        return result
    }

    private var filtered: [Guide] {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        return guides.filter { guide in
            let categoryOK = selectedCategory == "全部" || guide.category == selectedCategory
            guard categoryOK else { return false }
            guard !trimmed.isEmpty else { return true }
            return [guide.title, guide.summary, guide.category, guide.blocks.compactMap { $0.text }.joined(separator: " ")]
                .joined(separator: " ")
                .localizedCaseInsensitiveContains(trimmed)
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    categoryChips
                    if filtered.isEmpty {
                        AppCard {
                            Text("没有找到匹配的指南").font(.headline)
                        }
                        .padding(.horizontal, 16)
                    } else {
                        ForEach(filtered) { guide in
                            NavigationLink {
                                GuideDetailView(guide: guide)
                            } label: {
                                GuideCard(guide: guide)
                            }
                            .buttonStyle(.plain)
                            .accessibilityIdentifier("guide.card.\(guide.id)")
                            .padding(.horizontal, 16)
                        }
                    }
                }
                .padding(.top, 10)
                .padding(.bottom, 110)
            }
            .background(AppTheme.background.ignoresSafeArea())
            .navigationTitle("指南")
            .navigationBarTitleDisplayMode(.inline)
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "搜索指南内容")
        }
    }

    private var categoryChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(categories, id: \.self) { category in
                    Button {
                        selectedCategory = category
                    } label: {
                        Text(category)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(selectedCategory == category ? .white : AppTheme.ink)
                            .padding(.horizontal, 13)
                            .padding(.vertical, 8)
                            .background(selectedCategory == category ? AppTheme.accent : AppTheme.surface)
                            .clipShape(Capsule())
                            .overlay(Capsule().stroke(AppTheme.border, lineWidth: selectedCategory == category ? 0 : 1))
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("guide.category.\(category)")
                }
            }
            .padding(.horizontal, 16)
        }
    }
}

struct GuideCard: View {
    let guide: Guide

    var body: some View {
        AppCard {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    TagChip(text: guide.category)
                    if guide.relatedStayCheck { TagChip(text: "可配合停留核对", color: AppTheme.warm) }
                    Spacer()
                    Image(systemName: "chevron.right")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(AppTheme.muted.opacity(0.7))
                }
                Text(guide.title)
                    .font(.system(.title3, design: .rounded).weight(.semibold))
                    .foregroundStyle(AppTheme.ink)
                    .multilineTextAlignment(.leading)
                if !guide.summary.isEmpty {
                    Text(guide.summary)
                        .font(.subheadline)
                        .foregroundStyle(AppTheme.muted)
                        .lineLimit(3)
                        .multilineTextAlignment(.leading)
                }
            }
        }
    }
}
