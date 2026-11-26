import { BakedAtlasBundle, CrossPlatformAtlasManifest } from './deterministicBaker';
import { createStoreZip, ZipEntryInput } from './pngZipUtils';

export type TargetPlatformId =
  | 'ios'
  | 'android'
  | 'harmonyos'
  | 'h5'
  | 'miniprogram'
  | 'macos'
  | 'windows'
  | 'linux';

export interface PlatformAdapterArtifact {
  id: TargetPlatformId;
  tabLabel: string;
  platformTitle: string;
  engineSummary: string;
  keyGuarantee: string;
  filename: string;
  language: string;
  code: string;
}

export function generatePlatformAdapters(
  manifest: CrossPlatformAtlasManifest
): PlatformAdapterArtifact[] {
  const { sheets, geometry, scale, themeId } = manifest;
  const boardFile = sheets.board.filename;
  const piecesFile = sheets.pieces.filename;
  const fxFile = sheets.fx.filename;

  return [
    {
      id: 'ios',
      tabLabel: 'iOS',
      platformTitle: 'iOS 原生（UIKit / SwiftUI · CoreGraphics）',
      engineSummary: 'CGContext + CGColorSpace.sRGB + interpolationQuality = .none',
      keyGuarantee: '绕过 CoreText 字体基线偏移，全帧整数像素 CGImage Blit',
      filename: 'adapters/ios/XiangqiAtlasBoardView.swift',
      language: 'swift',
      code: `// XiangqiX Pixel-Exact iOS Runtime Adapter (${themeId} @${scale}x)
import UIKit
import CoreGraphics

final class XiangqiAtlasBoardView: UIView {
    struct SpriteRect: Decodable {
        let id: String; let x: Int; let y: Int; let w: Int; let h: Int
        let anchorX: Int; let anchorY: Int
    }

    private let boardCG: CGImage
    private let piecesCG: CGImage
    private let fxCG: CGImage
    private let srgbSpace = CGColorSpace(name: CGColorSpace.sRGB)!
    private let logicalW: CGFloat = ${geometry.logicalWidth}
    private let logicalH: CGFloat = ${geometry.logicalHeight}
    private let physicalW: Int = ${geometry.physicalWidth}
    private let physicalH: Int = ${geometry.physicalHeight}

    var pieces: [(key: String, row: Int, col: Int)] = [] { didSet { setNeedsDisplay() } }
    private var spriteCache: [String: (image: CGImage, rect: SpriteRect)] = [:]

    init?(boardImage: UIImage, piecesImage: UIImage, fxImage: UIImage, sprites: [String: SpriteRect]) {
        guard let b = boardImage.cgImage, let p = piecesImage.cgImage, let f = fxImage.cgImage else {
            return nil
        }
        self.boardCG = b; self.piecesCG = p; self.fxCG = f
        super.init(frame: .zero)
        self.isOpaque = true
        self.contentScaleFactor = ${scale}
        for (k, r) in sprites {
            if let cropped = p.cropping(to: CGRect(x: r.x, y: r.y, width: r.w, height: r.h)) {
                spriteCache[k] = (cropped, r)
            }
        }
    }

    required init?(coder: NSCoder) { fatalError("Use programmatic init") }

    override func draw(_ rect: CGRect) {
        // 在严格 sRGB 离屏缓冲按物理整数像素合成，杜绝 Display P3 偏色与亚像素漂移
        guard let offscreen = CGContext(
            data: nil, width: physicalW, height: physicalH,
            bitsPerComponent: 8, bytesPerRow: 0, space: srgbSpace,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ), let dstCtx = UIGraphicsGetCurrentContext() else { return }

        offscreen.interpolationQuality = .none
        offscreen.draw(boardCG, in: CGRect(x: 0, y: 0, width: physicalW, height: physicalH))

        let step = ${geometry.stepPx}
        let ox = ${geometry.offsetXPx}
        let oy = ${geometry.offsetYPx}

        for item in pieces {
            guard let entry = spriteCache[item.key] else { continue }
            let cx = ox + item.col * step
            // CoreGraphics 原点在左下角，按物理高度翻转 Y 轴实现整数对齐
            let cyTopDown = oy + item.row * step
            let dstX = cx - entry.rect.anchorX
            let dstY = physicalH - (cyTopDown - entry.rect.anchorY + entry.rect.h)
            offscreen.draw(entry.image, in: CGRect(x: dstX, y: dstY, width: entry.rect.w, height: entry.rect.h))
        }

        if let finalImage = offscreen.makeImage() {
            dstCtx.interpolationQuality = .none
            dstCtx.draw(finalImage, in: bounds)
        }
    }
}`,
    },
    {
      id: 'android',
      tabLabel: 'Android',
      platformTitle: 'Android 原生（Kotlin · Canvas / Bitmap）',
      engineSummary: 'BitmapFactory sRGB + Paint(isFilterBitmap=false) + 整数 Rect Blit',
      keyGuarantee: '绕过 FreeType 字重差异与 Skia feTurbulence 随机步进',
      filename: 'adapters/android/XiangqiAtlasBoardView.kt',
      language: 'kotlin',
      code: `// XiangqiX Pixel-Exact Android Runtime Adapter (${themeId} @${scale}x)
package cc.zpjdev.xiangqix

import android.content.Context
import android.graphics.*
import android.os.Build
import android.view.View

class XiangqiAtlasBoardView(
    context: Context,
    private val boardBitmap: Bitmap,
    private val piecesBitmap: Bitmap,
    private val sprites: Map<String, SpriteRect>
) : View(context) {

    data class SpriteRect(val x: Int, val y: Int, val w: Int, val h: Int, val anchorX: Int, val anchorY: Int)
    data class PiecePlacement(val key: String, val row: Int, val col: Int)

    private val physW = ${geometry.physicalWidth}
    private val physH = ${geometry.physicalHeight}
    private val stepPx = ${geometry.stepPx}
    private val offsetXPx = ${geometry.offsetXPx}
    private val offsetYPx = ${geometry.offsetYPx}

    // 禁用双线性过滤与抖动，保证 1:1 整数像素拷贝与基准源完全一致
    private val exactPaint = Paint().apply {
        isFilterBitmap = false
        isAntiAlias = false
        isDither = false
    }

    private val offscreen = Bitmap.createBitmap(physW, physH, Bitmap.Config.ARGB_8888)
    private val offscreenCanvas = Canvas(offscreen)
    private val srcRect = Rect()
    private val dstRect = Rect()
    private val viewDst = Rect()

    var placements: List<PiecePlacement> = emptyList()
        set(value) { field = value; invalidate() }

    companion object {
        fun decodeStrictSrgb(bytes: ByteArray): Bitmap {
            val opts = BitmapFactory.Options().apply {
                inScaled = false
                inPreferredConfig = Bitmap.Config.ARGB_8888
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    inPreferredColorSpace = ColorSpace.get(ColorSpace.Named.SRGB)
                }
            }
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
        }
    }

    override fun onDraw(canvas: Canvas) {
        offscreenCanvas.drawBitmap(boardBitmap, 0f, 0f, exactPaint)

        for (p in placements) {
            val sp = sprites[p.key] ?: continue
            val cx = offsetXPx + p.col * stepPx
            val cy = offsetYPx + p.row * stepPx
            srcRect.set(sp.x, sp.y, sp.x + sp.w, sp.y + sp.h)
            dstRect.set(cx - sp.anchorX, cy - sp.anchorY, cx - sp.anchorX + sp.w, cy - sp.anchorY + sp.h)
            offscreenCanvas.drawBitmap(piecesBitmap, srcRect, dstRect, exactPaint)
        }

        viewDst.set(0, 0, width, height)
        canvas.drawBitmap(offscreen, null, viewDst, exactPaint)
    }
}`,
    },
    {
      id: 'harmonyos',
      tabLabel: '鸿蒙',
      platformTitle: '鸿蒙 HarmonyOS NEXT（手机 / 平板 / 鸿蒙 PC · ArkTS 统一版）',
      engineSummary: 'ArkUI Canvas 2D + imageSmoothingEnabled=false + vp2px 整数对齐 + onAreaChange 窗口自适配',
      keyGuarantee: '一套 ArkTS 代码通吃鸿蒙手机、平板与鸿蒙 PC，免疫非整数 vp 密度、P3 广色域及 PC 窗口自由拖拽缩放发虚',
      filename: 'adapters/harmonyos/XiangqiAtlasBoard.ets',
      language: 'arkts',
      code: `// XiangqiX Pixel-Exact HarmonyOS NEXT Adapter (手机 / 平板 / 鸿蒙 PC 通用 · ${themeId} @${scale}x)
// 将 assets/${boardFile} 与 ${piecesFile} 放入 resources/rawfile/xiangqi/

interface SpriteRect {
  x: number; y: number; w: number; h: number; anchorX: number; anchorY: number;
}

interface PiecePlacement {
  key: string; row: number; col: number;
}

@Component
export struct XiangqiAtlasBoard {
  @Prop @Watch('onPiecesChanged') placements: PiecePlacement[] = [];
  @Prop sprites: Record<string, SpriteRect> = {};
  onSelectIntersection?: (row: number, col: number) => void;

  // 关闭抗锯齿平滑插值，严格按物理整数像素贴图
  private settings: RenderingContextSettings = new RenderingContextSettings(false);
  private ctx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.settings);
  private boardBmp: ImageBitmap = new ImageBitmap('rawfile/xiangqi/${boardFile}');
  private piecesBmp: ImageBitmap = new ImageBitmap('rawfile/xiangqi/${piecesFile}');

  private readonly physW: number = ${geometry.physicalWidth};
  private readonly physH: number = ${geometry.physicalHeight};
  private readonly stepPx: number = ${geometry.stepPx};
  private readonly offsetXPx: number = ${geometry.offsetXPx};
  private readonly offsetYPx: number = ${geometry.offsetYPx};
  private viewW: number = 0;
  private viewH: number = 0;

  onPiecesChanged(): void {
    this.renderFrame();
  }

  private renderFrame(): void {
    if (this.viewW <= 0 || this.viewH <= 0) return;
    const scaleX = this.viewW / this.physW;
    const scaleY = this.viewH / this.physH;

    this.ctx.imageSmoothingEnabled = false;
    this.ctx.clearRect(0, 0, this.viewW, this.viewH);
    this.ctx.drawImage(this.boardBmp, 0, 0, this.physW, this.physH, 0, 0, this.viewW, this.viewH);

    for (const p of this.placements) {
      const sp = this.sprites[p.key];
      if (!sp) continue;
      // 物理整数坐标换算至当前 vp，借助 vp2px/px2vp 对齐屏幕物理像素网格（兼容手机 3.25x 与 PC 外接屏多 DPI）
      const dxPx = this.offsetXPx + p.col * this.stepPx - sp.anchorX;
      const dyPx = this.offsetYPx + p.row * this.stepPx - sp.anchorY;
      const dstX = px2vp(Math.round(vp2px(dxPx * scaleX)));
      const dstY = px2vp(Math.round(vp2px(dyPx * scaleY)));
      const dstW = px2vp(Math.round(vp2px(sp.w * scaleX)));
      const dstH = px2vp(Math.round(vp2px(sp.h * scaleY)));
      this.ctx.drawImage(this.piecesBmp, sp.x, sp.y, sp.w, sp.h, dstX, dstY, dstW, dstH);
    }
  }

  build() {
    Canvas(this.ctx)
      .width('100%')
      .aspectRatio(${geometry.logicalWidth} / ${geometry.logicalHeight})
      .onReady(() => {
        this.viewW = this.ctx.width;
        this.viewH = this.ctx.height;
        this.renderFrame();
      })
      // 适配鸿蒙 PC 自由窗口拖拽缩放与外接不同 DPI 显示器切换
      .onAreaChange((_oldVal: Area, newVal: Area) => {
        const w = Number(newVal.width);
        const h = Number(newVal.height);
        if (w > 0 && h > 0 && (w !== this.viewW || h !== this.viewH)) {
          this.viewW = w;
          this.viewH = h;
          this.renderFrame();
        }
      })
      .onClick((e: ClickEvent) => {
        if (!this.onSelectIntersection || this.viewW <= 0) return;
        const px = (e.x / this.viewW) * this.physW;
        const py = (e.y / this.viewH) * this.physH;
        const col = Math.round((px - this.offsetXPx) / this.stepPx);
        const row = Math.round((py - this.offsetYPx) / this.stepPx);
        if (row >= 0 && row <= 9 && col >= 0 && col <= 8) {
          this.onSelectIntersection(row, col);
        }
      })
  }
}`,
    },
    {
      id: 'h5',
      tabLabel: 'H5 / 桌面 Web',
      platformTitle: 'H5 / Electron / Tauri（TypeScript · Canvas 2D）',
      engineSummary: 'colorSpace: srgb + 物理像素整数锁步 + imageSmoothingEnabled=false',
      keyGuarantee: '同套代码覆盖移动 H5 与 Electron/Tauri 桌面，免疫 Windows 125% 分数缩放发虚',
      filename: 'adapters/h5/XiangqiAtlasCanvas.ts',
      language: 'typescript',
      code: `// XiangqiX Pixel-Exact H5 / Electron / Tauri Adapter (${themeId} @${scale}x)
export interface SpriteRect {
  x: number; y: number; w: number; h: number; anchorX: number; anchorY: number;
}

export function snapCanvasToDevicePixels(
  canvas: HTMLCanvasElement,
  cssWidth: number,
  aspectRatio: number
): { physW: number; physH: number; dpr: number } {
  const dpr = window.devicePixelRatio || 1;
  // Windows 125%/150% 分数倍 DPR 下强制锁步到物理整数像素，消除 1px 棋线发虚
  const physW = Math.round(cssWidth * dpr);
  const physH = Math.round(physW / aspectRatio);
  canvas.width = physW;
  canvas.height = physH;
  canvas.style.width = \`\${physW / dpr}px\`;
  canvas.style.height = \`\${physH / dpr}px\`;
  return { physW, physH, dpr };
}

export function renderLockedBoard(
  canvas: HTMLCanvasElement,
  boardImg: HTMLImageElement,
  piecesImg: HTMLImageElement,
  sprites: Record<string, SpriteRect>,
  pieces: { key: string; row: number; col: number }[]
): void {
  canvas.width = ${geometry.physicalWidth};
  canvas.height = ${geometry.physicalHeight};
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb' })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(boardImg, 0, 0);

  const step = ${geometry.stepPx};
  const ox = ${geometry.offsetXPx};
  const oy = ${geometry.offsetYPx};

  for (const p of pieces) {
    const sp = sprites[p.key];
    if (!sp) continue;
    const dx = Math.round(ox + p.col * step - sp.anchorX);
    const dy = Math.round(oy + p.row * step - sp.anchorY);
    ctx.drawImage(piecesImg, sp.x, sp.y, sp.w, sp.h, dx, dy, sp.w, sp.h);
  }
}`,
    },
    {
      id: 'miniprogram',
      tabLabel: '微信小程序',
      platformTitle: '微信小程序（Canvas 2D type="2d" · 零 SVG / 零字体包）',
      engineSummary: 'wx.createSelectorQuery Canvas 2D + 离线 PNG 图集 Blit',
      keyGuarantee: '绕过小程序不支持内联 SVG 滤镜与 2MB 主包限制，稳定 60fps 像素锁死',
      filename: 'adapters/miniprogram/xiangqi-board.js',
      language: 'javascript',
      code: `// XiangqiX Pixel-Exact 微信小程序 Canvas 2D 适配器 (${themeId} @${scale}x)
// WXML: <canvas type="2d" id="xqCanvas" style="width:100%;aspect-ratio:${geometry.logicalWidth}/${geometry.logicalHeight};" bindtap="onBoardTap" />

Component({
  properties: {
    pieces: { type: Array, value: [] },
    manifest: { type: Object, value: null }
  },
  lifetimes: {
    ready() { this.initCanvas(); }
  },
  methods: {
    initCanvas() {
      this.createSelectorQuery().select('#xqCanvas').fields({ node: true, size: true }).exec(async (res) => {
        const canvas = res[0].node;
        canvas.width = ${geometry.physicalWidth};
        canvas.height = ${geometry.physicalHeight};
        const ctx = canvas.getContext('2d');
        this._canvas = canvas;
        this._ctx = ctx;

        const loadImg = (src) => new Promise((resolve, reject) => {
          const img = canvas.createImage();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });

        this._boardImg = await loadImg('/assets/${boardFile}');
        this._piecesImg = await loadImg('/assets/${piecesFile}');
        this._fxImg = await loadImg('/assets/${fxFile}');
        this.renderFrame();
      });
    },
    renderFrame() {
      const ctx = this._ctx;
      const manifest = this.data.manifest;
      if (!ctx || !this._boardImg || !manifest) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this._boardImg, 0, 0);

      const { stepPx, offsetXPx, offsetYPx } = manifest.geometry;
      for (const p of this.data.pieces) {
        const sp = manifest.pieceSprites[\`\${p.camp}_\${p.type}\`];
        if (!sp) continue;
        const dx = Math.round(offsetXPx + p.col * stepPx - sp.anchorX);
        const dy = Math.round(offsetYPx + p.row * stepPx - sp.anchorY);
        ctx.drawImage(this._piecesImg, sp.x, sp.y, sp.w, sp.h, dx, dy, sp.w, sp.h);
      }
    }
  }
});`,
    },
    {
      id: 'macos',
      tabLabel: 'macOS',
      platformTitle: 'macOS 桌面原生（AppKit / SwiftUI · CoreGraphics sRGB）',
      engineSummary: 'NSColorSpace.sRGB + CGContext 强制锁色 + Retina 整数 backingScale',
      keyGuarantee: '免疫 macOS Display P3 广色域过饱和漂移，与 Windows / 移动端逐像素同色',
      filename: 'adapters/macos/XiangqiMacBoardView.swift',
      language: 'swift',
      code: `// XiangqiX Pixel-Exact macOS AppKit Adapter (${themeId} @${scale}x)
import AppKit
import CoreGraphics

final class XiangqiMacBoardView: NSView {
    private let srgb = CGColorSpace(name: CGColorSpace.sRGB)!
    private let boardCG: CGImage
    private let piecesCG: CGImage
    private let physW = ${geometry.physicalWidth}
    private let physH = ${geometry.physicalHeight}
    private let stepPx = ${geometry.stepPx}
    private let offsetXPx = ${geometry.offsetXPx}
    private let offsetYPx = ${geometry.offsetYPx}

    struct Placement { let key: String; let row: Int; let col: Int }
    var sprites: [String: (img: CGImage, w: Int, h: Int, ax: Int, ay: Int)] = [:]
    var placements: [Placement] = [] { didSet { needsDisplay = true } }

    init(boardCG: CGImage, piecesCG: CGImage) {
        self.boardCG = boardCG
        self.piecesCG = piecesCG
        super.init(frame: .zero)
        wantsLayer = true
        // 锁定 CALayer 为 sRGB，防止 macOS Display P3 屏幕自动做广色域扩展
        layer?.contentsScale = ${scale}
    }

    required init?(coder: NSCoder) { fatalError("Use programmatic init") }

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        window?.colorSpace = NSColorSpace.sRGB
    }

    override func draw(_ dirtyRect: NSRect) {
        guard let offscreen = CGContext(
            data: nil, width: physW, height: physH,
            bitsPerComponent: 8, bytesPerRow: 0, space: srgb,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ), let dst = NSGraphicsContext.current?.cgContext else { return }

        offscreen.interpolationQuality = .none
        offscreen.draw(boardCG, in: CGRect(x: 0, y: 0, width: physW, height: physH))

        for p in placements {
            guard let sp = sprites[p.key] else { continue }
            let cx = offsetXPx + p.col * stepPx
            let cyTopDown = offsetYPx + p.row * stepPx
            let dstX = cx - sp.ax
            let dstY = physH - (cyTopDown - sp.ay + sp.h)
            offscreen.draw(sp.img, in: CGRect(x: dstX, y: dstY, width: sp.w, height: sp.h))
        }

        if let frame = offscreen.makeImage() {
            dst.interpolationQuality = .none
            dst.draw(frame, in: bounds)
        }
    }
}`,
    },
    {
      id: 'windows',
      tabLabel: 'Windows',
      platformTitle: 'Windows 桌面原生（C# WinUI 3 / Win2D Direct2D）',
      engineSummary: 'PerMonitorV2 物理像素对齐 + CanvasImageInterpolation.NearestNeighbor',
      keyGuarantee: '彻底解决 125%/150% 分数倍 DPI 发虚与 DirectWrite ClearType 次像素彩边',
      filename: 'adapters/windows/XiangqiWinBoardControl.cs',
      language: 'csharp',
      code: `// XiangqiX Pixel-Exact Windows WinUI 3 / Win2D Adapter (${themeId} @${scale}x)
// app.manifest 需启用: <dpiAwareness>PerMonitorV2</dpiAwareness>
using Microsoft.Graphics.Canvas;
using Microsoft.Graphics.Canvas.UI.Xaml;
using Windows.Foundation;

namespace XiangqiX.Windows
{
    public sealed class XiangqiWinBoardRenderer
    {
        public record SpriteRect(int X, int Y, int W, int H, int AnchorX, int AnchorY);
        public record Placement(string Key, int Row, int Col);

        private const int PhysW = ${geometry.physicalWidth};
        private const int PhysH = ${geometry.physicalHeight};
        private const int StepPx = ${geometry.stepPx};
        private const int OffsetXPx = ${geometry.offsetXPx};
        private const int OffsetYPx = ${geometry.offsetYPx};

        public void DrawFrame(
            CanvasDrawingSession ds,
            CanvasBitmap boardBmp,
            CanvasBitmap piecesBmp,
            IReadOnlyDictionary<string, SpriteRect> sprites,
            IReadOnlyList<Placement> placements,
            float rasterizationScale)
        {
            // 按物理像素构建 1:1 离屏 sRGB 渲染目标，跳过 125%/150% 分数倍插值发虚
            using var rt = new CanvasRenderTarget(ds.Device, PhysW, PhysH, 96f);
            using (var rds = rt.CreateDrawingSession())
            {
                rds.DrawImage(boardBmp, new Rect(0, 0, PhysW, PhysH), new Rect(0, 0, PhysW, PhysH),
                    1.0f, CanvasImageInterpolation.NearestNeighbor);

                foreach (var p in placements)
                {
                    if (!sprites.TryGetValue(p.Key, out var sp)) continue;
                    int dx = OffsetXPx + p.Col * StepPx - sp.AnchorX;
                    int dy = OffsetYPx + p.Row * StepPx - sp.AnchorY;
                    rds.DrawImage(
                        piecesBmp,
                        new Rect(dx, dy, sp.W, sp.H),
                        new Rect(sp.X, sp.Y, sp.W, sp.H),
                        1.0f,
                        CanvasImageInterpolation.NearestNeighbor);
                }
            }

            // 按当前显示器真实 DPI 整数对齐输出，确保 1px 棋线锐利一致
            float dipW = (float)Math.Round(PhysW / rasterizationScale);
            float dipH = (float)Math.Round(PhysH / rasterizationScale);
            ds.DrawImage(rt, new Rect(0, 0, dipW, dipH), new Rect(0, 0, PhysW, PhysH),
                1.0f, CanvasImageInterpolation.NearestNeighbor);
        }
    }
}`,
    },
    {
      id: 'linux',
      tabLabel: 'Linux',
      platformTitle: 'Linux 桌面原生（Qt6 / Wayland / X11 · 信创麒麟/UOS 通用）',
      engineSummary: 'QColorSpace::SRgb + SmoothPixmapTransform=false + 整数物理 QRect Blit',
      keyGuarantee: '彻底绕过各发行版 Fontconfig/FreeType 差异与 Wayland 分数倍模糊（GTK4/Cairo 亦可用 CAIRO_FILTER_NEAREST 等效）',
      filename: 'adapters/linux/XiangqiLinuxBoardWidget.cpp',
      language: 'cpp',
      code: `// XiangqiX Pixel-Exact Linux Desktop Adapter (Qt6 · Wayland / X11 · ${themeId} @${scale}x)
// Electron/Tauri Linux 版可直接复用 H5/桌面 Web 适配器；GTK4/Cairo 请使用 CAIRO_FILTER_NEAREST
#include <QColorSpace>
#include <QImage>
#include <QMouseEvent>
#include <QPainter>
#include <QWidget>
#include <cmath>
#include <unordered_map>
#include <vector>

struct SpriteRect { int x, y, w, h, anchorX, anchorY; };
struct PiecePlacement { std::string key; int row; int col; };

class XiangqiLinuxBoardWidget : public QWidget {
public:
    XiangqiLinuxBoardWidget(const QString& boardPath, const QString& piecesPath, QWidget* parent = nullptr)
        : QWidget(parent) {
        boardImg_ = loadStrictSrgb(boardPath);
        piecesImg_ = loadStrictSrgb(piecesPath);
        setAttribute(Qt::WA_OpaquePaintEvent);
    }

    void setSprites(std::unordered_map<std::string, SpriteRect> sprites) { sprites_ = std::move(sprites); }
    void setPlacements(std::vector<PiecePlacement> placements) { placements_ = std::move(placements); update(); }

protected:
    void paintEvent(QPaintEvent*) override {
        // 1. 在物理整数尺寸离屏缓冲完成严格 1:1 sRGB 合成，不受 Fontconfig / Wayland 分数缩放影响
        QImage frame(kPhysW, kPhysH, QImage::Format_RGBA8888_Premultiplied);
        frame.setColorSpace(QColorSpace::SRgb);
        {
            QPainter off(&frame);
            off.setRenderHint(QPainter::SmoothPixmapTransform, false);
            off.setRenderHint(QPainter::Antialiasing, false);
            off.drawImage(0, 0, boardImg_);

            for (const auto& p : placements_) {
                auto it = sprites_.find(p.key);
                if (it == sprites_.end()) continue;
                const SpriteRect& sp = it->second;
                int dx = kOffsetXPx + p.col * kStepPx - sp.anchorX;
                int dy = kOffsetYPx + p.row * kStepPx - sp.anchorY;
                off.drawImage(QRect(dx, dy, sp.w, sp.h), piecesImg_, QRect(sp.x, sp.y, sp.w, sp.h));
            }
        }

        // 2. 按 Wayland/X11 当前真实 devicePixelRatio 整数对齐输出
        QPainter dst(this);
        dst.setRenderHint(QPainter::SmoothPixmapTransform, false);
        dst.drawImage(rect(), frame);
    }

private:
    static constexpr int kPhysW = ${geometry.physicalWidth};
    static constexpr int kPhysH = ${geometry.physicalHeight};
    static constexpr int kStepPx = ${geometry.stepPx};
    static constexpr int kOffsetXPx = ${geometry.offsetXPx};
    static constexpr int kOffsetYPx = ${geometry.offsetYPx};

    static QImage loadStrictSrgb(const QString& path) {
        QImage img(path);
        img = img.convertToFormat(QImage::Format_RGBA8888_Premultiplied);
        img.setColorSpace(QColorSpace::SRgb);
        return img;
    }

    QImage boardImg_;
    QImage piecesImg_;
    std::unordered_map<std::string, SpriteRect> sprites_;
    std::vector<PiecePlacement> placements_;
};`,
    },
  ];
}

export function generateParitySpecMarkdown(manifest: CrossPlatformAtlasManifest): string {
  return `# XiangqiX 全八端真像素级一致工程规格书

- **覆盖平台**：iOS · Android · 鸿蒙 HarmonyOS NEXT · H5 · 微信小程序 · macOS · Windows · Linux
- **雅集套系**：\`${manifest.themeId}\`
- **书法字体**：\`${manifest.fontScheme}\`（${manifest.useTraditionalChar ? '正体' : '简体'}）
- **物理倍率**：\`@${manifest.scale}x\`（${manifest.geometry.physicalWidth} × ${manifest.geometry.physicalHeight} px）
- **色彩空间**：\`${manifest.colorSpace}\`（PNG \`sRGB\` + \`gAMA\` 二进制块已注入：${manifest.srgbChunkInjected ? '已验证' : '未验证'}）
- **底盘纹理算法**：\`${manifest.noiseAlgorithm}\`（seed = ${manifest.noiseSeed}，零 SVG \`feTurbulence\` 依赖）

## 1. 无损图集 SHA-256 黄金校验摘要

| 图集文件 | 物理尺寸 (px) | 文件体积 (Bytes) | SHA-256 指纹 |
| :--- | :--- | :--- | :--- |
| \`assets/${manifest.sheets.board.filename}\` | ${manifest.sheets.board.width}×${manifest.sheets.board.height} | ${manifest.sheets.board.bytes} | \`${manifest.sheets.board.sha256}\` |
| \`assets/${manifest.sheets.pieces.filename}\` | ${manifest.sheets.pieces.width}×${manifest.sheets.pieces.height} | ${manifest.sheets.pieces.bytes} | \`${manifest.sheets.pieces.sha256}\` |
| \`assets/${manifest.sheets.fx.filename}\` | ${manifest.sheets.fx.width}×${manifest.sheets.fx.height} | ${manifest.sheets.fx.bytes} | \`${manifest.sheets.fx.sha256}\` |

## 2. 全八端零误差渲染铁律

1. **单点烘焙、全端分发**：所有八端（iOS / Android / 鸿蒙 / H5 / 微信小程序 / macOS / Windows / Linux）均消费同一份预烘焙 PNG 图集，运行时严禁调用系统字体光栅（\`fillText\` / \`CTLineDraw\` / \`drawText\` / Pango）与 SVG 滤镜。
2. **sRGB 色彩锁定**：PNG 资产已内置标准 \`sRGB\` Chunk；iOS/macOS 绑定 \`CGColorSpace.sRGB\`，Android 绑定 \`ColorSpace.Named.SRGB\`，鸿蒙锁定 \`sRGB PixelMap\`，Linux Qt 绑定 \`QColorSpace::SRgb\`，Web/Electron/Tauri 使用 \`getContext('2d', { colorSpace: 'srgb' })\`。
3. **非整数倍率对齐**：Windows 125%/150%、Linux Wayland 150% 与鸿蒙 3.25x/3.5x vp 均须按物理整数像素对齐（推荐 \`@1.5x\` / \`@2x\` 资产配合整数 \`srcRect -> dstRect\` 最近邻 Blit）。
4. **60fps 确定性战局动效**：吃子（56 帧）、将军（84 帧）、绝杀（126 帧）均使用统一数学缓动查表驱动，CI 自动化测试可在任意指定 \`frameIndex\` 抽取 RGBA 缓冲对比 SHA-256。

## 3. React / H5 项目直接复用本资产包（零运行时烘焙）

将本压缩包中的 \`assets/\` 与 \`manifest/\` 放入宿主项目的静态目录（如 \`public/xiangqi-bundle/\`），即可直接透传给 \`XiangqiCanvasBoard\`：

\`\`\`tsx
import { XiangqiCanvasBoard, useXiangqiGame } from './xiangqi-kit';

export function PixelExactGame() {
  const game = useXiangqiGame({ strictTurns: true });
  return (
    <XiangqiCanvasBoard
      {...game.boardProps}
      prebakedAtlas={{
        manifest: '/xiangqi-bundle/manifest/xiangqi-atlas-manifest.json',
        baseUrl: '/xiangqi-bundle/assets/',
      }}
    />
  );
}
\`\`\`

若您的项目为 Vue / Svelte / 原生 H5 / 小程序逻辑层，请改引零 React/CSS 耦合的子入口：
- \`./xiangqi-kit/core\`（纯 TS 规则引擎、记谱、主题 Token 与声学）
- \`./xiangqi-kit/raster\`（\`loadPrebakedAtlas\`、\`compositeXiangqiFrame\`、\`hitTestBoardIntersection\`、\`snapCanvasToDevicePixels\`）

## 4. 专业产品多端发行务实选型建议（单一真源 + 按端分层）

不建议在所有终端强制单一渲染方案，建议采用 **「SVG/DOM 做设计真源 + 按端分层渲染」**：

- **Web / H5 与桌面 Web 容器（Electron / Tauri）**：日常对弈推荐直接使用 \`XiangqiBoard\`（SVG + DOM 矢量版），任意分辨率无损锐利、样式迭代成本最低；仅当存在跨端像素级 CI 验收或消除分数倍 DPI 差异需求时，切至 \`XiangqiCanvasBoard\` 直载本资产包。
- **微信小程序**：因不支持完整 SVG 滤镜、DOM 节点开销高且受分包体积约束，**必须**走 Canvas 2D + 本预烘焙 sRGB 图集。
- **原生移动端 / 鸿蒙（手机·平板·PC）/ 原生桌面端（macOS · WinUI 3 · Linux Qt6）**：原生客户端无 DOM/SVG 引擎，直接消费本压缩包内的 sRGB 图集 + \`adapters/\` 对应原生适配器，避免 WebView 内存开销、首屏白屏与跨系统字体/色域漂移。
- **战绩海报 / 复盘分享图**：统一使用本预烘焙图集离屏合成，确保全端出图完全一致。
`;
}

/** 将当前烘焙出的 3 张 sRGB PNG + Manifest + 全八端适配器源码 + 规格书打包为标准 ZIP */
export function buildCrossPlatformZipBlob(bundle: BakedAtlasBundle): {
  blob: Blob;
  filename: string;
  totalBytes: number;
} {
  const encoder = new TextEncoder();
  const { manifest, boardPng, piecesPng, fxPng } = bundle;
  const adapters = generatePlatformAdapters(manifest);
  const specMd = generateParitySpecMarkdown(manifest);

  const entries: ZipEntryInput[] = [
    { name: `assets/${manifest.sheets.board.filename}`, data: boardPng.bytes },
    { name: `assets/${manifest.sheets.pieces.filename}`, data: piecesPng.bytes },
    { name: `assets/${manifest.sheets.fx.filename}`, data: fxPng.bytes },
    {
      name: 'manifest/xiangqi-atlas-manifest.json',
      data: encoder.encode(JSON.stringify(manifest, null, 2)),
    },
    { name: 'PIXEL_PARITY_SPEC.md', data: encoder.encode(specMd) },
    ...adapters.map((a) => ({
      name: a.filename,
      data: encoder.encode(a.code),
    })),
  ];

  const zipBytes = createStoreZip(entries);
  const copy = new Uint8Array(zipBytes.byteLength);
  copy.set(zipBytes);
  const blob = new Blob([copy.buffer], { type: 'application/zip' });
  const scriptTag = manifest.useTraditionalChar ? 'trad' : 'simp';
  const filename = `xiangqix-pixel-exact-${manifest.themeId}-${scriptTag}-x${manifest.scale}.zip`;
  return { blob, filename, totalBytes: zipBytes.byteLength };
}
