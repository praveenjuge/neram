import XCTest

final class LaunchTests: XCTestCase {
  /// A fresh install has no session, so the app must land on sign-in.
  @MainActor
  func testLaunchShowsSignIn() {
    let app = XCUIApplication()
    app.launch()
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
    XCTAssertTrue(
      app.buttons["signIn"].waitForExistence(timeout: 30), "Expected the Sign In button")
  }
}
