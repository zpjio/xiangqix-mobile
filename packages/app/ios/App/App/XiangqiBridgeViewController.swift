import UIKit
import WebKit
import Photos
import Capacitor

/// 扩展 Capacitor 主视图控制器：
/// 1) 注入深色画布背景 #15110E，消除冷启动白屏闪烁；
/// 2) 注册 WKScriptMessageHandler `xiangqiSaveImage`，支持前端直接保存海报至 iOS 系统相册（仅请求 .addOnly 权限）。
class XiangqiBridgeViewController: CAPBridgeViewController, WKScriptMessageHandler {
    private static let saveImageHandlerName = "xiangqiSaveImage"
    private let darkBg = UIColor(red: 21.0 / 255.0, green: 17.0 / 255.0, blue: 14.0 / 255.0, alpha: 1.0)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = darkBg
        webView?.isOpaque = false
        webView?.backgroundColor = darkBg
        webView?.scrollView.backgroundColor = darkBg

        if let controller = webView?.configuration.userContentController {
            controller.removeScriptMessageHandler(forName: Self.saveImageHandlerName)
            controller.add(self, name: Self.saveImageHandlerName)
        }
    }

    deinit {
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: Self.saveImageHandlerName)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == Self.saveImageHandlerName,
              let body = message.body as? [String: Any],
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
            resolveJs(reqId: reqId, ok: false)
            return
        }

        PHPhotoLibrary.requestAuthorization(for: .addOnly) { [weak self] status in
            guard status == .authorized || status == .limited else {
                self?.resolveJs(reqId: reqId, ok: false)
                return
            }

            PHPhotoLibrary.shared().performChanges({
                let request = PHAssetCreationRequest.forAsset()
                request.addResource(with: .photo, data: imageData, options: nil)
            }) { success, _ in
                self?.resolveJs(reqId: reqId, ok: success)
            }
        }
    }

    private func resolveJs(reqId: String, ok: Bool) {
        let isValidId = reqId.range(of: "^[A-Za-z0-9_-]{1,64}$", options: .regularExpression) != nil
        guard isValidId else { return }
        let js = "window.__xqNativeResolve && window.__xqNativeResolve('\(reqId)', \(ok ? "true" : "false"));"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }
}
