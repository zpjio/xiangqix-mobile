# 移动端账号与多端云同步迁移说明（Phase 1/2 指引）

本文档说明 `xiangqix-mobile`（微信小程序 + H5）如何在 Phase 1/2 从本地联调原型平滑迁入 `xiangqix-server` 与 [`xq_sync_proto`](../../xiangqix/crates/xq_sync_proto) 同步体系。

> **当前状态（Phase 0）**：本仓库运行时代码暂未改动，先锁定字段映射与契约边界。

---

## 一、废弃 `packages/server` 原型

当前 `packages/server/src/index.ts` 为早期本地联调原型，存在以下限制，将在 Phase 1 由私有服务 `xiangqix-server` 正式取代：
- 使用本地文件 `xiangqix-db.json` 持久化、无数据库事务与索引；
- 验证码写死 `8888`、Token 为本地内存字典映射；
- `/api/v1/account/sync` 采用整包 `UserProgress` 合并，与桌面端 `games.sqlite` 无法逐局互通；
- `/api/v1/vision/board-to-fen` 调用 `@google/genai`（Gemini），中国大陆服务器无法直连且存在数据出境合规问题，Phase 2 将由 `xiangqix-server` 托管本地 `xq_link_vision` ONNX 或阿里云百炼 Qwen-VL 替代。

---

## 二、本地数据结构 → `xq_sync_proto` 实体映射

目前移动端棋谱与错题嵌套在 `UserProgress`（`packages/core/src/types/xiangqi.ts`）中且受限于 `slice(0, 80)` 截断。Phase 1 将棋谱与错题拆分为独立同步实体（仍通过 `PlatformStorage` 适配 H5 与微信小程序）：

| 移动端现有类型 | 目标 `entityType` | 字段映射与迁移要点 |
|---|---|---|
| `SavedGameItem` | `game` (`GamePayloadV1`) | 补充本地 `entityId`（UUID）、`updatedAt`、`deletedAt`、`serverVersion`、`syncDirty`。<br>`pgn` 优先取 `pgnText`，缺省时由 `baseFen + movesIccs + redName/blackName` 生成标准 PGN-XQ；`fingerprint` 使用与桌面一致的 `xqfp1` 算法计算；`source` 保留 `'study' \| 'play' \| 'studio' \| 'import'`。 |
| `MistakePuzzleItem` | `mistake_card` (`MistakeCardPayloadV1`) | `badMoveIccs` → `badMoveUci`、`bestMoveIccs` → `bestMoveUci`、`lossCp` → `lossCp`、`coachComment` → `comment`；`reviewBox / lastReviewedAt / nextReviewAt / solved` 映射至 `review` 子结构（`mastered = solved`）；`camp / ply / title` 放入 `extra` 保留往返兼容。 |
| `UserPreferences`（白名单字段） | `pref` (`PrefPayloadV1`) | 仅同步外观与通用辅助偏好（`theme`、`pieceCraft`、`boardMaterial`、`soundEnabled`、`showCoordinates` 等），本地引擎搜索深度等设备级参数不上传。 |
| `UserProgress` 其余训练数据 | `kv` (`KvPayloadV1`, **Phase 2**) | `rankProfile`、`dailyChallenge`、`styleProfile`、`solvedPuzzles`、`openingDrills`、`pointsWallet` 等按 `namespace = "mobile_progress"` 分键同步。 |

---

## 三、微信小程序 10 MB 存储与按需拉取策略

微信小程序本地持久化总容量约 10 MB，桌面端用户可能拥有数千局带变着树与评分的棋谱（会员上限 20,000 局）。因此：
1. 小程序默认调用 `GET /v1/sync/pull?cursor=...&limit=200&mode=summary`，只拉取元数据与 `fingerprint`，不把完整 `payload`（含长 PGN / `review`）全量写入 `wx.setStorage`。
2. 用户点开某局棋谱或将其缓存离线研习时，再按需调用 `GET /v1/sync/records/game/{entity_id}` 获取完整 `GamePayloadV1` 并做本地 LRU 缓存。
3. H5 / Web 端如无 10 MB 限制，可按需选择 `mode=full` 或同样的按需缓存策略。

---

## 四、个人主体微信登录与桌面端扫码确认页

1. **小程序一键登录**：调用 `wx.login()` 后请求 `POST /v1/auth/weapp/login`，服务端以 `{appid}:{openid}`（`wechat_weapp`）创建或绑定用户（前期个人主体无需开放平台 `unionid`）。
2. **承接桌面端扫码登录（Phase 1 新增 `pages/qr-confirm`）**：
   - 桌面端展示由 `POST /v1/auth/qr/tickets` 生成的小程序码（携带 `scene = ticket_id`）；
   - 微信扫码直接拉起 `xiangqix-mobile` 的 `pages/qr-confirm`，若当前小程序未登录则静默或引导完成 `weapp/login`，随后展示桌面端设备名与平台信息，用户点击确认后调用 `POST /v1/auth/qr/tickets/{id}/confirm`；
   - 两端天然登录进同一个 `user_id`。
3. **合规与开关**：所有登录与兑换入口须受 `GET /v1/meta` 下发的 `features`（如 `weappLoginEnabled`、`smsLoginEnabled`、`redeemUiEnabled`）驱动；登录前须显式勾选《隐私政策》《用户协议》。

---

## 五、TypeScript 客户端契约生成

Phase 1 起不再手写 `backendApi.ts` 中的请求/响应接口，改为从服务端权威契约生成：

```bash
# 在 xiangqix-mobile 仓库内（通过兄弟路径或 CI 工件获取 openapi.json）
npx openapi-typescript ../xiangqix-server/openapi/openapi.json -o packages/core/src/api/schema.generated.ts
```
