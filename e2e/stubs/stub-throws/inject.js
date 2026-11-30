// A plugin whose callbacks throw: only those buttons go missing.
window.__immichPluginLoader.registerPlugin({
  name: 'stub-throws',
  apiVersion: 1,
  viewerButtons: [
    { id: 'boom', label: 'Stub boom', icon: 'M3,3H21V21H3Z', order: 5, visible: () => { throw new Error('stub-throws: on purpose'); }, href: () => '/stub-throws/' },
    { id: 'fine', label: 'Stub fine', icon: 'M3,3H21V21H3Z', order: 25, href: () => '/stub-throws/' },
  ],
  selectionButtons: [
    { id: 'boom', label: 'Stub boom', icon: 'M3,3H21V21H3Z', order: 5, visible: () => Promise.reject(new Error('stub-throws: on purpose')), onClick: () => {} },
  ],
});
