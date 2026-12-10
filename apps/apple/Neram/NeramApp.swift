import NeramKit
import SwiftUI

@main
struct NeramApp: App {
  @State private var account: Account
  @State private var session: AppSession
  @State private var links = DeepLinkRouter()

  init() {
    CrashReporting.start()
    let account = Account(
      http: ConvexHTTP(deploymentURL: AppConfig.convexURL),
      store: KeychainSessionStore(),
      clientName: AppConfig.clientName)
    account.load()
    _account = State(initialValue: account)
    _session = State(
      initialValue: AppSession(
        client: NeramClient(deploymentURL: AppConfig.convexURL.absoluteString, account: account)))
  }

  var body: some Scene {
    WindowGroup {
      RootView()
        .environment(account)
        .environment(session)
        .environment(links)
        .onOpenURL { url in
          if SignIn.isCallback(url) {
            Task { try? await account.finishSignIn() }
          } else {
            links.open(url)
          }
        }
    }
  }
}
