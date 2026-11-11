// Modal display is outside the measurement. The common constructor proxy owns timing.
export function getTimeWithModal() {}
export function getReadyTimeWithModal() {}
export function getCurrentPageContext() { return getCurrentPages().slice(-1)[0]; }
export function setReadyStart() { getApp().__standard.readyStart = Date.now(); }
