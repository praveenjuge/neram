import Foundation
import NeramKit

enum UITestSignIn {
  static func runIfRequested(_ account: Account) async {
    let defaults = UserDefaults.standard
    guard case .signedOut = account.state,
      let email = defaults.string(forKey: "NeramReviewEmail"), !email.isEmpty,
      let code = defaults.string(forKey: "NeramReviewCode"), !code.isEmpty
    else { return }
    guard let secret = try? await account.sendCode(to: email) else { return }
    try? await account.signIn(email: email, code: code, deviceSecret: secret)
  }
}
