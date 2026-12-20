import Taro from '@tarojs/taro';
import { reportWeappSubscriptions } from './backendApi';

export type WeappSubscribeScene = 'daily_train' | 'challenge' | 'account';

const SCENE_TEMPLATE_IDS: Record<WeappSubscribeScene, string> = {
  daily_train: (process.env.TARO_APP_WX_TMPL_DAILY_TRAIN || '').trim(),
  challenge: (process.env.TARO_APP_WX_TMPL_CHALLENGE || '').trim(),
  account: (process.env.TARO_APP_WX_TMPL_ACCOUNT || '').trim(),
};

export function getConfiguredWeappSubscribeScenes(): WeappSubscribeScene[] {
  return (Object.keys(SCENE_TEMPLATE_IDS) as WeappSubscribeScene[]).filter(
    (scene) => SCENE_TEMPLATE_IDS[scene].length > 0
  );
}

export function hasConfiguredWeappSubscribeTemplates(): boolean {
  return process.env.TARO_ENV === 'weapp' && getConfiguredWeappSubscribeScenes().length > 0;
}

export function isWeappSubscribeSceneConfigured(scene: WeappSubscribeScene): boolean {
  return process.env.TARO_ENV === 'weapp' && SCENE_TEMPLATE_IDS[scene].length > 0;
}

export interface WeappSubscribeResult {
  ok: boolean;
  acceptedScenes: WeappSubscribeScene[];
  message: string;
}

/**
 * 微信小程序一次性订阅消息授权（须在用户点击事件内触发）。
 * 同意后自动上报至服务端记录可下发次数；未配置模板 ID 时安全降级。
 */
export async function requestWeappSubscribe(
  scenes: WeappSubscribeScene[]
): Promise<WeappSubscribeResult> {
  if (process.env.TARO_ENV !== 'weapp' || typeof Taro.requestSubscribeMessage !== 'function') {
    return { ok: false, acceptedScenes: [], message: '当前环境不支持微信订阅消息' };
  }

  const pairs = scenes
    .map((scene) => ({ scene, templateId: SCENE_TEMPLATE_IDS[scene] }))
    .filter((item) => item.templateId.length > 0);
  if (pairs.length === 0) {
    return { ok: false, acceptedScenes: [], message: '暂未配置微信订阅消息模板' };
  }

  const tmplIds = Array.from(new Set(pairs.map((p) => p.templateId))).slice(0, 3);
  try {
    const res = (await Taro.requestSubscribeMessage({ tmplIds })) as Record<string, string>;
    const accepted = pairs.filter((p) => res?.[p.templateId] === 'accept');
    if (accepted.length === 0) {
      return {
        ok: false,
        acceptedScenes: [],
        message: '未开启微信服务提醒，可随时在此重新订阅',
      };
    }
    void reportWeappSubscriptions(accepted);
    return {
      ok: true,
      acceptedScenes: accepted.map((a) => a.scene),
      message: '已开启微信提醒（将通过微信「服务通知」发送）',
    };
  } catch {
    return {
      ok: false,
      acceptedScenes: [],
      message: '订阅授权未完成，请稍后重试',
    };
  }
}
