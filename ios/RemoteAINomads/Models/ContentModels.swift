import Foundation

struct GuideSourceHash: Codable, Equatable {
    let id: String
    let sha256: String
}

struct ContentSourceHashes: Codable, Equatable {
    let destinations: String
    let editorial: String
    let guides: [GuideSourceHash]
}

struct PriceObservation: Codable, Equatable, Identifiable {
    var id: String { "\(currency)-\(period)-\(sourceDate)-\(scope)" }
    let amount: Double?
    let currency: String
    let period: String
    let sourceDate: String
    let sourceDateKind: String
    let scope: String
    let isEstimate: Bool
}

struct City: Codable, Equatable, Identifiable {
    let id: String
    let name: String
    let country: String
    let timezone: String
    let recommendationFor: String
    let seasonalChoice: String
    let areasToCompare: String
    let goodFit: String
    let caveats: String
    let monthlyTotalBudget: Double?
    let budgetGap: String
    let prices: [PriceObservation]
}

struct GuideSource: Codable, Equatable {
    let title: String
    let url: String
    let scope: String
    let checkedOn: String
}

struct GuideBlock: Codable, Equatable {
    let type: String
    let level: Int?
    let text: String?
    let rows: [[String]]?
}

struct Guide: Codable, Equatable, Identifiable {
    let id: String
    let title: String
    let category: String
    let summary: String
    let relatedStayCheck: Bool
    let sources: [GuideSource]
    let blocks: [GuideBlock]
}

struct ContentDocument: Codable, Equatable {
    let schemaVersion: Int
    let updatedOn: String
    let editorialNote: String
    let sourceHashes: ContentSourceHashes
    let cities: [City]
    let guides: [Guide]
}

enum ContentStore {
    enum LoadError: Error, LocalizedError {
        case missingResource
        case decoding(Error)
        var errorDescription: String? {
            switch self {
            case .missingResource: return "找不到内置内容资源 content.json"
            case .decoding(let error): return "内容资源解析失败：\(error)"
            }
        }
    }

    static func load(bundle: Bundle = .main) throws -> ContentDocument {
        guard let url = bundle.url(forResource: "content", withExtension: "json") else {
            throw LoadError.missingResource
        }
        do {
            let data = try Data(contentsOf: url)
            return try JSONDecoder().decode(ContentDocument.self, from: data)
        } catch {
            throw LoadError.decoding(error)
        }
    }
}
