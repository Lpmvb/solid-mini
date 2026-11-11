var queueMicrotask=typeof queueMicrotask==="function"?queueMicrotask:fn=>Promise.resolve().then(fn);
Component({properties:{info:Object},data:{selected:!1},methods:{toggleSelect(){this.data.info.valid&&this.setData({selected:!this.data.selected})}}});
