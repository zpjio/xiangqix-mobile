import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';

const DARK_BG = '#15110E';

export default class EntryAbility extends UIAbility {
  onCreate(_want: Want, _launchParam: AbilityConstant.LaunchParam): void {}

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err) => {
      if (err?.code) {
        return;
      }
      try {
        const win = windowStage.getMainWindowSync();
        win.setWindowBackgroundColor(DARK_BG);
        win.setWindowSystemBarProperties({
          statusBarColor: DARK_BG,
          statusBarContentColor: '#F5EFE6',
          navigationBarColor: DARK_BG,
          navigationBarContentColor: '#F5EFE6',
        });
      } catch {
        // 忽略不支持系统栏自定义着色的设备
      }
    });
  }
}
