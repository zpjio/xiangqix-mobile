import UIKit
import WebKit
import Photos
import Capacitor
import AVFoundation
import AuthenticationServices
import CryptoKit
import Security

/// 弱引用代理，切断 WKUserContentController -> ViewController 的强引用循环。
private final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?

    init(target: WKScriptMessageHandler) {
        self.target = target
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

/// 扩展 Capacitor 主视图控制器：
/// 1) 注入深色画布背景 #15110E，消除冷启动白屏闪烁；
/// 2) 在 capacitorDidLoad 阶段注册 WKScriptMessageHandler（早于首屏加载，消除时序竞态）：
///    - xiangqiSaveImage: 保存海报至 iOS 系统相册（仅请求 .addOnly 权限）
///    - xiangqiVibrate: 原生触觉反馈 (UIImpactFeedbackGenerator)
///    - xiangqiReadClipboard: 读取系统剪贴板文本 (UIPasteboard)
///    - xiangqiOpenUrl: 校验协议后拉起系统浏览器
///    - xiangqiShareText: 调起系统分享面板 (UIActivityViewController)
///    - xiangqiAppleSignIn: 调起原生 Sign in with Apple (AuthenticationServices)
class XiangqiBridgeViewController: CAPBridgeViewController, WKScriptMessageHandler, AVSpeechSynthesizerDelegate, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    private static let saveImageHandlerName = "xiangqiSaveImage"
    private static let vibrateHandlerName = "xiangqiVibrate"
    private static let readClipboardHandlerName = "xiangqiReadClipboard"
    private static let openUrlHandlerName = "xiangqiOpenUrl"
    private static let shareTextHandlerName = "xiangqiShareText"
    private static let speakHandlerName = "xiangqiSpeak"
    private static let systemBarHandlerName = "xiangqiSystemBar"
    private static let keepScreenOnHandlerName = "xiangqiKeepScreenOn"
    private static let appleSignInHandlerName = "xiangqiAppleSignIn"

    private static let allHandlerNames = [
        saveImageHandlerName,
        vibrateHandlerName,
        readClipboardHandlerName,
        openUrlHandlerName,
        shareTextHandlerName,
        speakHandlerName,
        systemBarHandlerName,
        keepScreenOnHandlerName,
        appleSignInHandlerName,
    ]

    private let darkBg = UIColor(red: 21.0 / 255.0, green: 17.0 / 255.0, blue: 14.0 / 255.0, alpha: 1.0)
    private var handlersRegistered = false
    private let speechSynthesizer = AVSpeechSynthesizer()
    private weak var activeUtterance: AVSpeechUtterance?
    private var pendingAppleSignInReqId: String?
    private var pendingAppleRawNonce: String?
    private var audioInterruptionObserver: NSObjectProtocol?
    private var willResignActiveObserver: NSObjectProtocol?
    private var didBecomeActiveObserver: NSObjectProtocol?
    private var prefersLightStatusBarContent = true
    // 复用预热 Taptic Engine 触觉生成器，消除每次落子新建实例的唤醒延迟
    private let lightImpactGenerator = UIImpactFeedbackGenerator(style: .light)
    private let mediumImpactGenerator = UIImpactFeedbackGenerator(style: .medium)
    private let heavyImpactGenerator = UIImpactFeedbackGenerator(style: .heavy)
    private let selectionFeedbackGenerator = UISelectionFeedbackGenerator()
    private let notificationFeedbackGenerator = UINotificationFeedbackGenerator()

    override var preferredStatusBarStyle: UIStatusBarStyle {
        return prefersLightStatusBarContent ? .lightContent : .darkContent
    }

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        registerBridgeHandlersIfNeeded()
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = darkBg
        webView?.isOpaque = false
        webView?.backgroundColor = darkBg
        webView?.scrollView.backgroundColor = darkBg
        // 禁用棋盘拖拽时的橡皮筋回弹、长按链接预览与边缘侧滑冲突（避免左路提车误触整页后退）
        webView?.scrollView.bounces = false
        webView?.allowsLinkPreview = false
        webView?.allowsBackForwardNavigationGestures = false
        configureAudioSessionForBackgroundMix()
        observeAudioSessionInterruptions()
        prepareHapticGenerators()
        if #available(iOS 13.0, *) {
            speechSynthesizer.usesApplicationAudioSession = true
        }
        speechSynthesizer.delegate = self
        registerBridgeHandlersIfNeeded()
    }

    private func prepareHapticGenerators() {
        lightImpactGenerator.prepare()
        mediumImpactGenerator.prepare()
        heavyImpactGenerator.prepare()
        selectionFeedbackGenerator.prepare()
        notificationFeedbackGenerator.prepare()
    }

    private func configureAudioSessionForBackgroundMix() {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.ambient, mode: .default, options: [.mixWithOthers])
            try session.setActive(true, options: [])
        } catch {
            // ignore audio session configuration failures on simulator or restricted states
        }
    }

    private func observeAudioSessionInterruptions() {
        guard audioInterruptionObserver == nil else { return }
        audioInterruptionObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: AVAudioSession.sharedInstance(),
            queue: .main
        ) { [weak self] notification in
            guard let self = self,
                  let typeRaw = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                  let type = AVAudioSession.InterruptionType(rawValue: typeRaw) else {
                return
            }
            if type == .ended {
                self.configureAudioSessionForBackgroundMix()
            }
        }
        guard willResignActiveObserver == nil else { return }
        willResignActiveObserver = NotificationCenter.default.addObserver(
            forName: UIApplication.willResignActiveNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self = self else { return }
            self.activeUtterance = nil
            if self.speechSynthesizer.isSpeaking || self.speechSynthesizer.isPaused {
                self.speechSynthesizer.stopSpeaking(at: .immediate)
            }
        }
        guard didBecomeActiveObserver == nil else { return }
        didBecomeActiveObserver = NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self = self else { return }
            self.configureAudioSessionForBackgroundMix()
            self.prepareHapticGenerators()
        }
    }

    private func registerBridgeHandlersIfNeeded() {
        guard !handlersRegistered, let controller = webView?.configuration.userContentController else {
            return
        }
        handlersRegistered = true
        let proxy = WeakScriptMessageHandler(target: self)
        for name in Self.allHandlerNames {
            controller.removeScriptMessageHandler(forName: name)
            controller.add(proxy, name: name)
        }
    }

    deinit {
        if let observer = audioInterruptionObserver {
            NotificationCenter.default.removeObserver(observer)
            audioInterruptionObserver = nil
        }
        if let observer = willResignActiveObserver {
            NotificationCenter.default.removeObserver(observer)
            willResignActiveObserver = nil
        }
        if let observer = didBecomeActiveObserver {
            NotificationCenter.default.removeObserver(observer)
            didBecomeActiveObserver = nil
        }
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = false
        }
        if let controller = webView?.configuration.userContentController {
            for name in Self.allHandlerNames {
                controller.removeScriptMessageHandler(forName: name)
            }
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        switch message.name {
        case Self.saveImageHandlerName:
            handleSaveImage(message.body)
        case Self.vibrateHandlerName:
            handleVibrate(message.body)
        case Self.readClipboardHandlerName:
            handleReadClipboard(message.body)
        case Self.openUrlHandlerName:
            handleOpenUrl(message.body)
        case Self.shareTextHandlerName:
            handleShareText(message.body)
        case Self.speakHandlerName:
            handleSpeak(message.body)
        case Self.systemBarHandlerName:
            handleSystemBar(message.body)
        case Self.keepScreenOnHandlerName:
            handleKeepScreenOn(message.body)
        case Self.appleSignInHandlerName:
            handleAppleSignIn(message.body)
        default:
            break
        }
    }

    private func handleSaveImage(_ rawBody: Any) {
        guard let body = rawBody as? [String: Any],
              let reqId = body["reqId"] as? String,
              let rawBase64 = body["base64"] as? String else {
            return
        }

        let cleanBase64: String
        if let commaIndex = rawBase64.firstIndex(of: ",") {
            cleanBase64 = String(rawBase64[rawBase64.index(after: commaIndex)...])
        } else {
            cleanBase64 = rawBase64
        }

        guard let imageData = Data(base64Encoded: cleanBase64, options: .ignoreUnknownCharacters),
              !imageData.isEmpty else {
            resolveJsBool(reqId: reqId, ok: false)
            return
        }

        PHPhotoLibrary.requestAuthorization(for: .addOnly) { [weak self] status in
            guard status == .authorized || status == .limited else {
                self?.resolveJsBool(reqId: reqId, ok: false)
                return
            }

            PHPhotoLibrary.shared().performChanges({
                let request = PHAssetCreationRequest.forAsset()
                request.addResource(with: .photo, data: imageData, options: nil)
            }) { success, _ in
                self?.resolveJsBool(reqId: reqId, ok: success)
            }
        }
    }

    private func handleVibrate(_ rawBody: Any) {
        let styleStr: String
        if let dict = rawBody as? [String: Any], let s = dict["style"] as? String {
            styleStr = s
        } else if let s = rawBody as? String {
            styleStr = s
        } else {
            styleStr = "light"
        }

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            switch styleStr {
            case "selection":
                self.selectionFeedbackGenerator.selectionChanged()
                self.selectionFeedbackGenerator.prepare()
            case "error":
                self.notificationFeedbackGenerator.notificationOccurred(.error)
                self.notificationFeedbackGenerator.prepare()
            case "heavy":
                self.heavyImpactGenerator.impactOccurred()
                self.heavyImpactGenerator.prepare()
            case "medium":
                self.mediumImpactGenerator.impactOccurred()
                self.mediumImpactGenerator.prepare()
            default:
                self.lightImpactGenerator.impactOccurred()
                self.lightImpactGenerator.prepare()
            }
        }
    }

    private func handleReadClipboard(_ rawBody: Any) {
        guard let body = rawBody as? [String: Any],
              let reqId = body["reqId"] as? String else {
            return
        }

        DispatchQueue.main.async { [weak self] in
            let text = UIPasteboard.general.string ?? ""
            self?.resolveJsString(reqId: reqId, value: text)
        }
    }

    private func handleOpenUrl(_ rawBody: Any) {
        let urlStr: String?
        if let dict = rawBody as? [String: Any] {
            urlStr = dict["url"] as? String
        } else {
            urlStr = rawBody as? String
        }

        guard let target = urlStr,
              let url = URL(string: target),
              let scheme = url.scheme?.lowercased(),
              scheme == "https" || scheme == "http" else {
            return
        }

        DispatchQueue.main.async {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
    }

    private func handleShareText(_ rawBody: Any) {
        guard let body = rawBody as? [String: Any],
              let reqId = body["reqId"] as? String else {
            return
        }

        let title = (body["title"] as? String) ?? ""
        let text = (body["text"] as? String) ?? ""
        let urlStr = (body["url"] as? String) ?? ""

        var items: [Any] = []
        let combined = [title, text].filter { !$0.isEmpty }.joined(separator: "\n")
        if !combined.isEmpty {
            items.append(combined)
        }
        if let url = URL(string: urlStr),
           let scheme = url.scheme?.lowercased(),
           scheme == "https" || scheme == "http" {
            items.append(url)
        } else if !urlStr.isEmpty {
            items.append(urlStr)
        }

        guard !items.isEmpty else {
            resolveJsBool(reqId: reqId, ok: false)
            return
        }

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            let activityVC = UIActivityViewController(activityItems: items, applicationActivities: nil)
            if let popover = activityVC.popoverPresentationController {
                popover.sourceView = self.view
                popover.sourceRect = CGRect(x: self.view.bounds.midX, y: self.view.bounds.midY, width: 0, height: 0)
                popover.permittedArrowDirections = []
            }
            self.present(activityVC, animated: true) {
                self.resolveJsBool(reqId: reqId, ok: true)
            }
        }
    }

    private func handleSpeak(_ rawBody: Any) {
        guard let body = rawBody as? [String: Any] else {
            return
        }
        if (body["stop"] as? Bool) == true {
            DispatchQueue.main.async { [weak self] in
                guard let self = self else { return }
                self.activeUtterance = nil
                if self.speechSynthesizer.isSpeaking || self.speechSynthesizer.isPaused {
                    self.speechSynthesizer.stopSpeaking(at: .immediate)
                }
            }
            return
        }
        guard let rawText = body["text"] as? String else {
            return
        }
        let text = rawText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        let interrupt = (body["interrupt"] as? Bool) ?? true

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            let utterance = AVSpeechUtterance(string: text)
            utterance.voice = AVSpeechSynthesisVoice(language: "zh-CN")
            utterance.rate = 0.52
            utterance.pitchMultiplier = 1.02
            self.activeUtterance = utterance
            if interrupt && self.speechSynthesizer.isSpeaking {
                self.speechSynthesizer.stopSpeaking(at: .immediate)
            }
            self.speechSynthesizer.speak(utterance)
        }
    }

    private func notifyNativeSpeechDone() {
        let js = "window.__xiangqiNativeSpeechDone && window.__xiangqiNativeSpeechDone();"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        guard utterance === activeUtterance else { return }
        activeUtterance = nil
        configureAudioSessionForBackgroundMix()
        notifyNativeSpeechDone()
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        guard utterance === activeUtterance else { return }
        activeUtterance = nil
        configureAudioSessionForBackgroundMix()
        notifyNativeSpeechDone()
    }

    private func parseHexColor(_ hex: String) -> UIColor? {
        var cleaned = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if cleaned.hasPrefix("#") {
            cleaned.removeFirst()
        }
        guard cleaned.count == 6, let rgb = UInt64(cleaned, radix: 16) else {
            return nil
        }
        let r = CGFloat((rgb >> 16) & 0xFF) / 255.0
        let g = CGFloat((rgb >> 8) & 0xFF) / 255.0
        let b = CGFloat(rgb & 0xFF) / 255.0
        return UIColor(red: r, green: g, blue: b, alpha: 1.0)
    }

    private func handleSystemBar(_ rawBody: Any) {
        guard let body = rawBody as? [String: Any] else { return }
        let isLight = (body["isLight"] as? Bool) ?? false
        let bgHex = (body["bgHex"] as? String) ?? (isLight ? "#DDD3BF" : "#15110E")
        let targetBg = parseHexColor(bgHex) ?? darkBg

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.prefersLightStatusBarContent = !isLight
            self.view.backgroundColor = targetBg
            self.webView?.backgroundColor = targetBg
            self.webView?.scrollView.backgroundColor = targetBg
            self.setNeedsStatusBarAppearanceUpdate()
        }
    }

    private func handleKeepScreenOn(_ rawBody: Any) {
        guard let body = rawBody as? [String: Any] else { return }
        let enabled = (body["enabled"] as? Bool) ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = enabled
        }
    }

    private func generateSecureRawNonce(byteCount: Int = 32) -> String? {
        var bytes = [UInt8](repeating: 0, count: byteCount)
        let status = SecRandomCopyBytes(kSecRandomDefault, byteCount, &bytes)
        guard status == errSecSuccess else { return nil }
        return Data(bytes)
            .base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    private func sha256LowerHex(_ input: String) -> String {
        let digest = SHA256.hash(data: Data(input.utf8))
        return digest.map { String(format: "%02x", $0) }.joined()
    }

    private func handleAppleSignIn(_ rawBody: Any) {
        guard let body = rawBody as? [String: Any],
              let reqId = body["reqId"] as? String,
              isValidReqId(reqId) else {
            return
        }

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            if let prevReqId = self.pendingAppleSignInReqId {
                self.pendingAppleSignInReqId = nil
                self.pendingAppleRawNonce = nil
                self.resolveJsObject(reqId: prevReqId, payload: ["ok": false, "canceled": true])
            }
            guard let rawNonce = self.generateSecureRawNonce() else {
                self.resolveJsObject(reqId: reqId, payload: [
                    "ok": false,
                    "error": "无法生成安全随机凭证，请重试",
                ])
                return
            }

            self.pendingAppleSignInReqId = reqId
            self.pendingAppleRawNonce = rawNonce

            let provider = ASAuthorizationAppleIDProvider()
            let request = provider.createRequest()
            // 遵循最小必要权限原则：仅请求邮箱（不索取姓名），降低隐私暴露并避免隐私清单冗余声明
            request.requestedScopes = [.email]
            request.nonce = self.sha256LowerHex(rawNonce)

            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        if let win = self.view.window {
            return win
        }
        for scene in UIApplication.shared.connectedScenes {
            if let windowScene = scene as? UIWindowScene {
                if let keyWindow = windowScene.windows.first(where: { $0.isKeyWindow }) {
                    return keyWindow
                }
                if let first = windowScene.windows.first {
                    return first
                }
            }
        }
        return UIWindow()
    }

    func authorizationController(
        controller: ASAuthorizationController,
        didCompleteWithAuthorization authorization: ASAuthorization
    ) {
        guard let reqId = pendingAppleSignInReqId else { return }
        let rawNonce = pendingAppleRawNonce ?? ""
        pendingAppleSignInReqId = nil
        pendingAppleRawNonce = nil

        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let tokenData = credential.identityToken,
              let identityToken = String(data: tokenData, encoding: .utf8),
              !identityToken.isEmpty else {
            resolveJsObject(reqId: reqId, payload: [
                "ok": false,
                "error": "未能获取 Apple 身份令牌，请稍后重试",
            ])
            return
        }

        let authorizationCode: String
        if let codeData = credential.authorizationCode,
           let codeStr = String(data: codeData, encoding: .utf8) {
            authorizationCode = codeStr
        } else {
            authorizationCode = ""
        }

        var payload: [String: Any] = [
            "ok": true,
            "identityToken": identityToken,
            "nonce": rawNonce,
        ]
        if !authorizationCode.isEmpty {
            payload["authorizationCode"] = authorizationCode
        }
        if let email = credential.email, !email.isEmpty {
            payload["email"] = email
        }
        resolveJsObject(reqId: reqId, payload: payload)
    }

    func authorizationController(
        controller: ASAuthorizationController,
        didCompleteWithError error: Error
    ) {
        guard let reqId = pendingAppleSignInReqId else { return }
        pendingAppleSignInReqId = nil
        pendingAppleRawNonce = nil

        if let authErr = error as? ASAuthorizationError, authErr.code == .canceled {
            resolveJsObject(reqId: reqId, payload: ["ok": false, "canceled": true])
            return
        }
        resolveJsObject(reqId: reqId, payload: [
            "ok": false,
            "error": error.localizedDescription,
        ])
    }

    private func isValidReqId(_ reqId: String) -> Bool {
        return reqId.range(of: "^[A-Za-z0-9_-]{1,64}$", options: .regularExpression) != nil
    }

    private func resolveJsObject(reqId: String, payload: [String: Any]) {
        guard isValidReqId(reqId) else { return }
        guard let encoded = try? JSONSerialization.data(withJSONObject: payload, options: []),
              let jsonText = String(data: encoded, encoding: .utf8) else {
            resolveJsBool(reqId: reqId, ok: false)
            return
        }
        let js = "window.__xqNativeResolve && window.__xqNativeResolve('\(reqId)', \(jsonText));"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    private func resolveJsBool(reqId: String, ok: Bool) {
        guard isValidReqId(reqId) else { return }
        let js = "window.__xqNativeResolve && window.__xqNativeResolve('\(reqId)', \(ok ? "true" : "false"));"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    private func resolveJsString(reqId: String, value: String) {
        guard isValidReqId(reqId) else { return }
        guard let encoded = try? JSONSerialization.data(withJSONObject: [value], options: []),
              let jsonArray = String(data: encoded, encoding: .utf8),
              jsonArray.count >= 2 else {
            resolveJsBool(reqId: reqId, ok: false)
            return
        }
        // 去掉外层方括号，得到合法 JSON 字符串字面量
        let start = jsonArray.index(after: jsonArray.startIndex)
        let end = jsonArray.index(before: jsonArray.endIndex)
        let quoted = String(jsonArray[start..<end])
        let js = "window.__xqNativeResolve && window.__xqNativeResolve('\(reqId)', \(quoted));"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }
}
