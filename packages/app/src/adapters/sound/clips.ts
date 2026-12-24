/** 返回将军/绝杀/吃子提示音（与 App/H5 事件播报一致）；完整着法唱谱已移除。 */
export function notationToAudioClips(
  _notation: string,
  opts: { isCapture?: boolean; isCheck?: boolean; isMate?: boolean } = {}
): string[] {
  if (opts.isMate) return ['juesha'];
  if (opts.isCheck) return ['jiangjun'];
  if (opts.isCapture) return ['chizi'];
  return [];
}
