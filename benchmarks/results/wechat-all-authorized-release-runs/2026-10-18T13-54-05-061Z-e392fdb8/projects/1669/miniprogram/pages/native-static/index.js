var queueMicrotask=typeof queueMicrotask==="function"?queueMicrotask:fn=>Promise.resolve().then(fn);
function e(){getApp().__standard.readyStart=Date.now()}Page({onReady(){},reLaunch(){e(),wx.reLaunch({url:"/pages/native-static/index"})},reLaunch2(){e(),wx.reLaunch({url:"/pages/native/index"})}});
