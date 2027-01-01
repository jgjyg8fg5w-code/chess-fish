import SwiftUI
import UniformTypeIdentifiers
import WebKit

@main
struct ChessFishApp: App {
    var body: some Scene {
        WindowGroup {
            WebApp().ignoresSafeArea().background(Color("Water").ignoresSafeArea())
        }
    }
}

/// Serves the bundled web app, so everything runs on the phone without a network.
final class Files: NSObject, WKURLSchemeHandler {
    static let scheme = "chessfish"
    private let root = Bundle.main.url(forResource: "web", withExtension: nil)!.standardizedFileURL
    private let types = ["js": "text/javascript", "wasm": "application/wasm", "webmanifest": "application/manifest+json", "woff2": "font/woff2"]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let url = task.request.url!
        let file = root.appendingPathComponent(url.path == "/" ? "index.html" : url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file, options: .mappedIfSafe) else {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!)
            return task.didFinish()
        }
        let ext = file.pathExtension
        let type = types[ext] ?? UTType(filenameExtension: ext)?.preferredMIMEType ?? "application/octet-stream"
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                        headerFields: ["Content-Type": type, "Content-Length": "\(data.count)"])!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

struct WebApp: UIViewRepresentable {
    func makeCoordinator() -> Bridge { Bridge() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(Files(), forURLScheme: Files.scheme)
        config.userContentController.add(context.coordinator, name: "fish")
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        web.isOpaque = false
        web.backgroundColor = UIColor(named: "Water")
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.allowsLinkPreview = false
        context.coordinator.web = web
        web.load(URLRequest(url: URL(string: "\(Files.scheme)://app/")!))
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}
}

final class Bridge: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    weak var web: WKWebView?
    private let light = UIImpactFeedbackGenerator(style: .light)
    private let firm = UIImpactFeedbackGenerator(style: .rigid)
    private let notice = UINotificationFeedbackGenerator()

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }
        if let awake = body["awake"] as? Bool { UIApplication.shared.isIdleTimerDisabled = awake }
        if let text = body["share"] as? String { share(text) }
        switch body["haptic"] as? String {
        case "move": light.impactOccurred()
        case "capture": firm.impactOccurred()
        case "check": notice.notificationOccurred(.warning)
        case "end": notice.notificationOccurred(.success)
        default: break
        }
    }

    private func share(_ text: String) {
        guard let web, let host = web.window?.rootViewController else { return }
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("chess-fish.pgn")
        guard (try? text.write(to: file, atomically: true, encoding: .utf8)) != nil else { return }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = web
        sheet.popoverPresentationController?.sourceRect = CGRect(x: web.bounds.midX, y: web.bounds.maxY - 60, width: 1, height: 1)
        host.present(sheet, animated: true)
    }

    // Links to the outside open in Safari.
    func webView(_ web: WKWebView, createWebViewWith c: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { UIApplication.shared.open(url) }
        return nil
    }

    // iOS may discard the page's memory in the background. The game itself is saved.
    func webViewWebContentProcessDidTerminate(_ web: WKWebView) { web.reload() }

    #if targetEnvironment(simulator)
    // The build's own check: run a script in the real app and write down what it returns.
    func webView(_ web: WKWebView, didFinish navigation: WKNavigation!) {
        guard let script = ProcessInfo.processInfo.environment["FISH_CHECK"] else { return }
        web.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
            let text: String
            switch result {
            case .success(let v): text = "\(v)"
            case .failure(let e): text = "ERROR \(e)"
            }
            let out = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("check.txt")
            try? text.write(to: out, atomically: true, encoding: .utf8)
        }
    }
    #endif
}
