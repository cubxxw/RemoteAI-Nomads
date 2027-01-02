import SwiftUI

struct RootView: View {
    let content: ContentDocument

    var body: some View {
        TabView {
            CityListView(content: content)
                .tabItem { Label("城市", systemImage: "mappin.and.ellipse") }
            GuideListView(guides: content.guides)
                .tabItem { Label("指南", systemImage: "book.closed.fill") }
            StayCheckView()
                .tabItem { Label("停留核对", systemImage: "calendar.badge.checkmark") }
        }
        .tint(AppTheme.accent)
    }
}
