// A working plugin: two viewer buttons (orders 10 and 30) and a selection button (order 10).
window.__immichPluginLoader.registerPlugin({
  name: 'stub-good',
  apiVersion: 1,
  viewerButtons: [
    { id: 'first', label: 'Stub first', icon: 'M3,3H21V21H3Z', order: 10, href: (r) => '/stub-good/?asset=' + r.assetId },
    { id: 'second', label: 'Stub second', icon: 'M3,3H21V21H3Z', order: 30, visible: async () => true, href: async (r) => '/stub-good/?second=' + r.assetId },
  ],
  selectionButtons: [
    { id: 'sel', label: 'Stub selection', icon: 'M3,3H21V21H3Z', order: 10, onClick: (sel, ctx) => location.assign('/stub-good/?ids=' + sel.ids.join(',') + '&expected=' + sel.expected + '&page=' + ctx.page) },
  ],
});
