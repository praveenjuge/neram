import SwiftUI

extension Color {
  static var groupedBackground: Color {
    #if os(iOS)
      Color(.systemGroupedBackground)
    #else
      Color(nsColor: .windowBackgroundColor)
    #endif
  }
}
