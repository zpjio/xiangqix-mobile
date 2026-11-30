# iOS 打包发行（TestFlight）

本项目用 **Taro 4 + Capacitor 8**：业务 UI 是 H5，iOS 壳是薄 Swift WebView。构建链是
`build:h5` → `cap sync ios` → `xcodebuild archive` → `exportArchive` → `altool` 上传 TestFlight。

## 一次性准备

### 1. Apple Developer 网页操作

1. **注册 App ID**：https://developer.apple.com/account/resources/identifiers/list
   → 「+」→ App IDs → App → Description 填 `XiangqiX`（ASCII 英文，仅开发者后台内部标识，不面向用户）→ Bundle ID 选 Explicit 填 `com.xiangqix.app`
   → Capabilities 不用勾 → Register。
2. **建 App Store Connect App 记录**：https://appstoreconnect.apple.com/apps
   → 「+」→ New App → iOS / 名称 `象棋X - 中国象棋` / Simplified Chinese / Bundle ID `com.xiangqix.app` / SKU `XIANGQIX-IOS`。
   **没有这条记录，TestFlight 上传会失败**（错误 `No suitable application records were found`）。

### 2. 生成 CSR 与私钥（本机，已完成）

```
~/Documents/苹果开发者/iOS-Distribution.key      # 私钥，务必保管好，不要提交仓库
~/Documents/苹果开发者/iOS-Distribution.csr      # 上传给 Apple 签证书
```

需要重新生成时：

```bash
DIR=~/Documents/苹果开发者
openssl genrsa -out "$DIR/iOS-Distribution.key" 2048
openssl req -new -key "$DIR/iOS-Distribution.key" -out "$DIR/iOS-Distribution.csr" \
  -subj "/CN=XiangqiX iOS Distribution/C=CN"
```

### 3. 创建分发证书与描述文件

1. **Apple Distribution 证书**：证书列表 → 「+」→ Apple Distribution → 上传上面的 `.csr` → 下载 `.cer`。
2. **App Store 描述文件**：描述文件列表 → 「+」→ App Store → App ID `com.xiangqix.app`
   → 选刚建的证书 → 命名（如 `XiangqiX App Store`）→ 下载 `.mobileprovision`。

### 4. 写入 Secrets

```bash
./scripts/setup-ios-signing.sh
```

脚本会引导你拖入 `.cer` 和 `.mobileprovision`，在本地打包校验后写入 4 个 Secrets：

| Secret | 说明 |
|---|---|
| `IOS_CERTIFICATE` | Apple Distribution 证书 + 私钥打包的 `.p12` base64 |
| `IOS_CERTIFICATE_PASSWORD` | `.p12` 导出密码 |
| `IOS_PROVISIONING_PROFILE` | `.mobileprovision` 的 base64 |
| `IOS_TEAM_ID` | Apple Developer Team ID（如 `46NEWP9P8W`） |

上传 TestFlight 用的是另一组 Apple API Key Secrets：`APPLE_API_ISSUER` / `APPLE_API_KEY` / `APPLE_API_KEY_P8`。
GitHub Secrets 是**仓库级**的，所以这三个已在本仓库单独设置（与桌面仓库的同名 Secret 值相同，但互相独立）。

## 发版

iOS job **仅手动触发**（macOS runner 按 10× 扣费，且 TestFlight 构建不可撤销——
绝不随 push / PR / tag 自动跑）：

1. 打开 Actions 页 → 左侧选 **ci** → 右侧 **Run workflow**
2. 选分支 `main`，按需勾选 **上传签名包到 TestFlight**
   - 勾选：签名后直接上传 TestFlight
   - 不勾选：只产出签名 IPA 作为 artifact，可下载后用 Transporter 自行安装/提交
3. 点 **Run workflow**

流程：装依赖 → `build:h5` → `cap sync ios` → `agvtool new-version -all $GITHUB_RUN_NUMBER`
→ 导入证书/描述文件 → `xcodebuild archive`（手动签名）→ `exportArchive` 导出 IPA
→ 若勾选则 `altool --upload-app` 用 API Key 上传到 TestFlight。

- **build number** 用 `GITHUB_RUN_NUMBER` 自动递增，避免重复上传被拒（`ITMS-90189`）。
- **MARKETING_VERSION**（`project.pbxproj` 的 `1.0`）是显示版本号，发版时手动改。
- IPA 同时作为 artifact 上传，可从 Actions 页下载后用 Transporter 安装。

Secrets 未配齐时，job 会退化为未签名 archive（仅验证构建），不会上传。

## 常见问题

- **`No suitable application records were found`**：App Store Connect 里没建 `com.xiangqix.app` 记录（见准备 1.2）。
- **`ITMS-90189`**：build number 重复；CI 已自动递增，若手动本地上传需自行改 `CURRENT_PROJECT_VERSION`。
- **证书/私钥不匹配**：`.cer` 必须用 `iOS-Distribution.csr` 签发；setup 脚本会先做钥匙串导入校验。
- **白屏**：`dist/h5` 和 `ios/App/App/public` 都在 `.gitignore`，云端必须现跑 `build:h5` + `cap sync ios`，顺序不能反（CI 已处理）。
- **本机无法构建**：Capacitor 8.6.3 需 Xcode 26；本机是 Intel Mac / macOS 13，只能装到 Xcode 15.2。构建必须走云端 `macos-26` runner 或 Xcode Cloud。

## Xcode Cloud（备选）

仓库已备好 `packages/app/ios/App/ci_scripts/ci_post_clone.sh` 和 shared scheme `App.xcscheme`。
若改用 Xcode Cloud，在 App Store Connect 里创建 workflow 绑定本仓库即可；脚本会在归档前自动装 Node 22 / pnpm、
构建 H5 并 `cap sync ios`。付费账号每月 25h 免费额度，比 GHA macOS runner 更划算，但 workflow 需在网页配置。
