/** 插图、改图弹窗统一使用陈述式标题；正文和跳转 URL 不经过此处理。 */
export function normalizeTaskDialogTitle(title: string): string {
  return title.trim().replace(/[?？\s]+$/u, '')
}
