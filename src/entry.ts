const query = new URLSearchParams(location.search);
const classic = query.has('stage') || query.has('algo') || query.has('arena') || query.has('landscape');
if (classic) {
  void import('./main');
} else {
  void import('./field/lab');
}
