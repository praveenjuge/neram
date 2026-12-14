import Foundation

enum AppConfig {
  static let convexURL: URL = {
    guard let url = URL(string: value("CONVEX_URL")) else {
      fatalError("CONVEX_URL is not a URL. Fix it in apps/apple/Config/*.xcconfig.")
    }
    return url
  }()

  static let sentryDSN = optionalValue("SENTRY_DSN")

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
