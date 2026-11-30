#!/usr/bin/env bash
# 把 iOS 分发证书与 App Store 描述文件写成 GitHub Actions secrets。
#
# 前提（在 Apple Developer 网页完成）：
#   1. 已注册 App ID：com.xiangqix.app
#   2. 已创建 Apple Distribution 证书（用本脚本同目录生成的 CSR），下载 .cer
#   3. 已创建 App Store 描述文件（绑定上面的 App ID 和证书），下载 .mobileprovision
#
# 本脚本会：
#   1. 把 .cer + 私钥打包成 .p12 并导出 base64
#   2. 把 .mobileprovision 导出 base64
#   3. 通过 gh secret set 写入 4 个 Secrets
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO="zpjio/xiangqix-mobile"
WORKDIR="$(mktemp -d)"
trap 'rm -rf "$WORKDIR"' EXIT

# Apple Developer 凭证与 iOS 私钥的存放目录
CRED_DIR="${XIANGQIX_IOS_CRED_DIR:-/Users/zhangpengju/Documents/苹果开发者}"
KEY="$CRED_DIR/iOS-Distribution.key"

echo "==> 配置 $REPO 的 iOS 签名 Secrets"
echo "    凭证目录：$CRED_DIR"

if ! command -v gh >/dev/null 2>&1; then
  echo "错误：找不到 gh CLI，请先安装：brew install gh" >&2
  exit 1
fi
if ! gh auth status >/dev/null 2>&1; then
  echo "错误：gh 尚未登录，请先运行：gh auth login" >&2
  exit 1
fi
if [ ! -f "$KEY" ]; then
  echo "错误：找不到私钥 $KEY" >&2
  echo "       请先运行生成 CSR 的命令，或设置 XIANGQIX_IOS_CRED_DIR 指向正确目录。" >&2
  exit 1
fi

cat <<'EOF'

────────────────────────────────────────────────────────────────────────
第 1 步 —— 下载 Apple Distribution 证书
────────────────────────────────────────────────────────────────────────
  1. https://developer.apple.com/account/resources/certificates/list
  2. 点「+」→ Software Signing 下选 Apple Distribution → Continue
  3. 上传 CSR：
EOF
echo "     $CRED_DIR/iOS-Distribution.csr"
cat <<'EOF'
  4. 下载生成的 .cer 文件（名字类似 distribution.cer）
EOF
read -r -p "把下载好的 .cer 拖到这里，然后按回车：" CER_PATH
CER_PATH="${CER_PATH//#/}"
CER_PATH="${CER_PATH% }"
if [ ! -f "$CER_PATH" ]; then
  echo "错误：这不是一个有效文件：$CER_PATH" >&2
  exit 1
fi

cat <<'EOF'

────────────────────────────────────────────────────────────────────────
第 2 步 —— 下载 App Store 描述文件
────────────────────────────────────────────────────────────────────────
  1. https://developer.apple.com/account/resources/profiles/list
  2. 点「+」→ Distribution 下选 App Store → Continue
  3. App ID 选 com.xiangqix.app → 选刚才的 Apple Distribution 证书 → 命名（如 XiangqiX App Store）
  4. 下载 .mobileprovision 文件
EOF
read -r -p "把下载好的 .mobileprovision 拖到这里，然后按回车：" PP_PATH
PP_PATH="${PP_PATH//#/}"
PP_PATH="${PP_PATH% }"
if [ ! -f "$PP_PATH" ]; then
  echo "错误：这不是一个有效文件：$PP_PATH" >&2
  exit 1
fi

echo "==> 打包证书与私钥为 .p12"
read -r -s -p "为导出的 .p12 设置密码（直接回车则自动生成）：" P12_PASS
echo
if [ -z "$P12_PASS" ]; then
  P12_PASS="$(openssl rand -base64 24)"
  echo "==> 已自动生成 .p12 密码（会作为 secret 保存，你无需记住）"
fi

CER_PEM="$WORKDIR/cert.pem"
P12_PATH="$WORKDIR/ios-dist.p12"
openssl x509 -in "$CER_PATH" -inform DER -out "$CER_PEM" 2>/dev/null \
  || cp "$CER_PATH" "$CER_PEM"
# 3DES/SHA1 算法与 macOS 钥匙串兼容（OpenSSL 3.x 默认算法会导入失败）
openssl pkcs12 -export -inkey "$KEY" -in "$CER_PEM" -out "$P12_PATH" \
  -passout pass:"$P12_PASS" -name "XiangqiX iOS Distribution" \
  -keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-3DES -macalg sha1 2>/dev/null

echo "==> 校验 .p12 可导入钥匙串"
TEST_KC="$WORKDIR/test.keychain-db"
security create-keychain -p testpass "$TEST_KC" 2>/dev/null
security import "$P12_PATH" -k "$TEST_KC" -P "$P12_PASS" -T /usr/bin/codesign 2>/dev/null
if security find-identity -v -p codesigning "$TEST_KC" 2>&1 | grep -q "valid identities"; then
  echo "==> .p12 校验通过"
else
  echo "错误：.p12 校验失败，证书与私钥可能不匹配" >&2
  exit 1
fi

echo "==> 校验描述文件并提取信息"
PP_INFO="$WORKDIR/pp.plist"
openssl smime -verify -inform DER -in "$PP_PATH" -noverify 2>/dev/null > "$PP_INFO"
PP_UUID=$(plutil -extract UUID raw -o - "$PP_INFO")
PP_NAME=$(plutil -extract Name raw -o - "$PP_INFO")
PP_TEAM=$(plutil -extract TeamIdentifier.0 raw -o - "$PP_INFO")
echo "    描述文件：$PP_NAME ($PP_UUID)"
echo "    Team ID：$PP_TEAM"

cat <<EOF

────────────────────────────────────────────────────────────────────────
第 3 步 —— 上传 secrets
────────────────────────────────────────────────────────────────────────
EOF

openssl base64 -A -in "$P12_PATH"  | gh secret set IOS_CERTIFICATE          --repo "$REPO"
printf '%s' "$P12_PASS"            | gh secret set IOS_CERTIFICATE_PASSWORD --repo "$REPO"
openssl base64 -A -in "$PP_PATH"   | gh secret set IOS_PROVISIONING_PROFILE  --repo "$REPO"
printf '%s' "$PP_TEAM"             | gh secret set IOS_TEAM_ID              --repo "$REPO"

echo "==> secrets 已写入 ${REPO}："
gh secret list --repo "$REPO"

echo
echo "==> 完成。接下来："
echo "    1. 在 App Store Connect 建好 com.xiangqix.app 的 App 记录"
echo "    2. 到 Actions 页手动运行 ci → Run workflow（job: ios-testflight）"
echo "       勾选「上传签名包到 TestFlight」则直接提交，不勾选则只产出 IPA artifact"
echo "    3. 该 job 仅手动触发，push / PR / tag 都不会跑"
echo
echo "    证书/私钥只在 $CRED_DIR，不会离开本机；仓库里只存加密 secret。"
