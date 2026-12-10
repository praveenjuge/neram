import Foundation

#if canImport(UIKit)
  import UIKit
#endif

/// Public build settings from Config/*.xcconfig, surfaced through Info.plist.
enum AppConfig {
  static let convexURL: URL = {
    guard let url = URL(string: value("CONVEX_URL")) else {
      fatalError("CONVEX_URL is not a URL. Fix it in apps/apple/Config/*.xcconfig.")
    }
    return url
  }()

  /// Unset in Debug, so development crashes stay local.
  static let sentryDSN = optionalValue("SENTRY_DSN")

  /// How this app appears on the web's sign-in approval page.
  @MainActor static var clientName: String {
    #if os(macOS)
      return "Neram for Mac"
    #else
      return "Neram for \(UIDevice.current.model)"
    #endif
  }

  private static func optionalValue(_ key: String) -> String? {
    guard let value = Bundle.main.object(forInfoDictionaryKey: key) as? String, !value.isEmpty
    else { return nil }
    return value
  }

  private static func value(_ key: String) -> String {
    guard let value = Bundle.main.object(forInfoDictionaryKey: key) as? String, !value.isEmpty
    else {
      fatalError("\(key) is missing. Set it in apps/apple/Config/*.xcconfig.")
    }
    return value
  }
}
