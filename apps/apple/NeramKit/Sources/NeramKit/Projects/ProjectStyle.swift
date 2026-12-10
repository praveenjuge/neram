import Foundation

/// Project icons and colors. Keys are the web's stable identifiers stored in
/// Convex (apps/web/src/lib/project-icons.ts and project-colors.ts); each icon
/// maps to the same Vadivam icon the web renders, bundled in the app's asset
/// catalog as "vadivam-<name>". Unknown keys fall back to the defaults, as on
/// the web.
public enum ProjectStyle {
  public static let defaultIcon = "folder-kanban"
  public static let defaultColor = "slate"

  public struct Icon: Hashable, Sendable, Identifiable {
    public let key: String
    /// The Vadivam icon name (vadivam.praveenjuge.com), the same glyph the web uses.
    public let iconName: String
    public var id: String { key }
    /// Search label, matching the web picker: hyphens become spaces.
    public var label: String { key.replacingOccurrences(of: "-", with: " ") }
  }

  public struct Color: Hashable, Sendable, Identifiable {
    public let key: String
    /// Tailwind 500 shade, `0xRRGGBB`.
    public let hex: UInt32
    public var id: String { key }
    public var label: String { key.prefix(1).uppercased() + key.dropFirst() }
  }

  /// Picker order matches the web.
  public static let icons: [Icon] = iconTable.map { Icon(key: $0.0, iconName: $0.1) }
  public static let colors: [Color] = colorTable.map { Color(key: $0.0, hex: $0.1) }

  public static func icon(_ key: String?) -> Icon {
    iconsByKey[key ?? ""] ?? iconsByKey[defaultIcon]!
  }

  public static func color(_ key: String?) -> Color {
    colorsByKey[key ?? ""] ?? colorsByKey[defaultColor]!
  }

  private static let iconsByKey = Dictionary(uniqueKeysWithValues: icons.map { ($0.key, $0) })
  private static let colorsByKey = Dictionary(uniqueKeysWithValues: colors.map { ($0.key, $0) })

  private static let colorTable: [(String, UInt32)] = [
    ("slate", 0x64748B), ("gray", 0x6B7280), ("zinc", 0x71717A), ("neutral", 0x737373),
    ("stone", 0x78716C), ("red", 0xEF4444), ("rose", 0xF43F5E), ("orange", 0xF97316),
    ("amber", 0xF59E0B), ("yellow", 0xEAB308), ("lime", 0x84CC16), ("green", 0x22C55E),
    ("emerald", 0x10B981), ("teal", 0x14B8A6), ("cyan", 0x06B6D4), ("sky", 0x0EA5E9),
    ("blue", 0x3B82F6), ("indigo", 0x6366F1), ("violet", 0x8B5CF6), ("purple", 0xA855F7),
    ("fuchsia", 0xD946EF), ("pink", 0xEC4899),
  ]

  private static let iconTable: [(String, String)] = [
    // Boards & planning
    ("folder-kanban", "folder-kanban"), ("list-checks", "list-checks"),
    ("layout-grid", "layout-grid"), ("check-check", "check-check"), ("folder", "folder"),
    ("archive", "archive"), ("inbox", "inbox"), ("clipboard", "clipboard"),
    ("clipboard-list", "clipboard-list"), ("sticky-note", "sticky-note"),
    ("notebook-pen", "notebook-pen"), ("file-text", "file-text"), ("calendar", "calendar"),
    ("calendar-days", "calendar-days"), ("timer", "timer"), ("pin", "pin"), ("tag", "tag"),
    ("hash", "hash"), ("flag", "flag"), ("bookmark", "bookmark"), ("target", "target"),
    ("briefcase", "briefcase"),
    // Goals & energy
    ("rocket", "rocket"), ("star", "star"), ("sparkles", "sparkles"), ("zap", "zap"),
    ("flame", "flame"), ("trophy", "trophy"), ("medal", "medal"), ("award", "award"),
    ("crown", "crown"), ("gem", "gem"), ("diamond", "diamond"), ("gift", "gift"),
    ("heart", "heart"), ("smile", "face-slightly-smiling"), ("lightbulb", "lightbulb"),
    ("compass", "compass"),
    // Engineering
    ("code", "code"), ("terminal", "terminal"), ("binary", "binary"), ("git-branch", "git-branch"),
    ("database", "database"), ("server", "server"), ("cpu", "cpu"), ("component", "component"),
    ("layers", "layers"), ("box", "box"), ("boxes", "boxes"), ("package", "package"),
    ("bot", "bot"), ("cog", "cog"), ("atom", "atom"), ("brain", "brain"), ("bug", "bug"),
    ("activity", "activity"), ("wrench", "wrench"), ("key", "key"), ("lock", "lock"),
    // Design & media
    ("pen-tool", "pen-tool"), ("pencil", "pencil"), ("brush", "brush"),
    ("paintbrush", "paintbrush"), ("palette", "palette"), ("shapes", "shapes"), ("ruler", "ruler"),
    ("scissors", "scissors"), ("image", "image"), ("camera", "camera"), ("aperture", "aperture"),
    ("film", "film"), ("video", "video"), ("mic", "mic"), ("music", "eighth-notes"),
    ("headphones", "headphones"),
    // Communication & people
    ("mail", "mail"), ("message-square", "message-square"), ("message-circle", "message-circle"),
    ("send", "send"), ("phone", "phone"), ("megaphone", "megaphone"), ("at-sign", "at-sign"),
    ("bell", "bell"), ("users", "users"), ("user", "user"), ("book-open", "book-open"),
    ("graduation-cap", "graduation-cap"),
    // Places & weather
    ("globe", "globe"), ("map", "map"), ("map-pin", "map-pin"), ("plane", "plane"),
    ("anchor", "anchor"), ("mountain", "mountain"), ("tent", "tent"), ("house", "house"),
    ("cloud", "cloud"), ("sun", "sun"), ("moon", "moon"), ("snowflake", "snowflake"),
    ("wind", "wind"), ("umbrella", "umbrella"),
    // Commerce
    ("shopping-cart", "shopping-cart"), ("shopping-bag", "shopping-bag"),
    ("credit-card", "credit-card"), ("wallet", "wallet"), ("dollar-sign", "dollar-sign"),
    ("coins", "coins"), ("line-chart", "chart-line"), ("ticket", "ticket"), ("truck", "truck"),
    // Food & drink
    ("coffee", "coffee"), ("cup-soda", "cup-soda"), ("wine", "wine"), ("pizza", "pizza"),
    ("cake", "cake"), ("apple", "apple"), ("carrot", "carrot"), ("cherry", "cherry"),
    ("croissant", "croissant"), ("ice-cream-cone", "ice-cream-cone"), ("salad", "salad"),
    ("utensils", "utensils"),
    // Play & sport
    ("dumbbell", "dumbbell"), ("bike", "person-cycling"), ("car", "car"),
    ("gamepad-2", "gamepad-2"), ("puzzle", "puzzle"), ("swords", "swords"), ("shield", "shield"),
    ("ghost", "ghost"), ("wifi", "wifi"),
    // Nature & animals
    ("leaf", "leaf"), ("sprout", "sprout"), ("trees", "trees"), ("feather", "feather"),
    ("bird", "bird"), ("cat", "cat"), ("dog", "dog"), ("fish", "fish"), ("rabbit", "rabbit"),
    ("paw-print", "paw-print"), ("beaker", "beaker"),
  ]
}
