import Foundation
import NeramKit

/// The screenshot UI test (fastlane snapshot) signs in as the App Review demo
/// account by launching the app with `-NeramReviewEmail <email>` and
/// `-NeramReviewCode <code>`. Only a launch argument can set these, and the
/// code is a secret kept in Convex, so it does nothing for people using the app.
enum UITestSignIn {
  static func runIfRequested(_ account: Account) async {
    let defaults = UserDefaults.standard
    guard case .signedOut = account.state,
      let email = defaults.string(forKey: "NeramReviewEmail"), !email.isEmpty,
      let code = defaults.string(forKey: "NeramReviewCode"), !code.isEmpty
    else { return }
    try? await account.signIn(reviewEmail: email, code: code)
  }
}
