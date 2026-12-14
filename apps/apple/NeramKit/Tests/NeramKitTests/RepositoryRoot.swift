import Foundation

let repositoryRoot: URL = {
  var directory = URL(filePath: #filePath).deletingLastPathComponent()
  while !FileManager.default.fileExists(atPath: directory.appending(path: ".git").path()),
    directory.pathComponents.count > 1
  {
    directory.deleteLastPathComponent()
  }
  return directory
}()
