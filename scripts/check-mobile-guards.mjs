#!/usr/bin/env node
/**
 * 象棋X 移动端静态防回归守卫（12 项硬规则）：
 * 1. 禁止微信小程序 WXSS 不兼容的 Tailwind divide-x / divide-y 类名；
 * 2. 禁止低于 12px 的微小字号（text-[8px] ~ text-[11.9px]）；
 * 3. 禁止在弹层/抽屉中硬编码 z-50 / z-[60] / z-[70]（须使用 --xq-z-* 语义令牌）；
 * 4. 禁止使用 transition-all（须使用定向过渡 transition-[width]/transition-colors/transition-transform）；
 * 5. 禁止引用未在 app.css / styles/*.css 中定义的 --xq-* CSS 变量；
 * 6. 禁止组件层调用 window.confirm / window.alert（微信小程序不兼容）；
 * 7. 禁止对自定义 xq-* 类名拼接 Tailwind 透明度修饰符（如 xq-border/60，暗色模式会回退刺眼亮线）；
 * 8. 禁止使用微信小程序 WXSS 不兼容的 Tailwind space-x / space-y 类名（须改用 flex + gap）。
 * 9. 禁止从 lucide-react 导入未在 lucideWeappShim.tsx 中导出或缺少 ICON_NODES 定义的图标。
 * 10. 禁止直接在 <form> 标签上使用 flex / grid / gap-*（微信小程序原生 <form> 不生效 flex/gap，须在内部包一层 <div>）；
 * 11. 禁止在共享样式中使用 :has() 选择器（微信小程序 WXSS 解析失败会引发白屏）；
 * 12. 禁止在 DeleteAccountModal / DeviceLimitPanel 中仅用 weapp 判断隐藏会员/Pro 文案而遗漏原生 App（isNativeApp）。
 */
import fs from 'node:fs';
import path from 'node:path';

const APP_SRC = path.resolve(process.cwd(), 'packages/app/src');
const APP_CSS = path.join(APP_SRC, 'app.css');
const violations = [];

const RUNTIME_VARS = new Set([
  '--xq-status-bar-top',
  '--xq-safe-bottom',
  '--xq-safe-v',
  '--xq-chrome-v',
  '--xq-capsule-right-inset',
]);

const definedCssVars = new Set(RUNTIME_VARS);
function collectCssVars(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectCssVars(full);
    } else if (entry.isFile() && entry.name.endsWith('.css')) {
      const cssContent = fs.readFileSync(full, 'utf8');
      for (const m of cssContent.matchAll(/(--xq-[a-zA-Z0-9-]+)\s*:/g)) {
        definedCssVars.add(m[1]);
      }
    }
  }
}
collectCssVars(APP_SRC);

const RULES = [
  {
    name: 'wxss-no-divide',
    regex: /\bdivide-[xy](?:-\d+)?\b/,
    message: '禁止使用 divide-x/y（微信小程序 WXSS 不支持相邻兄弟通配选择器），请改用显式 border-t / border-l',
  },
  {
    name: 'min-font-12px',
    regex: /\btext-\[(?:[0-9]|10|11)(?:\.\d+)?px\]/,
    message: '字号低于 12px 底线，请至少使用 text-xs（12px）',
  },
  {
    name: 'tokenized-overlay-zindex',
    regex: /\b(?:z-50|z-\[60\]|z-\[70\])\b/,
    message: '请使用 --xq-z-drawer / --xq-z-sheet / --xq-z-dialog 语义层级令牌替代硬编码 z-index',
  },
  {
    name: 'no-transition-all',
    regex: /\btransition-all\b/,
    message: '禁止使用 transition-all，请改用定向过渡属性（如 transition-[width] / transition-colors / transition-transform）',
  },
  {
    name: 'no-native-browser-dialogs',
    regex: /\bwindow\.(?:confirm|alert)\s*\(/,
    message: '禁止在移动端代码中使用 window.confirm / window.alert（微信小程序不支持），请改用 BottomSheetModal 或 Toast',
  },
  {
    name: 'no-xq-class-opacity-modifier',
    regex: /\bxq-(?:border|surface|bg|text|card)[a-z0-9-]*\/\d+\b/,
    message: '禁止对自定义 xq-* 类名拼接 /透明度 修饰符（Tailwind 无法编译，暗色模式会回退默认亮色），请直接使用语义类或 CSS 变量',
  },
  {
    name: 'wxss-no-space-xy',
    regex: /\bspace-[xy]-(?:\d+(?:\.\d+)?|\[[^\]]+\])\b/,
    message: '禁止使用 space-x/y（微信小程序 WXSS 不支持相邻兄弟选择器导致间距失效），请改用 flex flex-col gap-* 或 flex gap-*',
  },
];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.isFile() && /\.(tsx|ts|css)$/.test(entry.name)) {
      const rel = path.relative(process.cwd(), full);
      const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
      lines.forEach((line, idx) => {
        for (const rule of RULES) {
          if (rule.regex.test(line)) {
            violations.push(`${rel}:${idx + 1} [${rule.name}] ${rule.message}`);
          }
        }
        for (const m of line.matchAll(/var\((--xq-[a-zA-Z0-9-]+)/g)) {
          if (!definedCssVars.has(m[1])) {
            violations.push(
              `${rel}:${idx + 1} [defined-xq-css-vars] 引用了未在 app.css / styles/*.css 定义的变量 ${m[1]}`
            );
          }
        }
      });
    }
  }
}

walk(APP_SRC);

// 规则 9：weapp-lucide-shim-coverage
const LUCIDE_SHIM = path.join(APP_SRC, 'components/icons/lucideWeappShim.tsx');
if (fs.existsSync(LUCIDE_SHIM)) {
  const shimContent = fs.readFileSync(LUCIDE_SHIM, 'utf8');
  const shimExports = new Set();
  for (const m of shimContent.matchAll(/export\s+const\s+([A-Za-z0-9_]+)\s*=/g)) {
    shimExports.add(m[1]);
  }
  const shimNodes = new Set();
  const nodesBlockMatch = shimContent.match(/const\s+ICON_NODES[^=]*=\s*\{([\s\S]*?)\n\};/);
  if (nodesBlockMatch) {
    for (const m of nodesBlockMatch[1].matchAll(/^\s*"([A-Za-z0-9_]+)"\s*:/gm)) {
      shimNodes.add(m[1]);
    }
  }

  function walkLucideImports(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walkLucideImports(full);
      } else if (entry.isFile() && /\.(tsx|ts)$/.test(entry.name) && full !== LUCIDE_SHIM) {
        const content = fs.readFileSync(full, 'utf8');
        const rel = path.relative(process.cwd(), full);
        for (const m of content.matchAll(/import\s+(?!type\s)\{([^}]+)\}\s*from\s*['"]lucide-react['"]/g)) {
          const lineNo = content.slice(0, m.index).split(/\r?\n/).length;
          const items = m[1].split(',').map((s) => s.trim()).filter(Boolean);
          for (const rawItem of items) {
            if (/^type\s+/.test(rawItem)) continue;
            const iconName = rawItem.split(/\s+as\s+/)[0].trim();
            if (!iconName) continue;
            if (!shimExports.has(iconName)) {
              violations.push(
                `${rel}:${lineNo} [weapp-lucide-shim-coverage] 图标 ${iconName} 未在 lucideWeappShim.tsx 中导出（会导致 build:weapp 报错）`
              );
            } else if (shimNodes.size > 0 && !shimNodes.has(iconName)) {
              violations.push(
                `${rel}:${lineNo} [weapp-lucide-shim-coverage] 图标 ${iconName} 已导出但缺少 ICON_NODES 定义（小程序会渲染为空白）`
              );
            }
          }
        }
      }
    }
  }
  walkLucideImports(APP_SRC);
}

// 规则 10：weapp-no-flex-on-form
function walkFormTags(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFormTags(full);
    } else if (entry.isFile() && /\.tsx$/.test(entry.name)) {
      const content = fs.readFileSync(full, 'utf8');
      const rel = path.relative(process.cwd(), full);
      for (const m of content.matchAll(/<form\b(?:=>|"[^"]*"|'[^']*'|[^>"'])*>/g)) {
        const tag = m[0];
        const classMatch = tag.match(/className\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*`([^`]*)`\s*\})/);
        const cls = classMatch ? (classMatch[1] || classMatch[2] || classMatch[3] || '') : '';
        if (/\b(?:flex|grid|gap-)\b/.test(cls)) {
          const lineNo = content.slice(0, m.index).split(/\r?\n/).length;
          violations.push(
            `${rel}:${lineNo} [weapp-no-flex-on-form] 禁止直接在 <form> 上使用 flex/grid/gap-*（微信小程序原生 <form> 不生效），请在 <form> 内部包一层 <div>`
          );
        }
      }
    }
  }
}
walkFormTags(APP_SRC);

// 规则 11：weapp-no-has-selector（微信小程序基础库 WXSS 解析器不支持 :has()，会导致 app.wxss 解析失败白屏）
function walkStylesForWeappUnsupportedSelectors(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkStylesForWeappUnsupportedSelectors(full);
    } else if (entry.isFile() && /\.css$/.test(entry.name)) {
      const content = fs.readFileSync(full, 'utf8');
      const stripped = content.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
      const rel = path.relative(process.cwd(), full);
      for (const m of stripped.matchAll(/:has\s*\(/g)) {
        const lineNo = stripped.slice(0, m.index).split(/\r?\n/).length;
        violations.push(
          `${rel}:${lineNo} [weapp-no-has-selector] 禁止在共享样式中使用 :has() 选择器（微信小程序 WXSS 解析失败会引发白屏）`
        );
      }
    }
  }
}
walkStylesForWeappUnsupportedSelectors(path.join(APP_SRC, 'styles'));

// 规则 12：native-store-compliance（原生 iOS/Android/鸿蒙审核与微信小程序共用无站外会员/Pro 引导约束）
const NATIVE_STORE_GUARD_FILES = [
  'components/DeleteAccountModal.tsx',
  'components/DeviceLimitPanel.tsx',
];
for (const relSub of NATIVE_STORE_GUARD_FILES) {
  const full = path.join(APP_SRC, relSub);
  if (!fs.existsSync(full)) continue;
  const content = fs.readFileSync(full, 'utf8');
  const rel = path.relative(process.cwd(), full);
  const lines = content.split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (line.includes("process.env.TARO_ENV === 'weapp'") && !line.includes('isNativeApp')) {
      violations.push(
        `${rel}:${idx + 1} [native-store-compliance] 仅对 weapp 隐藏会员/Pro 提示而遗漏原生 App，请补充 || detectPlatformEnvironment().isNativeApp`
      );
    }
  });
}

if (violations.length > 0) {
  console.error(`\n[guard:mobile] 检测到 ${violations.length} 处移动端规范违规：\n`);
  for (const v of violations) {
    console.error(`  - ${v}`);
  }
  console.error('');
  process.exit(1);
}

console.log('[guard:mobile] 静态防回归检查全部通过 (0 violations)');
