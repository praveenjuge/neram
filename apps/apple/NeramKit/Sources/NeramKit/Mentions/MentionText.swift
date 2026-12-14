import Foundation

public enum MentionText {
  public enum Segment: Hashable, Sendable {
    case text(String)
    case mention(Mention)
  }

  public static func segments(body: String, mentions: [Mention]) -> [Segment] {
    let utf16 = body.utf16
    var segments: [Segment] = []
    var cursor = 0
    for mention in mentions.sorted(by: { $0.utf16Start < $1.utf16Start }) {
      let start = Int(mention.utf16Start)
      let end = start + Int(mention.utf16Length)
      guard start >= cursor, end <= utf16.count, mention.utf16Length > 0 else { continue }
      if start > cursor, let text = substring(body, from: cursor, to: start) {
        segments.append(.text(text))
      }
      segments.append(.mention(mention))
      cursor = end
    }
    if cursor < utf16.count, let text = substring(body, from: cursor, to: utf16.count) {
      segments.append(.text(text))
    }
    return segments
  }

  public static func utf16Offsets(of range: Range<String.Index>, in text: String) -> (
    start: Int, length: Int
  ) {
    let start = text.utf16.distance(from: text.startIndex, to: range.lowerBound)
    let length = text.utf16.distance(from: range.lowerBound, to: range.upperBound)
    return (start, length)
  }

  public static func range(utf16Start start: Int, utf16Length length: Int, in text: String)
    -> Range<String.Index>?
  {
    let utf16 = text.utf16
    guard start >= 0, length >= 0, start + length <= utf16.count else { return nil }
    let lower = utf16.index(utf16.startIndex, offsetBy: start)
    let upper = utf16.index(lower, offsetBy: length)
    guard let lowerBound = lower.samePosition(in: text),
      let upperBound = upper.samePosition(in: text)
    else { return nil }
    return lowerBound..<upperBound
  }

  public static func query(in text: String, caret: String.Index) -> (
    query: String, start: String.Index
  )? {
    var index = caret
    while index > text.startIndex {
      let previous = text.index(before: index)
      let character = text[previous]
      if character == "@" {
        guard
          previous == text.startIndex || [" ", "\n"].contains(text[text.index(before: previous)])
        else { return nil }
        return (String(text[text.index(after: previous)..<caret]), previous)
      }
      if character == " " || character == "\n" { return nil }
      index = previous
    }
    return nil
  }

  public static func mentions(in body: String, tokens: [(subject: String, label: String)])
    -> [Mention]
  {
    var taken: [Range<String.Index>] = []
    var mentions: [Mention] = []
    for token in tokens {
      let text = "@\(token.label)"
      var searchFrom = body.startIndex
      var found: Range<String.Index>?
      while let range = body.range(of: text, range: searchFrom..<body.endIndex) {
        if !taken.contains(where: { $0.overlaps(range) }) {
          found = range
          break
        }
        searchFrom = body.index(after: range.lowerBound)
      }
      guard let range = found else { continue }
      taken.append(range)
      let (start, length) = utf16Offsets(of: range, in: body)
      mentions.append(
        Mention(
          utf16Start: start, utf16Length: length, subject: token.subject, label: token.label))
    }
    return mentions.sorted { $0.utf16Start < $1.utf16Start }
  }

  private static func substring(_ text: String, from start: Int, to end: Int) -> String? {
    range(utf16Start: start, utf16Length: end - start, in: text).map { String(text[$0]) }
  }
}

extension String {
  public func prefix(utf16Limit limit: Int) -> String {
    guard utf16.count > limit else { return self }
    var result = ""
    var used = 0
    for character in self {
      let size = character.utf16.count
      if used + size > limit { break }
      result.append(character)
      used += size
    }
    return result
  }
}
