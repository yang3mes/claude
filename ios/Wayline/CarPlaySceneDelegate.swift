import CarPlay
import MapKit
import UIKit

/// CarPlay navigation app. Apple's templates draw the turn card, trip previews, lists and buttons;
/// the Wayline web app draws the map underneath, with the user's own vehicle, route colours, sounds and font.
final class CarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate {
    private var interface: CPInterfaceController?
    private var host: WebHost?
    private let map = CPMapTemplate()
    private var trip: CPTrip?
    private var navigation: CPNavigationSession?
    private var maneuvers: [CPManeuver] = []
    private var shownStep = -1
    private var previewKey = ""
    private var paused = false
    private var muted = false
    private var imperial = true
    private var biking = false
    private var traffic = ""

    private var searchID = 0
    private var searchDone: (([CPListItem]) -> Void)?
    private var found: [[String: Any]] = []
    private var listTitle = ""

    // MARK: Scene

    func templateApplicationScene(_ scene: CPTemplateApplicationScene, didConnect interfaceController: CPInterfaceController, to window: CPWindow) {
        interface = interfaceController
        let host = WebHost(car: true)
        host.onMessage = { [weak self] type, body in self?.receive(type, body) }
        window.rootViewController = host.controller
        self.host = host

        map.mapDelegate = self
        map.automaticallyHidesNavigationBar = true
        showIdleButtons()
        interfaceController.setRootTemplate(map, animated: false, completion: nil)

        // Take over a trip already running on the phone, and keep the phone quiet while the car guides.
        Session.shared.phone?.call("companion", true)
        if let destination = Session.shared.phoneDestination { host.call("startTo", destination) }
    }

    func templateApplicationScene(_ scene: CPTemplateApplicationScene, didDisconnect interfaceController: CPInterfaceController, from window: CPWindow) {
        Session.shared.phone?.call("companion", false)
        navigation?.cancelTrip()
        navigation = nil
        if let host { LocationFeed.shared.setGuiding(false, for: host) }
        host = nil
        interface = nil
        window.rootViewController = nil
    }

    // MARK: Buttons

    private func button(_ symbol: String, _ action: @escaping () -> Void) -> CPMapButton {
        let b = CPMapButton { _ in action() }
        b.image = UIImage(systemName: symbol)
        return b
    }

    private func showIdleButtons() {
        map.leadingNavigationBarButtons = [
            CPBarButton(title: "Search") { [weak self] _ in self?.openSearch() },
            CPBarButton(title: "Places") { [weak self] _ in self?.host?.call("saved") }
        ]
        map.trailingNavigationBarButtons = [
            CPBarButton(title: "Nearby") { [weak self] _ in self?.showNearby() },
            CPBarButton(title: biking ? "Biking" : "Driving") { [weak self] _ in self?.chooseMode() }
        ]
        showMapButtons()
    }

    private func showDrivingButtons() {
        map.leadingNavigationBarButtons = [CPBarButton(title: "End") { [weak self] _ in self?.host?.call("end") }]
        let sound = CPBarButton(title: muted ? "Unmute" : "Mute") { [weak self] _ in
            guard let self else { return }
            self.muted.toggle()
            self.host?.call("mute", self.muted)
            self.showDrivingButtons()
        }
        map.trailingNavigationBarButtons = [CPBarButton(title: "Overview") { [weak self] _ in self?.host?.call("overview") }, sound]
        showMapButtons()
    }

    private func showMapButtons() {
        map.mapButtons = [
            button("location.fill") { [weak self] in self?.host?.call("recenter") },
            button("view.3d") { [weak self] in self?.host?.call("toggleView") },
            button("plus.magnifyingglass") { [weak self] in self?.host?.call("zoom", 1) },
            button("minus.magnifyingglass") { [weak self] in self?.host?.call("zoom", -1) }
        ]
    }

    // MARK: Search and lists

    private func openSearch() {
        let search = CPSearchTemplate()
        search.delegate = self
        interface?.pushTemplate(search, animated: true, completion: nil)
    }

    private func nearby(_ kind: String, _ title: String) {
        searchID += 1
        searchDone = nil
        listTitle = title
        host?.call("nearby", kind, searchID)
    }

    private func row(_ text: String, _ symbol: String, _ action: @escaping () -> Void) -> CPListItem {
        let item = CPListItem(text: text, detailText: nil, image: UIImage(systemName: symbol))
        item.handler = { _, done in action(); done() }
        return item
    }

    private func showNearby() {
        showList("Nearby", [
            row("Gas", "fuelpump.fill") { [weak self] in self?.nearby("fuel", "Gas nearby") },
            row("Charging", "bolt.fill") { [weak self] in self?.nearby("charge", "Charging nearby") },
            row("Food", "fork.knife") { [weak self] in self?.nearby("food", "Food nearby") },
            row("Coffee", "cup.and.saucer.fill") { [weak self] in self?.nearby("coffee", "Coffee nearby") }
        ])
    }

    /// Biking uses bike routes and riding times.
    private func chooseMode() {
        showList("Travel mode", [
            row(biking ? "Drive" : "Drive (current)", "car.fill") { [weak self] in self?.setMode("car") },
            row(biking ? "Bike (current)" : "Bike", "bicycle") { [weak self] in self?.setMode("bike") }
        ])
    }

    private func setMode(_ mode: String) {
        biking = mode == "bike"
        host?.call("mode", mode)
        interface?.popToRootTemplate(animated: true, completion: nil)
        showIdleButtons()
    }

    private func item(_ place: [String: Any], title: String? = nil) -> CPListItem {
        let item = CPListItem(text: title ?? place["name"] as? String, detailText: title == nil ? place["sub"] as? String : place["name"] as? String)
        item.userInfo = place
        item.handler = { [weak self] _, done in self?.choose(place); done() }
        return item
    }

    private func choose(_ place: [String: Any]) {
        interface?.popToRootTemplate(animated: true, completion: nil)
        previewKey = ""
        host?.call("plan", place)
    }

    private func showList(_ title: String, _ items: [CPListItem]) {
        let list = CPListTemplate(title: title, sections: [CPListSection(items: items)])
        list.emptyViewTitleVariants = ["Nothing found"]
        interface?.pushTemplate(list, animated: true, completion: nil)
    }

    private func alert(_ text: String) {
        let action = CPAlertAction(title: "OK", style: .default) { [weak self] _ in self?.interface?.dismissTemplate(animated: true, completion: nil) }
        interface?.presentTemplate(CPAlertTemplate(titleVariants: [text], actions: [action]), animated: true, completion: nil)
    }

    // MARK: Messages from the map engine

    private func receive(_ type: String, _ body: [String: Any]) {
        if let value = body["imperial"] as? Bool { imperial = value }
        switch type {
        case "results":
            guard body["id"] as? Int == searchID else { return }
            found = body["items"] as? [[String: Any]] ?? []
            if let done = searchDone { done(found.map { item($0) }); searchDone = nil } else { showList(listTitle, found.map { item($0) }) }
        case "saved":
            var items: [CPListItem] = []
            if let home = body["home"] as? [String: Any] { items.append(item(home, title: "Home")) }
            if let work = body["work"] as? [String: Any] { items.append(item(work, title: "Work")) }
            items += (body["recents"] as? [[String: Any]] ?? []).map { item($0) }
            showList("Places", items)
        case "route":
            if body["state"] as? String == "nav" { beginOrRefresh(body) } else { preview(body) }
        case "progress":
            traffic = body["traffic"] as? String ?? ""
            progress(body)
        case "traffic":
            showTraffic(body)
        case "ready":
            host?.call("mode") // answers with a "state" message
        case "state":
            state(body)
        default:
            break
        }
    }

    /// Apple's own card for a slowdown ahead. It closes by itself.
    private func showTraffic(_ body: [String: Any]) {
        guard navigation != nil, let title = body["title"] as? String else { return }
        let ok = CPAlertAction(title: "OK", style: .default) { _ in }
        let card = CPNavigationAlert(titleVariants: [title], subtitleVariants: [body["detail"] as? String ?? ""], image: UIImage(systemName: "exclamationmark.triangle.fill"), primaryAction: ok, secondaryAction: nil, duration: 10)
        map.present(navigationAlert: card, animated: true)
    }

    private func state(_ body: [String: Any]) {
        if let mode = body["mode"] as? String, (mode == "bike") != biking {
            biking = mode == "bike"
            if navigation == nil { showIdleButtons() }
        }
        if let error = body["error"] as? String, !error.isEmpty { alert(error) }
        switch body["state"] as? String {
        case "arrived":
            navigation?.finishTrip()
            endTrip()
            host?.call("end")
        case "idle":
            navigation?.cancelTrip()
            endTrip()
        default:
            break
        }
    }

    private func endTrip() {
        navigation = nil
        trip = nil
        maneuvers = []
        shownStep = -1
        previewKey = ""
        paused = false
        map.hideTripPreviews()
        showIdleButtons()
    }

    // MARK: Trip preview and guidance

    private func makeTrip(_ body: [String: Any]) -> CPTrip? {
        guard let dest = body["dest"] as? [String: Any], let lat = dest["lat"] as? Double, let lng = dest["lng"] as? Double,
              let routes = body["routes"] as? [[String: Any]], !routes.isEmpty else { return nil }
        let end = MKMapItem(placemark: MKPlacemark(coordinate: CLLocationCoordinate2D(latitude: lat, longitude: lng)))
        end.name = dest["name"] as? String
        let choices = routes.enumerated().map { index, route -> CPRouteChoice in
            let via = route["via"] as? String ?? ""
            let choice = CPRouteChoice(summaryVariants: [via.isEmpty ? "Route \(index + 1)" : "via \(via)"], additionalInformationVariants: [""], selectionSummaryVariants: [via])
            choice.userInfo = index
            return choice
        }
        let trip = CPTrip(origin: MKMapItem.forCurrentLocation(), destination: end, routeChoices: choices)
        trip.userInfo = routes
        return trip
    }

    private func preview(_ body: [String: Any]) {
        guard let trip = makeTrip(body) else { return }
        // Selecting a route sends the same message again; only a new set of routes needs a new card.
        let routes = body["routes"] as? [[String: Any]] ?? []
        let key = "\(body["dest"] ?? "")\(routes)"
        guard key != previewKey else { return }
        previewKey = key
        self.trip = trip
        let text = CPTripPreviewTextConfiguration(startButtonTitle: "Go", additionalRoutesButtonTitle: "More routes", overviewButtonTitle: "Overview")
        map.leadingNavigationBarButtons = [CPBarButton(title: "Cancel") { [weak self] _ in self?.host?.call("end") }]
        map.showTripPreviews([trip], textConfiguration: text)
        updateTrip(meters: routes[0]["meters"] as? Double ?? 0, seconds: routes[0]["seconds"] as? Double ?? 0)
    }

    private func beginOrRefresh(_ body: [String: Any]) {
        if navigation == nil {
            guard let trip = trip ?? makeTrip(body) else { return }
            self.trip = trip
            map.hideTripPreviews()
            navigation = map.startNavigationSession(for: trip)
            showDrivingButtons()
        }
        maneuvers = (body["steps"] as? [[String: Any]] ?? []).map { step in
            let m = CPManeuver()
            m.instructionVariants = [step["instruction"] as? String, step["road"] as? String].compactMap { $0 }.filter { !$0.isEmpty }
            m.symbolImage = UIImage(systemName: Self.symbol(step["type"] as? String ?? "", step["modifier"] as? String ?? ""))
            return m
        }
        shownStep = -1
    }

    private func progress(_ body: [String: Any]) {
        guard let navigation, let step = body["step"] as? Int, maneuvers.indices.contains(step) else { return }
        if body["rerouting"] as? Bool == true {
            if !paused { paused = true; navigation.pauseTrip(for: .rerouting, description: "Rerouting") }
            return
        }
        if paused { paused = false; shownStep = -1 }
        let estimate = CPTravelEstimates(distanceRemaining: distance(body["toTurn"] as? Double ?? 0), timeRemaining: body["turnSeconds"] as? Double ?? 0)
        if step != shownStep {
            shownStep = step
            maneuvers[step].initialTravelEstimates = estimate
            navigation.upcomingManeuvers = Array(maneuvers[step...].prefix(2))
        }
        navigation.updateEstimates(estimate, for: maneuvers[step])
        updateTrip(meters: body["left"] as? Double ?? 0, seconds: body["seconds"] as? Double ?? 0)
    }

    private func updateTrip(meters: Double, seconds: Double) {
        guard let trip else { return }
        let color: CPTimeRemainingColor = traffic == "heavy" ? .red : traffic == "slow" ? .orange : .default
        map.update(CPTravelEstimates(distanceRemaining: distance(meters, trip: true), timeRemaining: seconds), for: trip, with: color)
    }

    private func distance(_ meters: Double, trip: Bool = false) -> Measurement<UnitLength> {
        let m = Measurement(value: meters, unit: UnitLength.meters)
        if imperial { return meters < 300 && !trip ? m.converted(to: .feet) : m.converted(to: .miles) }
        return meters < 1000 && !trip ? m : m.converted(to: .kilometers)
    }

    private static func symbol(_ type: String, _ modifier: String) -> String {
        let left = modifier.contains("left")
        switch type {
        case "arrive": return "flag.checkered"
        case "merge": return "arrow.triangle.merge"
        case "fork": return modifier == "straight" ? "arrow.up" : left ? "arrow.up.left" : "arrow.up.right"
        case "roundabout", "rotary", "roundabout turn": return "arrow.triangle.2.circlepath"
        default: break
        }
        switch modifier {
        case "uturn": return "arrow.uturn.down"
        case "straight": return "arrow.up"
        case "slight left": return "arrow.up.left"
        case "slight right": return "arrow.up.right"
        case "sharp left": return "arrow.down.left"
        case "sharp right": return "arrow.down.right"
        default: return left ? "arrow.turn.up.left" : "arrow.turn.up.right"
        }
    }
}

// MARK: - Map template

extension CarPlaySceneDelegate: CPMapTemplateDelegate {
    func mapTemplate(_ mapTemplate: CPMapTemplate, selectedPreviewFor trip: CPTrip, using routeChoice: CPRouteChoice) {
        guard let index = routeChoice.userInfo as? Int, let routes = trip.userInfo as? [[String: Any]], routes.indices.contains(index) else { return }
        host?.call("select", index)
        updateTrip(meters: routes[index]["meters"] as? Double ?? 0, seconds: routes[index]["seconds"] as? Double ?? 0)
    }

    func mapTemplate(_ mapTemplate: CPMapTemplate, startedTrip trip: CPTrip, using routeChoice: CPRouteChoice) {
        host?.call("select", routeChoice.userInfo as? Int ?? 0)
        host?.call("start")
    }

    // Knob and touchpad cars pan with arrows; touch cars send a gesture.
    func mapTemplate(_ mapTemplate: CPMapTemplate, panWith direction: CPMapTemplate.PanDirection) {
        let step = 120
        let x = direction.contains(.left) ? -step : direction.contains(.right) ? step : 0
        let y = direction.contains(.up) ? -step : direction.contains(.down) ? step : 0
        host?.call("pan", x, y)
    }

    func mapTemplate(_ mapTemplate: CPMapTemplate, didUpdatePanGestureWithTranslation translation: CGPoint, velocity: CGPoint) {
        host?.call("pan", Double(-translation.x), Double(-translation.y))
    }

    func mapTemplateDidCancelNavigation(_ mapTemplate: CPMapTemplate) {
        host?.call("end")
    }

    func mapTemplate(_ mapTemplate: CPMapTemplate, shouldShowNotificationFor maneuver: CPManeuver) -> Bool { true }
}

// MARK: - Search template

extension CarPlaySceneDelegate: CPSearchTemplateDelegate {
    func searchTemplate(_ searchTemplate: CPSearchTemplate, updatedSearchText searchText: String, completionHandler: @escaping ([CPListItem]) -> Void) {
        searchDone?([]) // CarPlay expects every handler to be called, including for superseded text
        searchDone = nil
        guard searchText.count > 1 else { return completionHandler([]) }
        searchID += 1
        searchDone = completionHandler
        host?.call("search", searchText, searchID)
    }

    func searchTemplate(_ searchTemplate: CPSearchTemplate, selectedResult item: CPListItem, completionHandler: @escaping () -> Void) {
        if let place = item.userInfo as? [String: Any] { choose(place) }
        completionHandler()
    }

    func searchTemplateSearchButtonPressed(_ searchTemplate: CPSearchTemplate) {
        guard !found.isEmpty else { return }
        showList("Results", found.map { item($0) })
    }
}
