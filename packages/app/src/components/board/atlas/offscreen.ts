import Taro from '@tarojs/taro';

/** Offscreen Canvas 2D host — works on H5 DOM and weapp type=2d. */
export function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
  if (process.env.TARO_ENV === 'weapp' || typeof document === 'undefined') {
    return Taro.createOffscreenCanvas({ type: '2d', width, height }) as unknown as HTMLCanvasElement;
  }
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}
