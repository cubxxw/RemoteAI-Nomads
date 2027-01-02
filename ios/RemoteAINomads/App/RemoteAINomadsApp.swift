import SwiftUI

@main
struct RemoteAINomadsApp: App {
    private let content: ContentDocument

    init() {
        do {
            content = try ContentStore.load()
        } catch {
            fatalError("内置内容资源加载失败：\(error)")
        }
    }

    var body: some Scene {
        WindowGroup {
            RootView(content: content)
                .tint(AppTheme.accent)
        }
    }
}
