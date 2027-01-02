import XCTest
@testable import RemoteAINomads

final class ContentTests: XCTestCase {
    func testBundledContentDecodesAndCoversCitiesAndGuides() throws {
        let content = try ContentStore.load(bundle: .main)
        XCTAssertEqual(content.cities.count, 27)
        XCTAssertEqual(content.guides.count, 25)
        XCTAssertTrue(content.cities.contains { $0.id == "chiang-mai" && $0.country == "泰国" })
        XCTAssertTrue(content.guides.contains { $0.id == "entry-and-work" && $0.relatedStayCheck })
        XCTAssertTrue(content.guides.contains { $0.id == "article-34" && $0.title.contains("签证有效期和停留期") })
        XCTAssertTrue(content.guides.allSatisfy { !$0.blocks.isEmpty })
        XCTAssertTrue(content.cities.allSatisfy { !$0.name.isEmpty && !$0.country.isEmpty && !$0.timezone.isEmpty })
        XCTAssertFalse(content.updatedOn.isEmpty)
    }

    func testCityContentCarriesBudgetAndCaveats() throws {
        let content = try ContentStore.load(bundle: .main)
        let chiangMai = try XCTUnwrap(content.cities.first { $0.id == "chiang-mai" })
        XCTAssertFalse(chiangMai.caveats.isEmpty)
        XCTAssertFalse(chiangMai.seasonalChoice.isEmpty)
        XCTAssertFalse(chiangMai.budgetGap.isEmpty)
        XCTAssertFalse(chiangMai.prices.isEmpty)
        XCTAssertTrue(chiangMai.prices.contains { $0.currency == "THB" || $0.currency == "USD" })
        XCTAssertTrue(chiangMai.prices.contains { $0.sourceDateKind == "published_on" })
    }
}
