// Keep props identity beside native query identity: sorting by the returned
// dataset alone can hide a query aimed at another component's native node.
export function rowWitness(host) {
  const props = host.properties;
  const identity = { expectedId: (props.row ?? props.meta ?? props.hot)?.id,
    nativeId: host.__wxExparserNodeId__ };
  return new Promise(resolve => host.createSelectorQuery()
    .select('.window-row').fields({ dataset: true, size: true })
    .select('.window-high').fields({ dataset: true, size: true })
    .select('.window-low').fields({ dataset: true, size: true })
    .exec(([row, high, low]) => resolve({ row, high, low, identity })));
}
