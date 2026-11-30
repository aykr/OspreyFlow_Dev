# A report for Sigma.js, for the owner to send (WS4b-speed, D282 Q2)

Not sent. The text below is written to be pasted as an issue on Sigma.js's own tracker; it names no client and no
project data (the figures are from a synthetic 50,000-node, 250,000-edge graph). The owner sends it, or not.

---

**Title:** v4: a reducer forces `"graph-state"` dependency; let the caller declare it

**Version:** `sigma` 4.0.6 (with `@sigma/node-image` 4, `@sigma/node-border` 4), Chromium.

**What happens.** When a renderer is given a `nodeReducer` or an `edgeReducer`, the constructor sets the style
analysis's dependency to `"graph-state"` whatever the reducer reads:

```js
// Reducers are opaque functions that receive state, so force "graph-state".
var nodeStyleAnalysis = analyzeStyleDeclaration(_this.stylesDeclaration.nodes);
if (_this.nodeReducer) nodeStyleAnalysis.dependency = "graph-state";
_this.edgeStyleAnalysis = analyzeStyleDeclaration(_this.stylesDeclaration.edges);
if (_this.edgeReducer) _this.edgeStyleAnalysis.dependency = "graph-state";
```

`refreshState` then re-runs both reducers over every node and every edge whenever any graph-level state changes
(`needFullNodeRefresh = graphStateChanged && dependency === "graph-state"`), and the graph-level state changes often
during ordinary interaction: `isZooming` at each wheel zoom animation's start and end (`bindCameraHandlers`'
`animationStart`/`animationEnd`), `isPanning` at a pan's start and end, `hasHovered` when the pointer enters or leaves
an item. So each wheel notch costs two full passes of both reducers.

**What it costs.** On a 50,000-node, 250,000-edge graph whose reducers read nothing from Sigma's graph-level state
(they read the application's own selection and the camera, and the application refreshes when either changes), a
sustained wheel sweep re-ran the edge reducer 750,000 times in two frames: three full passes, of which only one was
asked for by the application (the zoom crossing a level of detail it draws differently). With the dependency set to
`"item-state"` after construction (through the private fields), the same sweep re-ran it 250,000 times: the one pass
asked for. In time, measured in headless Chromium with software WebGL (SwiftShader), one run each, so indicative only:
about 10.7 s a frame before and 3.1 s after on a quiet machine; 11.2 s and 3.6 s in a second pair under different
background load.

A reducer that reads graph-level state needs the full pass; a reducer that does not pays for it on every graph-state
change, and has no way to say so. The same holds for a style value given as a function (`classifyValue`'s
`isValueFunction` → `"graph-state"`): a label colour that is a function of the application's theme, not of Sigma's
state, makes the whole declaration `"graph-state"`.

**What is asked.** An option by which the caller declares what its reducers (and function-valued styles) depend on,
for instance:

```js
new Sigma(graph, container, {
  nodeReducer, edgeReducer,
  reducerDependency: "item-state", // or "static", or "graph-state" (today's behaviour, and the default)
});
```

or per kind (`nodeReducerDependency`, `edgeReducerDependency`). The default stays `"graph-state"`, so no existing
application changes. An application that declares less than its reducers read would see stale items until its next
refresh, which is the contract it opts into.

**One detail of the same choice.** Under `"graph-state"`, adding or dropping an edge marks its two endpoints dirty
(`markNodesDirty`, "only graph-state styles and reducers can read the graph topology"); under `"item-state"` it does
not. A reducer that reads a node's degree, as many do, needs that marking without needing a full pass at every hover
or zoom. So topology and graph-level state are two separate dependencies, and an option that declares them apart
(for instance `{ graphState: false, topology: true }`) would serve the common case exactly.

**How we work around it now.** After construction we set the two private fields
(`sigma.internals.nodeStyleAnalysis.dependency` and `sigma.edgeStyleAnalysis.dependency`) to `"item-state"`, refresh
every node and edge ourselves once when the camera stops (one pass a move, where Sigma ran two), and rely on our own
refreshes after a graph change for a node's degree (every edge we add or drop comes with one); a test fails if the
private fields move. We would rather not depend on Sigma's internals.
