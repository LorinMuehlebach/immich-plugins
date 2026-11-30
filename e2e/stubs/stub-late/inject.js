// Started after the loader: must show up within 70 s without restarting the loader.
window.__immichPluginLoader.registerPlugin({
  name: 'stub-late',
  apiVersion: 1,
  viewerButtons: [{ id: 'late', label: 'Stub late', icon: 'M3,3H21V21H3Z', order: 40, href: () => '/stub-late/' }],
});
