import AVFoundation
import CoreLocation
import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Guidance lowers music or podcasts while it speaks instead of stopping them.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers])
        LocationFeed.shared.start()
        return true
    }
}

/// What the phone and car screens need to know about each other.
@MainActor
final class Session {
    static let shared = Session()
    weak var phone: WebHost?
    /// Destination the phone is currently guiding to, so the car can take over the trip.
    var phoneDestination: [String: Any]?
}

/// Full Wayline app on the phone.
final class PhoneSceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var host: WebHost?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let host = WebHost(car: false)
        host.onMessage = { type, body in
            guard type == "state" else { return }
            let navigating = body["state"] as? String == "nav" && body["source"] as? String == "gps"
            Session.shared.phoneDestination = navigating ? body["dest"] as? [String: Any] : nil
            UIApplication.shared.isIdleTimerDisabled = body["state"] as? String == "nav"
        }
        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = host.controller
        window.makeKeyAndVisible()
        self.window = window
        self.host = host
        Session.shared.phone = host
    }
}

/// Location Services for every screen: permission, precise accuracy, and background updates during guidance.
@MainActor
final class LocationFeed: NSObject, CLLocationManagerDelegate {
    static let shared = LocationFeed()
    private let manager = CLLocationManager()
    private let hosts = NSHashTable<WebHost>.weakObjects()
    private let guiding = NSHashTable<WebHost>.weakObjects()
    private(set) var last: CLLocation?

    func start() {
        manager.delegate = self // also reports the current permission, which starts updates when it is already granted
        manager.activityType = .automotiveNavigation
        manager.pausesLocationUpdatesAutomatically = false
        applyGuidance()
        if manager.authorizationStatus == .notDetermined { manager.requestWhenInUseAuthorization() }
    }

    func add(_ host: WebHost) {
        hosts.add(host)
        host.call("access", access)
        if let last { send(last, to: host) }
    }

    /// The driver pressed a location button in the app.
    func askForAccess() {
        switch manager.authorizationStatus {
        case .notDetermined:
            manager.requestWhenInUseAuthorization()
        case .denied:
            // iOS shows its prompt only once; after that the switch is in Settings.
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
        case .authorizedWhenInUse, .authorizedAlways:
            if manager.accuracyAuthorization == .reducedAccuracy {
                manager.requestTemporaryFullAccuracyAuthorization(withPurposeKey: "Navigation")
            }
            manager.startUpdatingLocation()
        default:
            break
        }
    }

    /// Updates continue behind other apps or a locked screen only while a trip is being guided, to save battery.
    func setGuiding(_ on: Bool, for host: WebHost) {
        if on { guiding.add(host) } else { guiding.remove(host) }
        applyGuidance()
    }

    private func applyGuidance() {
        let on = !guiding.allObjects.isEmpty
        manager.desiredAccuracy = on ? kCLLocationAccuracyBestForNavigation : kCLLocationAccuracyBest
        manager.allowsBackgroundLocationUpdates = on
        manager.showsBackgroundLocationIndicator = on
    }

    private var access: String {
        switch manager.authorizationStatus {
        case .notDetermined: return "asking"
        case .denied: return "off"
        case .restricted: return "restricted"
        default: return manager.accuracyAuthorization == .reducedAccuracy ? "approximate" : "on"
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways: manager.startUpdatingLocation()
        default: manager.stopUpdatingLocation()
        }
        hosts.allObjects.forEach { $0.call("access", access) }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last, location.horizontalAccuracy >= 0 else { return }
        last = location
        hosts.allObjects.forEach { send(location, to: $0) }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // Core Location keeps trying after a temporary failure; the map holds the last position meanwhile.
        NSLog("Wayline location: %@", error.localizedDescription)
    }

    private func send(_ l: CLLocation, to host: WebHost) {
        host.call("fix", ["lng": l.coordinate.longitude, "lat": l.coordinate.latitude, "acc": l.horizontalAccuracy, "speed": l.speed, "heading": l.course])
    }
}

/// Spoken directions. Uses the best voice installed for the phone's language: premium, then enhanced, then standard.
@MainActor
final class Voice: NSObject, AVSpeechSynthesizerDelegate {
    static let shared = Voice()
    private let speech = AVSpeechSynthesizer()
    private let session = AVAudioSession.sharedInstance()
    private override init() { super.init(); speech.delegate = self }

    func say(_ body: [String: Any]) {
        guard let text = body["text"] as? String, !text.isEmpty else { return }
        stop()
        // Duck other audio only while actually speaking, then hand it back so music returns to full volume.
        try? session.setActive(true)
        let line = AVSpeechUtterance(string: text)
        line.voice = best
        line.rate = min(AVSpeechUtteranceMaximumSpeechRate, AVSpeechUtteranceDefaultSpeechRate * Float(number(body["rate"], 1)))
        line.pitchMultiplier = Float(min(2, max(0.5, number(body["pitch"], 1))))
        line.volume = Float(min(1, max(0, number(body["volume"], 1))))
        speech.speak(line)
    }

    func stop() {
        if speech.isSpeaking { speech.stopSpeaking(at: .immediate) }
    }

    nonisolated func speechSynthesizer(_ synth: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) { Task { @MainActor in self.release() } }
    nonisolated func speechSynthesizer(_ synth: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) { Task { @MainActor in self.release() } }
    /// Release the session between prompts so music and podcasts return to full volume.
    private func release() { if !speech.isSpeaking { try? session.setActive(false, options: .notifyOthersOnDeactivation) } }

    private func number(_ value: Any?, _ fallback: Double) -> Double { (value as? NSNumber)?.doubleValue ?? fallback }

    /// Directions are written in English. Looked up each time, so a newly downloaded voice is used at once.
    private var best: AVSpeechSynthesisVoice? {
        let language = AVSpeechSynthesisVoice.currentLanguageCode()
        return AVSpeechSynthesisVoice.speechVoices()
            .filter { $0.language.hasPrefix("en") }
            .max { score($0, language) < score($1, language) } ?? AVSpeechSynthesisVoice(language: "en-US")
    }

    private func score(_ voice: AVSpeechSynthesisVoice, _ language: String) -> Int {
        var points = 0
        if #available(iOS 16.0, *), voice.quality == .premium { points = 40 } // premium voices need iOS 16
        else if voice.quality == .enhanced { points = 20 }
        if voice.language == language { points += 8 } else if voice.language == "en-US" { points += 4 }
        if voice.identifier.contains("eloquence") || voice.identifier.contains("speech.synthesis") { points -= 30 } // novelty voices
        return points
    }
}

/// A web view running the bundled Wayline web app, with a small two-way bridge.
@MainActor
final class WebHost: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    private static let scheme = "wayline-app"
    let webView: WKWebView
    let controller = UIViewController()
    var onMessage: ((String, [String: Any]) -> Void)?
    private var ready = false
    private var queue: [String] = []

    init(car: Bool) {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BundleFiles(), forURLScheme: WebHost.scheme)
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsInlineMediaPlayback = true
        webView = WKWebView(frame: .zero, configuration: config)
        super.init()
        config.userContentController.add(WeakHandler(self), name: "wayline")
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = .black
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        controller.view.backgroundColor = .black
        webView.frame = controller.view.bounds
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        controller.view.addSubview(webView)
        load(car: car)
    }

    private func load(car: Bool) {
        guard let url = URL(string: "\(WebHost.scheme)://app/index.html\(car ? "?car=1" : "")") else { return }
        webView.load(URLRequest(url: url))
    }

    /// Runs `WaylineNative.<name>(args…)`. Calls made before the page is ready are queued.
    func call(_ name: String, _ args: Any...) {
        let list = args.compactMap { value -> String? in
            guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed]) else { return nil }
            return String(data: data, encoding: .utf8)
        }
        let script = "WaylineNative.\(name)(\(list.joined(separator: ",")));0"
        if ready { webView.evaluateJavaScript(script, completionHandler: nil) } else if name != "fix", name != "access" { queue.append(script) }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        if type == "ready" {
            ready = true
            LocationFeed.shared.add(self)
            queue.forEach { webView.evaluateJavaScript($0, completionHandler: nil) }
            queue.removeAll()
        }
        if type == "speak" { Voice.shared.say(body) }
        if type == "hush" { Voice.shared.stop() }
        if type == "share", let text = body["text"] as? String { share(text) }
        if type == "locate" { LocationFeed.shared.askForAccess() }
        if type == "state" { LocationFeed.shared.setGuiding(body["state"] as? String == "nav" && body["source"] as? String == "gps", for: self) }
        onMessage?(type, body)
    }

    private func share(_ text: String) {
        let sheet = UIActivityViewController(activityItems: [text], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = controller.view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: controller.view.bounds.midX, y: controller.view.bounds.midY, width: 1, height: 1)
        controller.present(sheet, animated: true)
    }

    // The map credit links open in Safari; the app itself never navigates away.
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = navigationAction.request.url, url.scheme != WebHost.scheme, navigationAction.navigationType == .linkActivated else { return .allow }
        await UIApplication.shared.open(url)
        return .cancel
    }

    // iOS may end the web process under memory pressure: start it again.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        ready = false
        LocationFeed.shared.setGuiding(false, for: self)
        webView.reload()
    }
}

/// WKUserContentController retains its handler; this breaks the cycle.
private final class WeakHandler: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { target?.userContentController(c, didReceive: m) }
}

/// Serves the bundled `web` folder from a stable origin, so settings and uploads persist and both screens share them.
private final class BundleFiles: NSObject, WKURLSchemeHandler {
    private let root = Bundle.main.bundleURL.appendingPathComponent("web", isDirectory: true).standardizedFileURL
    private let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "svg": "image/svg+xml", "png": "image/png", "webmanifest": "application/manifest+json"]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return task.didFailWithError(URLError(.badURL)) }
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path), let data = try? Data(contentsOf: file),
              let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: [
                "Content-Type": (types[file.pathExtension] ?? "application/octet-stream") + "; charset=utf-8",
                "Content-Length": String(data.count)
              ]) else { return task.didFailWithError(URLError(.fileDoesNotExist)) }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { /* responses are delivered synchronously, nothing to cancel */ }
}
