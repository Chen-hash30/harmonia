/* 启动保护：脚本缺失或报错时显示原因，而不是一片空白 */
(function () {
  var errors = [];
  var parsing = true;   // 只收集脚本加载与执行阶段的错误；之后的运行时错误只写入日志，不遮挡界面
  document.addEventListener('DOMContentLoaded', function () { parsing = false; });
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'SCRIPT') { errors.push('脚本文件缺失：' + (t.getAttribute('src') || '')); return; }
    if (parsing) errors.push((e.error && e.error.stack) || e.message);
  }, true);
  window.addEventListener('load', function () {
    var need = ['Theory', 'Instruments', 'Samples', 'AudioEngine', 'MidiIO', 'Analyzer', 'AI', 'Enhance', 'LiveFX', 'PianoRoll', 'Arrange', 'ScoreView', 'App'];
    var miss = need.filter(function (k) { return !window[k]; });
    if (!miss.length && !errors.length) return;
    var box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;z-index:2000;background:#161618;color:#f2f2f4;font:13px/1.6 "Microsoft YaHei UI",sans-serif;padding:40px;overflow:auto';
    box.innerHTML = '<h2 style="margin-bottom:10px">Harmonia 界面加载失败</h2><p style="color:#a3a3ab;margin-bottom:14px">通常是更新补丁时漏掉了文件。请重新解压完整源码包，或把下面的内容截图发给开发者。</p><pre style="white-space:pre-wrap;background:#1f1f22;padding:14px;border-radius:8px;border:1px solid rgba(255,255,255,.1)"></pre>';
    box.querySelector('pre').textContent = (miss.length ? '未加载的模块：' + miss.join(', ') + '\n\n' : '') + errors.join('\n\n');
    document.body.appendChild(box);
    if (window.native && window.native.logError) window.native.logError('界面加载失败：' + box.querySelector('pre').textContent);
  });
})();
