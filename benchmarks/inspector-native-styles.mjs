export function installInspectorNativeStyles(target, now = () => performance.now()) {
  const styleOwner = target, propertyOwner = target.CSSStyleDeclaration?.prototype;
  const styleDescriptor = Object.getOwnPropertyDescriptor(styleOwner, 'getComputedStyle'),
    propertyDescriptor = propertyOwner && Object.getOwnPropertyDescriptor(propertyOwner, 'getPropertyValue');
  if (![styleDescriptor, propertyDescriptor].every(value => value?.configurable && typeof value.value === 'function')) throw Error('Unsupported native style methods');
  const originalStyle = styleDescriptor.value, originalProperty = propertyDescriptor.value, styles = new WeakMap();
  let active = true, depth = 0;
  const counts = { styleCalls: 0, propertyCalls: 0, otherStyleCalls: 0, otherPropertyCalls: 0, errors: 0, styleMs: 0, propertyMs: 0, pseudos: {}, properties: {} };
  const bucket = (map, key) => map[key] ??= { calls: 0, ms: 0 };
  const styleWrapper = function (...args) {
    if (!active) throw Error('Released style wrapper');
    const pseudo = typeof args[1] === 'string' && /^::[a-z-]+$/.test(args[1]) ? args[1] : null;
    if (!pseudo) { counts.otherStyleCalls++; return originalStyle.apply(this, args); }
    const entry = bucket(counts.pseudos, pseudo), started = now(); counts.styleCalls++; entry.calls++; depth++;
    try { const value = originalStyle.apply(this, args); styles.set(value, pseudo); return value; }
    catch (error) { counts.errors++; throw error; }
    finally { const elapsed = now() - started; counts.styleMs += elapsed; entry.ms += elapsed; depth--; }
  };
  const propertyWrapper = function (...args) {
    if (!active) throw Error('Released style property wrapper');
    if (!styles.has(this)) { counts.otherPropertyCalls++; return originalProperty.apply(this, args); }
    const name = ['content', 'display', 'visibility'].includes(args[0]) ? args[0] : 'other';
    const entry = bucket(counts.properties, name), started = now(); counts.propertyCalls++; entry.calls++; depth++;
    try { return originalProperty.apply(this, args); }
    catch (error) { counts.errors++; throw error; }
    finally { const elapsed = now() - started; counts.propertyMs += elapsed; entry.ms += elapsed; depth--; }
  };
  Object.defineProperty(styleOwner, 'getComputedStyle', { ...styleDescriptor, value: styleWrapper });
  Object.defineProperty(propertyOwner, 'getPropertyValue', { ...propertyDescriptor, value: propertyWrapper });
  const state = () => ({ ...JSON.parse(JSON.stringify(counts)), owned: active && styleOwner.getComputedStyle === styleWrapper && propertyOwner.getPropertyValue === propertyWrapper });
  return {
    source: { getComputedStyle: String(originalStyle), getPropertyValue: String(originalProperty) }, state,
    restore() {
      if (!state().owned || depth || counts.errors) throw Error('Style restoration requires owned, successful synchronous work');
      Object.defineProperty(styleOwner, 'getComputedStyle', styleDescriptor); Object.defineProperty(propertyOwner, 'getPropertyValue', propertyDescriptor);
      active = false;
      if (styleOwner.getComputedStyle !== originalStyle || propertyOwner.getPropertyValue !== originalProperty) throw Error('Native style methods not restored');
      return { ...state(), restored: true };
    },
  };
}
