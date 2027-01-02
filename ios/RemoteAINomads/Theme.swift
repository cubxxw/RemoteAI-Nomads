import SwiftUI
import UIKit

enum AppTheme {
    static let accent = Color(red: 0.04, green: 0.43, blue: 0.40)
    static let accentStrong = Color(red: 0.02, green: 0.31, blue: 0.30)
    static let warm = Color(red: 0.84, green: 0.44, blue: 0.14)
    static let danger = Color(red: 0.72, green: 0.18, blue: 0.16)
    static let warning = Color(red: 0.72, green: 0.45, blue: 0.06)
    static let success = Color(red: 0.10, green: 0.50, blue: 0.27)

    static let background = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.06, green: 0.08, blue: 0.09, alpha: 1)
            : UIColor(red: 0.97, green: 0.96, blue: 0.93, alpha: 1)
    })
    static let surface = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.11, green: 0.14, blue: 0.15, alpha: 1)
            : UIColor(red: 1.0, green: 0.99, blue: 0.97, alpha: 1)
    })
    static let surfaceElevated = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.15, green: 0.19, blue: 0.20, alpha: 1)
            : UIColor(red: 0.94, green: 0.92, blue: 0.87, alpha: 1)
    })
    static let ink = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.94, green: 0.94, blue: 0.91, alpha: 1)
            : UIColor(red: 0.10, green: 0.12, blue: 0.12, alpha: 1)
    })
    static let muted = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.66, green: 0.69, blue: 0.67, alpha: 1)
            : UIColor(red: 0.38, green: 0.41, blue: 0.39, alpha: 1)
    })
    static let border = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(white: 1, alpha: 0.12)
            : UIColor(white: 0, alpha: 0.08)
    })
}

struct AppCard<Content: View>: View {
    let content: Content
    init(@ViewBuilder content: () -> Content) { self.content = content() }
    var body: some View {
        content
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(AppTheme.surface)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(AppTheme.border, lineWidth: 1)
            )
    }
}

struct SectionTitle: View {
    let title: String
    var body: some View {
        Text(title)
            .font(.system(.headline, design: .rounded).weight(.semibold))
            .foregroundStyle(AppTheme.ink)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct TagChip: View {
    let text: String
    var color: Color = AppTheme.accent
    var body: some View {
        Text(text)
            .font(.caption.weight(.semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(color.opacity(0.12))
            .clipShape(Capsule())
    }
}
