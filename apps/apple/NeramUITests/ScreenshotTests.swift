import XCTest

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
    app.buttons["Profile"].firstMatch.tap()
    app.buttons["Activity"].firstMatch.tap()
    snapshot("04-Activity")
  }
}
