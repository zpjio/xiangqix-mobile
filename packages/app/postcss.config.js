module.exports = {
  plugins: {
    // app.css 通过 @import 拆分为 styles/*.css，必须在 tailwindcss 之前展开，
    // 否则被导入文件中的 @tailwind 指令不会被 Tailwind 处理（WXSS 会残留非法 @tailwind）。
    'postcss-import': {},
    tailwindcss: {},
    autoprefixer: {},
  },
};
