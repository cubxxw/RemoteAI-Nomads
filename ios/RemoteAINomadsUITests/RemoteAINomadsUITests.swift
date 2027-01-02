import XCTest

final class RemoteAINomadsUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testBrowseCityAndOpenStayCheck() {
        let app = XCUIApplication()
        app.launch()
        let chiangMai = app.staticTexts["清迈"].firstMatch
        XCTAssertTrue(chiangMai.waitForExistence(timeout: 8))
        attachScreenshot("home-light")
        chiangMai.tap()
        XCTAssertTrue(app.staticTexts["泰国"].firstMatch.waitForExistence(timeout: 5))
        attachScreenshot("city-detail-light")
        let checkButton = app.buttons["city.openStayCheck"]
        XCTAssertTrue(checkButton.waitForExistence(timeout: 5))
        checkButton.tap()
        XCTAssertTrue(app.staticTexts["停留核对"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["怎么核对"].exists)
        attachScreenshot("stay-span-light")
    }

    func testBrowseGuideAndGuideDetail() {
        let app = XCUIApplication()
        app.launch()
        app.tabBars.buttons["指南"].tap()
        let card = app.buttons["guide.card.entry-and-work"]
        XCTAssertTrue(card.waitForExistence(timeout: 8))
        attachScreenshot("guide-list-light")
        card.tap()
        XCTAssertTrue(app.staticTexts["入境、远程工作与税务分开核对"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["guide.openStayCheck"].waitForExistence(timeout: 5))
        attachScreenshot("guide-detail-light")
    }

    func testStayCheckS01FlowInRealApp() {
        let app = XCUIApplication()
        app.launch()
        app.tabBars.buttons["停留核对"].tap()

        let entry = app.textFields["stay.entry"]
        XCTAssertTrue(entry.waitForExistence(timeout: 8))
        clearAndType(entry, text: "2027-03-06")
        let exit = app.textFields["stay.exit"]
        clearAndType(exit, text: "2027-03-18")

        app.buttons["stay.calc.quota"].tap()
        let fixedCap = app.buttons["stay.capType.fixed_total"]
        if !fixedCap.isHittable { app.swipeUp() }
        fixedCap.tap()

        let days = app.textFields["stay.days"]
        if !days.isHittable { app.swipeUp() }
        clearAndType(days, text: "14")
        let used = app.textFields["stay.usedDays"]
        if !used.isHittable { app.swipeUp() }
        clearAndType(used, text: "2")
        if app.buttons["完成"].exists { app.buttons["完成"].tap() }

        tapIfNeeded(app, id: "stay.confirm.capBasis")
        tapIfNeeded(app, id: "stay.confirm.positiveIntegerDays")
        tapIfNeeded(app, id: "stay.confirm.inclusive")
        tapIfNeeded(app, id: "stay.confirm.samePermission")

        let historyChip = app.buttons["stay.history.confirmed_complete"]
        if !historyChip.isHittable { app.swipeUp() }
        historyChip.tap()
        XCTAssertTrue(historyChip.isSelected, "history chip should be selected after tap")
        let validityChip = app.buttons["stay.validity.not_applicable"]
        if !validityChip.isHittable { app.swipeUp() }
        validityChip.tap()

        let status = app.staticTexts["stay.result.status"]
        for _ in 0..<5 where !status.exists { app.swipeUp() }
        XCTAssertTrue(status.waitForExistence(timeout: 5))
        let debugMessage = app.staticTexts["stay.result.message"]
        XCTAssertEqual(status.label, "超出所填上限", debugMessage.exists ? debugMessage.label : app.debugDescription)
        let message = app.staticTexts["stay.result.message"]
        XCTAssertTrue(message.waitForExistence(timeout: 5))
        XCTAssertTrue(message.label.contains("共13天"))
        XCTAssertTrue(message.label.contains("超1天"))
        XCTAssertTrue(message.label.contains("2027-03-17"))
        XCTAssertTrue(message.label.contains("非官方裁决"))
        attachScreenshot("stay-s01-result-light")
    }

    func testStayCheckNeedsReviewWhenValidityUnknown() {
        let app = XCUIApplication()
        app.launch()
        app.tabBars.buttons["停留核对"].tap()
        XCTAssertTrue(app.textFields["stay.entry"].waitForExistence(timeout: 8))
        clearAndType(app.textFields["stay.entry"], text: "2027-03-06")
        clearAndType(app.textFields["stay.exit"], text: "2027-03-17")

        app.buttons["stay.calc.quota"].tap()
        tapIfNeeded(app, id: "stay.confirm.capBasis")
        tapIfNeeded(app, id: "stay.confirm.positiveIntegerDays")
        tapIfNeeded(app, id: "stay.confirm.inclusive")
        let historyChip = app.buttons["stay.history.confirmed_not_applicable"]
        if !historyChip.isHittable { app.swipeUp() }
        historyChip.tap()
        let days = app.textFields["stay.days"]
        if !days.isHittable { app.swipeUp() }
        clearAndType(days, text: "14")
        let status = app.staticTexts["stay.result.status"]
        for _ in 0..<5 where !status.exists { app.swipeUp() }
        XCTAssertTrue(status.waitForExistence(timeout: 5))
        XCTAssertEqual(status.label, "待核")
        let message = app.staticTexts["stay.result.message"]
        XCTAssertTrue(message.label.contains("待核：缺有效期用途，暂不试算"))
        XCTAssertFalse(message.label.contains("余"))
    }

    private func attachScreenshot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func clearAndType(_ element: XCUIElement, text: String) {
        if !element.isHittable { return }
        element.tap()
        if let existing = element.value as? String, !existing.isEmpty {
            let deletes = String(repeating: XCUIKeyboardKey.delete.rawValue, count: existing.count + 2)
            element.typeText(deletes)
        }
        element.typeText(text)
    }

    private func tapIfNeeded(_ app: XCUIApplication, id: String) {
        let element = app.switches[id].exists ? app.switches[id] : app.buttons[id]
        if element.exists && !element.isHittable { app.swipeUp() }
        if element.exists {
            if (element.value as? String) != "1" { element.tap() }
        }
    }
}
