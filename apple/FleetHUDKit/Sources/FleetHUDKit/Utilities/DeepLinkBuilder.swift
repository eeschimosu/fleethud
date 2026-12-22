import Foundation

public enum DeepLinkBuilder {
    public static func t3ThreadURL(threadId: String, hostId: String? = nil) -> URL? {
        let sanitizedThread = threadId.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !sanitizedThread.isEmpty else { return nil }
        guard sanitizedThread.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" || $0 == ":" }) else {
            return nil
        }

        var components = URLComponents()
        components.scheme = "t3code"
        components.host = "thread"
        components.path = "/\(sanitizedThread)"
        if let hostId, !hostId.isEmpty {
            components.queryItems = [URLQueryItem(name: "host", value: hostId)]
        }
        return components.url
    }

    public static func isAllowedScheme(_ url: URL) -> Bool {
        guard let scheme = url.scheme?.lowercased() else { return false }
        return scheme == "t3code" || scheme == "https"
    }
}
