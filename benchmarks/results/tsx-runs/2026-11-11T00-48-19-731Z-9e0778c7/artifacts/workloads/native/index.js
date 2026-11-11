"use strict";Page({onLoad(){this.setData({rows:Array.from({length:__bench.count},(e,o)=>({id:o,value:o}))}),__bench.update=e=>this.setData({[`rows[${Math.floor(__bench.count/2)}].value`]:e})}});
