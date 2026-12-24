export default function IndexPage() {
  if (process.env.TARO_ENV !== 'weapp') {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { H5WorkspaceSwitcher } = require('@/components/H5WorkspaceSwitcher') as typeof import('@/components/H5WorkspaceSwitcher');
    return <H5WorkspaceSwitcher />;
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { WeappChallengePage } = require('./WeappChallengePage') as typeof import('./WeappChallengePage');
  return <WeappChallengePage />;
}
