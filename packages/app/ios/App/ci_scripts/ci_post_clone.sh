#!/bin/sh
set -e

echo "Xcode: $(xcodebuild -version | tr '\n' ' ')"
echo "iOS SDK: $(xcrun --sdk iphoneos --show-sdk-version)"

REPO_ROOT="${CI_PRIMARY_REPOSITORY_PATH:-$(cd "$(dirname "$0")/../../../../.." && pwd)}"
cd "$REPO_ROOT"

export HOMEBREW_NO_AUTO_UPDATE=1
export HOMEBREW_NO_INSTALL_CLEANUP=1

# Xcode Cloud 是干净镜像，不预装 Node。Capacitor 8 CLI 需要 Node 22+。
if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  brew install node@22
fi
NODE_PREFIX="$(brew --prefix node@22)"
export PATH="$NODE_PREFIX/bin:$PATH"
node --version
echo "Node: $(command -v node)"

# pnpm 版本由根目录 package.json 的 packageManager 固定。
corepack enable
corepack prepare pnpm@10.32.1 --activate
pnpm --version

pnpm install --frozen-lockfile

# dist/h5 和 ios/App/App/public 都在 .gitignore 里，云端是干净 checkout，
# 必须在归档前先构建 @xiangqix/core、生成品牌原生图标与深色启动图、再构建 H5 并 cap sync，否则构建失败或白屏。
pnpm --filter @xiangqix/core build
pnpm --filter @xiangqix/app assets:native
pnpm --filter @xiangqix/app build:h5
cd "$REPO_ROOT/packages/app"
pnpm exec cap sync ios

echo "Web assets synced:"
ls -la "$REPO_ROOT/packages/app/ios/App/App/public" | head -20
