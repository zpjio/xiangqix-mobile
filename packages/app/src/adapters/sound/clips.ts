/** 仅返回将军/绝杀提示音（与 craft-pro 一致）；完整着法唱谱已移除。 */
export function notationToAudioClips(
  _notation: string,
  opts: { isCapture?: boolean; isCheck?: boolean; isMate?: boolean } = {}
): string[] {
  if (opts.isMate) return ['juesha'];
  if (opts.isCheck) return ['jiangjun'];
  return [];
}
