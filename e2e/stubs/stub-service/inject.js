// A plugin with an optional service that is down (its health check answers 503).
window.__immichPluginLoader.registerPlugin({
  name: 'stub-service',
  apiVersion: 1,
  viewerButtons: [{ id: 'svc', label: 'Stub service', icon: 'M3,3H21V21H3Z', order: 20, href: () => '/stub-service/' }],
  selectionButtons: [{ id: 'svc-sel', label: 'Stub service selection', icon: 'M3,3H21V21H3Z', order: 20, onClick: () => {} }],
});
