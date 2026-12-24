import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';

const DARK_BG = '#15110E';

export default class EntryAbility extends UIAbility {
  private mainWin: window.Window | null = null;

  onCreate(_want: Want, _launchParam: AbilityConstant.LaunchParam): void {}

  private syncAvoidAreas(win: window.Window): void {
    try {
      const sysArea = win.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM);
      const navArea = win.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR);
      const topPx = sysArea?.topRect?.height ?? 0;
      const bottomPx = Math.max(sysArea?.bottomRect?.height ?? 0, navArea?.bottomRect?.height ?? 0);
      AppStorage.setOrCreate<number>('statusBarTopPx', topPx);
      AppStorage.setOrCreate<number>('safeBottomPx', bottomPx);
    } catch {
      // 忽略不支持避让区读取的设备
    }
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err) => {
      if (err?.code) {
        return;
      }
      try {
        const win = windowStage.getMainWindowSync();
        this.mainWin = win;
        AppStorage.setOrCreate<window.Window>('mainWindow', win);
        win.setWindowBackgroundColor(DARK_BG);
        win.setWindowSystemBarProperties({
          statusBarColor: DARK_BG,
          statusBarContentColor: '#F5EFE6',
          navigationBarColor: DARK_BG,
          navigationBarContentColor: '#F5EFE6',
        });
        this.syncAvoidAreas(win);
        win.on('avoidAreaChange', () => {
          this.syncAvoidAreas(win);
        });
      } catch {
        // 忽略不支持系统栏自定义着色的设备
      }
    });
  }

  onWindowStageDestroy(): void {
    if (this.mainWin) {
      try {
        this.mainWin.off('avoidAreaChange');
      } catch {
        // ignore
      }
      this.mainWin = null;
    }
  }
}
