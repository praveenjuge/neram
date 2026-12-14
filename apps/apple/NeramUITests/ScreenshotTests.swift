import XCTest

/// App Store screenshots, taken by `bundle exec fastlane screenshots`. The
/// lane launches the app signed in as the App Review demo account, so the
/// screens show its workspace. Without the lane's launch arguments the test
/// skips itself.
final class ScreenshotTests: XCTestCase {
  @MainActor
  func testAppStoreScreenshots() throws {
    let app = XCUIApplication()
    setupSnapshot(app)
    guard app.launchArguments.contains("-NeramReviewCode") else {
      throw XCTSkip("Run through fastlane screenshots, which passes the demo account.")
    }
    app.launch()

    let tasks = app.buttons["Tasks"].firstMatch
    XCTAssertTrue(tasks.waitForExistence(timeout: 60), "Expected to be signed in")
    tasks.tap()
    snapshot("01-Tasks")

    for (index, tab) in ["Sprint", "Projects"].enumerated() {
      app.buttons[tab].firstMatch.tap()
      snapshot(String(format: "%02d-%@", index + 2, tab))
    }
    // Activity lives under Profile.
    app.buttons["Profile"].firstMatch.tap()
    app.buttons["Activity"].firstMatch.tap()
    snapshot("04-Activity")
  }
}
