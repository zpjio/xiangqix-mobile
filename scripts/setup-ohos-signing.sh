#!/usr/bin/env bash
# 将 HarmonyOS 正式 Release 签名材料写入 packages/app/ohos/build-profile.json5（仅本地，切勿提交）。
#
# 前提：
#   1. 本机已有正式发布证书与 EC 私钥库（默认在 ~/Documents/苹果开发者）：
#      XiangqiX-Harmony.p12 / XiangqiX-Harmony-Release-leaf.cer / XiangqiX-Harmony.password
#   2. 已在华为 AGC 为 com.xiangqix.app 创建 HarmonyOS 发布 Profile 并下载 .p7b
#   3. 已安装 DevEco Studio 5.0+（本机构建 .hap 需要 hvigor / HarmonyOS SDK）
#
# 用法：./scripts/setup-ohos-signing.sh /path/to/XiangqiX-Release.p7b
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CRED_DIR="${XIANGQIX_OHOS_CRED_DIR:-/Users/zhangpengju/Documents/苹果开发者}"
P12="$CRED_DIR/XiangqiX-Harmony.p12"
CER="$CRED_DIR/XiangqiX-Harmony-Release-leaf.cer"
PASS_FILE="$CRED_DIR/XiangqiX-Harmony.password"
PROFILE="${1:-}"

for f in "$P12" "$CER" "$PASS_FILE"; do
  if [ ! -f "$f" ]; then
    echo "错误：找不到签名材料 $f" >&2
    exit 1
  fi
done

if [ -z "$PROFILE" ]; then
  read -r -p "把 AGC 下载的 HarmonyOS 发布 Profile（.p7b）拖到这里，然后按回车：" PROFILE
fi
PROFILE="${PROFILE//#/}"
PROFILE="${PROFILE% }"
if [ ! -f "$PROFILE" ]; then
  echo "错误：这不是一个有效的 .p7b 文件：$PROFILE" >&2
  exit 1
fi
PROFILE="$(cd "$(dirname "$PROFILE")" && pwd)/$(basename "$PROFILE")"

PASS="$(tr -d '\r\n' < "$PASS_FILE")"
TARGET="$ROOT/packages/app/ohos/build-profile.json5"
cp "$TARGET" "$TARGET.bak.$(date +%Y%m%d%H%M%S)"

python3 - "$TARGET" "$P12" "$CER" "$PROFILE" "$PASS" <<'PY'
import json, sys
target, p12, cer, profile, password = sys.argv[1:6]
with open(target, 'r', encoding='utf-8') as f:
    data = json.load(f)
data['app']['signingConfigs'] = [{
    'name': 'default',
    'type': 'HarmonyOS',
    'material': {
        'storePassword': password,
        'certpath': cer,
        'keyAlias': 'xiangqix',
        'keyPassword': password,
        'profile': profile,
        'signAlg': 'SHA256withECDSA',
        'storeFile': p12,
    }
}]
data['app']['products'][0]['signingConfig'] = 'default'
with open(target, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
    f.write('\n')
PY

echo "已写入本地签名配置：$TARGET"
echo "注意：该文件含本地密钥库口令与绝对路径，属于本地配置，请勿 git add / commit。"
echo "下一步：用 DevEco Studio 5.0+ 打开 packages/app/ohos，Build > Build APP(s)/HAP(s) > Build Release HAP。"
