# 点滴：今日清单界面

## Overview

范围仅为 `examples/tsx-tasks/`。沿用[计数器示例](../tsx/DESIGN.md)的纸色、墨绿与中文衬线标题；本页服务输入和完成一件小事。

## Colors

背景 #f4f3eb、正文 #203c35、操作 #17614f、辅助文字 #65756b、边框 #d9dfd2、卡片 #fcfcf6。变量位于 `src/app.wxss`，背景保留浅绿径向渐变。

## Typography

标题 Songti SC / STSong；正文 PingFang SC / Hiragino Sans GB；英文标记 Georgia。使用设备字体回退，实际字号以 WXSS 为准。

## Layout

单列排列品牌、标题、完成统计、输入框与添加按钮、工具栏、任务列表、说明。左右留白 36rpx；列表自然滚动，底部保留 safe-area。

## Elevation & Depth

使用细边框与留白区分任务，不叠加浮层或大阴影。

## Shapes

任务卡片与输入框用圆角；完成操作为圆形，删除与排序为次要文本按钮。

## Components

- 输入：与添加按钮同行，空白内容禁用添加，确认键同样添加。
- 任务：圆圈切换、标题与本地次数、删除；已完成标题有删除线。
- 工具栏：倒序、清空、收起，文案说明收起会重置本地次数。
- 空态：清空和收起各自显示直接、简短的说明。

## Do's and Don'ts

保持任务标题与操作可见，沿用页面 WXSS，无 DOM 样式运行时。不要向界面暴露 bridge、owner 或内部补丁路径。
