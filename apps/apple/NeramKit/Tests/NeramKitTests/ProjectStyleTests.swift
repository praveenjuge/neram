import Foundation
import Testing

@testable import NeramKit

/// Keeps the native icon and color sets identical to the web's, which own the
/// keys stored in Convex.
struct ProjectStyleTests {
  static let webLib = FixtureTests.fixtures
    .deletingLastPathComponent()  // convex
    .deletingLastPathComponent()  // packages
    .deletingLastPathComponent()  // repository root
    .appending(path: "apps/web/src/lib")

  /// Keys declared inside `export const <name> = { ... }` in a web lib file.
  static func webKeys(file: String, object: String, pattern: String) throws -> [String] {
    let source = try String(contentsOf: webLib.appending(path: file), encoding: .utf8)
    let name = try #require(source.range(of: "\(object)"))
    let start = try #require(source.range(of: "= {", range: name.upperBound..<source.endIndex))
    let end = try #require(source.range(of: "\n}", range: start.upperBound..<source.endIndex))
    let body = String(source[start.upperBound..<end.lowerBound])
    let regex = try Regex(pattern).anchorsMatchLineEndings()
    return body.matches(of: regex).compactMap { $0.output[1].substring.map(String.init) }
  }

  @Test func iconKeysMatchTheWebInOrder() throws {
    let web = try Self.webKeys(
      file: "project-icon-set.ts", object: "PROJECT_ICONS",
      pattern: #"^\s+"?([a-z0-9-]+)"?:\s*[A-Z]"#)
    #expect(web.count == 142)
    #expect(ProjectStyle.icons.map(\.key) == web)
  }

  @Test func colorKeysMatchTheWebInOrder() throws {
    let web = try Self.webKeys(
      file: "project-colors.ts", object: "PROJECT_COLORS", pattern: #"^  ([a-z]+): \{"#)
    #expect(ProjectStyle.colors.map(\.key) == web)
  }

  @Test func unknownKeysFallBackToDefaults() {
    #expect(ProjectStyle.icon("not-an-icon").key == ProjectStyle.defaultIcon)
    #expect(ProjectStyle.icon(nil).key == ProjectStyle.defaultIcon)
    #expect(ProjectStyle.color("plaid").key == ProjectStyle.defaultColor)
  }

  /// Every project icon ships as a Vadivam template image in the app's assets.
  @Test func everyIconIsInTheAssetCatalog() {
    let assets = Self.webLib
      .deletingLastPathComponent()  // src
      .deletingLastPathComponent()  // web
      .deletingLastPathComponent()  // apps
      .appending(path: "apple/Neram/Resources/Assets.xcassets/Vadivam")
    let missing = ProjectStyle.icons.filter {
      let imageset = assets.appending(path: "vadivam-\($0.iconName).imageset")
      return !FileManager.default.fileExists(atPath: imageset.path(percentEncoded: false))
    }
    #expect(missing.isEmpty, "Missing Vadivam icons: \(missing.map(\.iconName))")
  }
}
