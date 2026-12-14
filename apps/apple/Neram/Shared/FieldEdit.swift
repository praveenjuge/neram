struct FieldEdit {
  struct Conflict {
    let mine: String
    let latest: String?
  }

  var draft: String?
  var base: String?
  var conflict: Conflict?
  private(set) var savesInFlight = 0
  private(set) var saved: String?

  var isSaving: Bool { savesInFlight > 0 }

  func known(live: String) -> String { saved ?? live }

  mutating func edit(_ value: String, startingFrom known: String) {
    if base == nil { base = known }
    draft = value
  }

  mutating func stopEditing() {
    draft = nil
    base = nil
  }

  mutating func beginSave() { savesInFlight += 1 }

  mutating func endSave() { savesInFlight -= 1 }

  mutating func remember(saved value: String) { saved = value }

  mutating func forget(saved value: String) {
    if saved == value { saved = nil }
  }

  mutating func settle(live: String) {
    if live == saved || !isSaving { saved = nil }
  }
}
