import SwiftUI

struct CityListView: View {
    let content: ContentDocument
    @State private var query = ""

    private var filtered: [City] {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return content.cities }
        return content.cities.filter { city in
            [city.name, city.country, city.goodFit, city.caveats, city.seasonalChoice, city.areasToCompare]
                .joined(separator: " ")
                .localizedCaseInsensitiveContains(trimmed)
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 14) {
                    hero
                    if filtered.isEmpty {
                        AppCard {
                            VStack(alignment: .leading, spacing: 6) {
                                Text("没有找到匹配的城市").font(.headline)
                                Text("试试城市名、国家或“安静”“咖啡馆”等关键词。")
                                    .font(.subheadline)
                                    .foregroundStyle(AppTheme.muted)
                            }
                        }
                        .padding(.horizontal, 16)
                    } else {
                        ForEach(filtered) { city in
                            NavigationLink {
                                CityDetailView(city: city)
                            } label: {
                                CityCard(city: city)
                            }
                            .buttonStyle(.plain)
                            .accessibilityIdentifier("city.card.\(city.id)")
                            .padding(.horizontal, 16)
                        }
                    }
                    Text(content.editorialNote)
                        .font(.footnote)
                        .foregroundStyle(AppTheme.muted)
                        .padding(.horizontal, 20)
                        .padding(.top, 4)
                        .padding(.bottom, 110)
                }
                .padding(.top, 8)
            }
            .background(AppTheme.background.ignoresSafeArea())
            .navigationTitle("目的地")
            .navigationBarTitleDisplayMode(.inline)
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "搜索城市、国家或特点")
        }
    }

    private var hero: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("RemoteAI Nomads")
                        .font(.system(size: 28, weight: .bold, design: .rounded))
                        .foregroundStyle(.white)
                    Text("先核对停留日期，再决定住在哪里")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(.white.opacity(0.9))
                }
                Spacer()
                Image(systemName: "location.north.circle.fill")
                    .font(.system(size: 42))
                    .foregroundStyle(.white.opacity(0.9))
            }
            HStack(spacing: 8) {
                heroPill("\(content.cities.count) 个目的地")
                if !content.updatedOn.isEmpty { heroPill("更新 \(content.updatedOn)") }
                heroPill("\(content.guides.count) 篇指南")
            }
            NavigationLink {
                StayCheckView()
            } label: {
                Label("打开停留日期核对", systemImage: "calendar.badge.checkmark")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.accentStrong)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 9)
                    .background(.white.opacity(0.95))
                    .clipShape(Capsule())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("home.openStayCheck")
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            LinearGradient(
                colors: [AppTheme.accentStrong, AppTheme.accent, Color(red: 0.15, green: 0.55, blue: 0.47)],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
        )
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
        .padding(.horizontal, 16)
        .shadow(color: AppTheme.accentStrong.opacity(0.22), radius: 14, y: 6)
    }

    private func heroPill(_ text: String) -> some View {
        Text(text)
            .font(.caption.weight(.semibold))
            .foregroundStyle(.white)
            .padding(.horizontal, 9)
            .padding(.vertical, 5)
            .background(.white.opacity(0.16))
            .clipShape(Capsule())
    }
}

struct CityCard: View {
    let city: City

    var body: some View {
        AppCard {
            VStack(alignment: .leading, spacing: 10) {
                HStack(alignment: .firstTextBaseline) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(city.name)
                            .font(.system(.title3, design: .rounded).weight(.semibold))
                            .foregroundStyle(AppTheme.ink)
                        Text(city.country)
                            .font(.subheadline)
                            .foregroundStyle(AppTheme.muted)
                    }
                    Spacer()
                    Image(systemName: "chevron.right")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(AppTheme.muted.opacity(0.7))
                }
                if !city.seasonalChoice.isEmpty {
                    Text(city.seasonalChoice)
                        .font(.subheadline)
                        .foregroundStyle(AppTheme.ink.opacity(0.88))
                        .lineLimit(3)
                        .multilineTextAlignment(.leading)
                }
                HStack(spacing: 8) {
                    TagChip(text: city.timezone)
                    if !city.recommendationFor.isEmpty {
                        TagChip(text: city.recommendationFor.replacingOccurrences(of: "_to_", with: " → "), color: AppTheme.warm)
                    }
                }
                if !city.goodFit.isEmpty {
                    Label(city.goodFit, systemImage: "person.2.wave.2")
                        .font(.footnote)
                        .foregroundStyle(AppTheme.muted)
                        .lineLimit(2)
                }
            }
        }
    }
}
