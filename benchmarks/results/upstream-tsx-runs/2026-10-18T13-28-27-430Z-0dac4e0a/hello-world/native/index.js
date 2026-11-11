var queueMicrotask=typeof queueMicrotask==="function"?queueMicrotask:fn=>Promise.resolve().then(fn);
Page({data:{message:"Hello World"}});
