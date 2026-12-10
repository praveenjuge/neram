// swift-tools-version: 6.2

import PackageDescription

let package = Package(
  name: "NeramKit",
  platforms: [.iOS(.v26), .macOS(.v26)],
  products: [
    .library(name: "NeramKit", targets: ["NeramKit"])
  ],
  dependencies: [
    .package(url: "https://github.com/get-convex/convex-swift", exact: "0.8.1")
  ],
  targets: [
    .target(
      name: "NeramKit",
      dependencies: [
        .product(name: "ConvexMobile", package: "convex-swift")
      ]
    ),
    .testTarget(
      name: "NeramKitTests",
      dependencies: ["NeramKit"]
    ),
  ]
)
