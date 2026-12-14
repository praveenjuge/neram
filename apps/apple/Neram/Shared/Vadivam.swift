import SwiftUI

extension ImageResource {
  static func vadivam(_ name: String) -> ImageResource {
    ImageResource(name: "vadivam-\(name)", bundle: .main)
  }

  static func vadivamSolid(_ name: String) -> ImageResource {
    ImageResource(name: "vadivam-solid-\(name)", bundle: .main)
  }
}

struct VadivamIcon: View {
  nonisolated private static let baselineHeightFraction: CGFloat = 0.8

  private let resource: ImageResource
  @ScaledMetric private var size: CGFloat

  init(
    _ name: String, solid: Bool = false, size: CGFloat = 20,
    relativeTo style: Font.TextStyle = .body
  ) {
    resource = solid ? .vadivamSolid(name) : .vadivam(name)
    _size = ScaledMetric(wrappedValue: size, relativeTo: style)
  }

  var body: some View {
    Image(resource)
      .resizable()
      .scaledToFit()
      .frame(width: size, height: size)
      .alignmentGuide(.firstTextBaseline) { $0.height * Self.baselineHeightFraction }
      .alignmentGuide(.lastTextBaseline) { $0.height * Self.baselineHeightFraction }
  }
}

extension Label where Title == Text, Icon == VadivamIcon {
  init(
    _ title: some StringProtocol, vadivam name: String, solid: Bool = false,
    size: CGFloat = 20, relativeTo style: Font.TextStyle = .body
  ) {
    self.init {
      Text(title)
    } icon: {
      VadivamIcon(name, solid: solid, size: size, relativeTo: style)
    }
  }

  init(_ title: some StringProtocol, largeVadivam name: String) {
    self.init(title, vadivam: name, size: 48, relativeTo: .largeTitle)
  }
}
