import InfinitaryKit
import SwiftUI
import XCTest
@testable import Infinitary

/// The captain, on the plan that gave each choice its line: "we can have a tooltip per button that has what the "a line per
/// button" has". A review button's own half gives VoiceOver the line as its hint, and its chevron, which opens the model
/// menu and presses nothing, gives none. A SwiftUI button's hint has no reader in a test, in the app or outside it.
@MainActor
final class PhoneChoiceHintTests: XCTestCase {
    func testAReviewButtonHintsWhatFollowsItsPress() throws {
        let line = "Another model looks for problems in this plan."
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene)
        window.rootViewController = UIHostingController(rootView: PhoneReviewSplit(
            id: "critique", label: "Critique", follows: line, kind: .secondary, armed: false, sending: false, keys: false,
            pick: nil, read: { .null }, choose: { _ in }, press: {}
        ))
        window.makeKeyAndVisible()
        defer { window.isHidden = true }
        window.layoutIfNeeded()
        XCTAssertEqual(button("card-action-critique", in: window)?.accessibilityHint, line)
        XCTAssertNil(try XCTUnwrap(button("review-model-critique", in: window)).accessibilityHint)
    }

    private func button(_ identifier: String, in window: UIWindow) -> UIButton? {
        var waiting: [UIView] = [window]
        while let view = waiting.popLast() {
            if let button = view as? UIButton, button.accessibilityIdentifier == identifier { return button }
            waiting += view.subviews
        }
        return nil
    }
}
