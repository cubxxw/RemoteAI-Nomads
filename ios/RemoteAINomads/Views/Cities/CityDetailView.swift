import SwiftUI

struct CityDetailView: View {
    let city: City

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                header
                NavigationLink {
                    StayCheckView(city: city)
                } label: {
                    Label("用\(city.name)当地日期核对停留", systemImage: "calendar.badge.checkmark")
                        .font(.headline.weight(.semibold))
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(AppTheme.accent)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("city.openStayCheck")
                .padding(.horizontal, 16)

                if !city.seasonalChoice.isEmpty {
                    section("季节与推荐", icon: "sun.max.fill") {
                        Text(city.seasonalChoice)
                            .font(.body)
                            .foregroundStyle(AppTheme.ink)
                        if !city.recommendationFor.isEmpty {
                            Text("推荐窗口：\(city.recommendationFor.replacingOccurrences(of: "_to_", with: " → "))")
                                .font(.footnote)
                                .foregroundStyle(AppTheme.muted)
                        }
                    }
                }
                if !city.goodFit.isEmpty {
                    section("适合谁", icon: "person.2.fill") {
                        Text(city.goodFit).font(.body).foregroundStyle(AppTheme.ink)
                    }
                }
                if !city.areasToCompare.isEmpty {
                    section("比较区域", icon: "map.fill") {
                        Text(city.areasToCompare).font(.body).foregroundStyle(AppTheme.ink)
                    }
                }
                if !city.caveats.isEmpty {
                    section("出发前核对这些", icon: "checkmark.shield.fill") {
                        Text(city.caveats).font(.body).foregroundStyle(AppTheme.ink)
                    }
                }
                section("预算与价格线索", icon: "banknote.fill") {
                    if let budget = city.monthlyTotalBudget {
                        Text("月预算线索：\(budget.formatted(.number.precision(.fractionLength(0))))")
                            .font(.body.weight(.medium))
                            .foregroundStyle(AppTheme.ink)
                    } else if !city.budgetGap.isEmpty {
                        Text(city.budgetGap).font(.body).foregroundStyle(AppTheme.muted)
                    }
                    if city.prices.isEmpty {
                        Text("暂无价格观察。").font(.footnote).foregroundStyle(AppTheme.muted)
                    } else {
                        ForEach(city.prices) { price in
                            VStack(alignment: .leading, spacing: 3) {
                                HStack(alignment: .firstTextBaseline, spacing: 6) {
                                    if let amount = price.amount {
                                        Text("\(amount.formatted(.number.precision(.fractionLength(0...2)))) \(price.currency)")
                                            .font(.subheadline.weight(.semibold))
                                            .foregroundStyle(AppTheme.ink)
                                    }
                                    if !price.period.isEmpty {
                                        Text(price.period).font(.caption).foregroundStyle(AppTheme.muted)
                                    }
                                    if price.isEstimate { TagChip(text: "非城市均价", color: AppTheme.warm) }
                                }
                                if !price.scope.isEmpty {
                                    Text(price.scope).font(.footnote).foregroundStyle(AppTheme.muted)
                                }
                                if !price.sourceDate.isEmpty {
                                    let dateLabel = price.sourceDateKind == "published_on" ? "发布日" : "核读日"
                                    Text("\(dateLabel)：\(price.sourceDate)").font(.caption2).foregroundStyle(AppTheme.muted)
                                }
                            }
                            .padding(.top, 6)
                        }
                    }
                }
            }
            .padding(.vertical, 10)
            .padding(.bottom, 90)
        }
        .background(AppTheme.background.ignoresSafeArea())
        .navigationTitle(city.name)
        .navigationBarTitleDisplayMode(.inline)
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(city.name)
                .font(.system(size: 32, weight: .bold, design: .rounded))
                .foregroundStyle(.white)
            Text(city.country)
                .font(.title3.weight(.medium))
                .foregroundStyle(.white.opacity(0.9))
            HStack(spacing: 8) {
                Label(city.timezone, systemImage: "globe.asia.australia.fill")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(.white.opacity(0.18))
                    .clipShape(Capsule())
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            LinearGradient(
                colors: [AppTheme.accentStrong, AppTheme.accent],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
        )
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
        .padding(.horizontal, 16)
    }

    private func section<Content: View>(_ title: String, icon: String, @ViewBuilder content: () -> Content) -> some View {
        AppCard {
            VStack(alignment: .leading, spacing: 10) {
                Label(title, systemImage: icon)
                    .font(.system(.headline, design: .rounded).weight(.semibold))
                    .foregroundStyle(AppTheme.ink)
                content()
            }
        }
        .padding(.horizontal, 16)
    }
}
