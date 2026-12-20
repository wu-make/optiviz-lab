const query = new URLSearchParams(location.search);
const classic = query.has('stage') || query.has('algo') || query.has('arena') || query.has('landscape');
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}
if (classic) {
  void import('./main');
} else {
  void import('./field/lab');
}
