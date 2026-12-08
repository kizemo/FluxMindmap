(() => {
  const q = s => document.querySelector(s);
  const box = el => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return [+b.left.toFixed(1), +b.top.toFixed(1), +b.width.toFixed(1), +b.height.toFixed(1)];
  };
  const off = el => (el ? [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight] : null);
  const cs = el => (el ? getComputedStyle(el) : null);
  const el = document.getElementById('map');
  const cont = q('.map-container');
  const canvas = q('.map-canvas');
  const nodes = q('.me-nodes');
  const root = q('.me-root');
  const ccs = cs(cont);
  const ncs = cs(nodes);
  return JSON.stringify({
    inner: [innerWidth, innerHeight],
    dpr: devicePixelRatio,
    screen: [screen.width, screen.height],
    outer: [outerWidth, outerHeight],
    docEl: [document.documentElement.clientWidth, document.documentElement.clientHeight],
    elBox: box(el),
    elOff: off(el),
    contBox: box(cont),
    contOff: off(cont),
    contPos: ccs ? ccs.position : null,
    contPad: ccs ? ccs.padding : null,
    contOverflow: ccs ? ccs.overflow : null,
    canvasBox: box(canvas),
    canvasOff: off(canvas),
    canvasTransform: canvas ? canvas.style.transform : null,
    canvasOrigin: canvas ? canvas.style.transformOrigin : null,
    canvasPos: cs(canvas) ? cs(canvas).position : null,
    canvasParent: canvas && canvas.parentElement ? canvas.parentElement.className : null,
    nodesBox: box(nodes),
    nodesOff: off(nodes),
    nodesPad: ncs ? ncs.padding : null,
    rootBox: box(root),
    rootOff: off(root),
    rootParent: root && root.offsetParent ? root.offsetParent.className : null,
    rootGP: root && root.offsetParent && root.offsetParent.offsetParent ? root.offsetParent.offsetParent.className : null,
    contParent: cont && cont.parentElement ? cont.parentElement.id || cont.parentElement.className : null,
  });
})()
