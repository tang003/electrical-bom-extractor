// Keep the current project, review edits and scroll position alive while printing.
(() => {
  document.addEventListener('click', event => {
    const link = event.target.closest('a[data-cad-print]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
        event.metaKey || event.shiftKey || event.altKey) return;
    if (link.origin !== location.origin || !['/cad-print', '/cad-print/local'].includes(link.pathname)) return;
    event.preventDefault();

    const panel = document.createElement('dialog');
    panel.id = 'cad-print-panel';
    panel.setAttribute('aria-label', '图纸批印');
    panel.style.cssText = 'width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;border-radius:0;overflow:hidden';
    const frame = document.createElement('iframe');
    frame.title = '图纸批印';
    frame.style.cssText = 'display:block;width:100%;height:100%;border:0';
    frame.src = link.href;
    frame.onload = () => {
      if (frame.contentWindow.location.pathname === '/login') {
        panel.close();
        location.href = '/login';
      }
    };
    panel.addEventListener('close', () => panel.remove(), {once: true});
    panel.append(frame);
    document.body.append(panel);
    panel.showModal();
  });
})();
