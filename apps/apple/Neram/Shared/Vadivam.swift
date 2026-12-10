import SwiftUI

// Icons come from Vadivam (vadivam.praveenjuge.com), the same set the web and
// Android apps use. Each one is a template SVG in Assets.xcassets/Vadivam named
// "vadivam-<name>" (solid twins "vadivam-solid-<name>"), with the kebab-case
// names the web uses. Add an icon by copying its SVG from the vadivam npm
// package into a new imageset there.

extension ImageResource {
  /// An outline Vadivam icon, for `Label`, `Button`, and `Menu` images.
  static func vadivam(_ name: String) -> ImageResource {
    ImageResource(name: "vadivam-\(name)", bundle: .main)
  }

  /// A filled Vadivam icon.
  static func vadivamSolid(_ name: String) -> ImageResource {
    ImageResource(name: "vadivam-solid-\(name)", bundle: .main)
  }
}

/// A Vadivam icon drawn at a size that follows Dynamic Type, for layouts that
/// size an icon to sit beside text (rows, badges, empty states).
struct VadivamIcon: View {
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
      // Sit on the text baseline the way an SF Symbol does, centered on the
      // lowercase letters, when placed in a baseline-aligned stack.
      .alignmentGuide(.firstTextBaseline) { $0.height * 0.8 }
      .alignmentGuide(.lastTextBaseline) { $0.height * 0.8 }
  }
}

extension Label where Title == Text, Icon == VadivamIcon {
  /// A label whose Vadivam icon scales with `style`. Use it outside menus and
  /// toolbars, where an icon should match the text beside it.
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

  /// The large icon and title at the top of a `ContentUnavailableView`.
  init(_ title: some StringProtocol, largeVadivam name: String) {
    self.init(title, vadivam: name, size: 48, relativeTo: .largeTitle)
  }
}
