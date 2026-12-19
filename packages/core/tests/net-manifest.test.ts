import { describe, expect, it } from 'vitest';
import {
  isOfficialOssDirectHost,
  NNUE_DEEP_NET_MANIFEST,
  NNUE_NET_MANIFEST,
  resolveNnueUrl,
  rewriteToProxy,
} from '../src/engine/netManifest';

describe('nnue net manifest proxy resolution', () => {
  it('pins both tiers to the internal download proxy', () => {
    for (const manifest of [NNUE_NET_MANIFEST, NNUE_DEEP_NET_MANIFEST]) {
      expect(manifest.url.startsWith('https://api.xiangqix.com/v1/download/xqnn/')).toBe(true);
      expect(isOfficialOssDirectHost(manifest.url)).toBe(false);
    }
  });

  it('rewrites official OSS hosts and preserves proxy/CDN URLs', () => {
    expect(isOfficialOssDirectHost('https://dl.xiangqix.com/xqnn/v7/a.xqnn')).toBe(true);
    expect(isOfficialOssDirectHost('https://www.xiangqix.com/dl/a.dmg')).toBe(true);
    expect(isOfficialOssDirectHost('https://bucket.oss-cn-beijing.aliyuncs.com/a.xqnn')).toBe(true);
    expect(isOfficialOssDirectHost('https://api.xiangqix.com/v1/download/xqnn/a.xqnn')).toBe(false);
    expect(isOfficialOssDirectHost('https://dashscope.aliyuncs.com/compatible-mode/v1')).toBe(false);

    expect(rewriteToProxy('https://dl.xiangqix.com/xqnn/v7/a.xqnn')).toBe(
      'https://api.xiangqix.com/v1/download/xqnn/v7/a.xqnn'
    );
    expect(rewriteToProxy('https://cdn.xiangqix.com/xqnn/v7/a.xqnn?auth_key=x')).toBe(
      'https://cdn.xiangqix.com/xqnn/v7/a.xqnn?auth_key=x'
    );
    expect(rewriteToProxy('https://www.xiangqix.com/assets/../secret')).toBeNull();
  });

  it('never returns a direct OSS URL from env override', () => {
    expect(resolveNnueUrl(undefined)).toBe(NNUE_NET_MANIFEST.url);
    expect(resolveNnueUrl('https://dl.xiangqix.com/xqnn/v7_0/xiangqix_v7_0.xqnn')).toBe(
      'https://api.xiangqix.com/v1/download/xqnn/v7_0/xiangqix_v7_0.xqnn'
    );
    expect(resolveNnueUrl('http://dl.xiangqix.com/xqnn/a.xqnn')).toBe(NNUE_NET_MANIFEST.url);
    expect(resolveNnueUrl('https://mirror.example.com/a.xqnn')).toBe('https://mirror.example.com/a.xqnn');
  });
});
