import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        // 与前端默认深色画布 #15110E 对齐，消除冷启动白屏闪烁
        let darkBg = UIColor(red: 21.0 / 255.0, green: 17.0 / 255.0, blue: 14.0 / 255.0, alpha: 1.0)
        let bridgeVC = CAPBridgeViewController()
        bridgeVC.view.backgroundColor = darkBg
        bridgeVC.webView?.isOpaque = false
        bridgeVC.webView?.backgroundColor = darkBg
        bridgeVC.webView?.scrollView.backgroundColor = darkBg

        window = UIWindow(windowScene: windowScene)
        window?.backgroundColor = darkBg
        window?.rootViewController = bridgeVC
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
