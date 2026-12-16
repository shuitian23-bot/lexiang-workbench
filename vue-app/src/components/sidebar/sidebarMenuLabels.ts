export function sidebarMenuLabel(label: string): string {
  const characters = Array.from(label)
  return characters.length > 6 ? characters.slice(0, 5).join('') + '…' : label
}

export function sidebarMenuTooltip(label: string): string | undefined {
  return sidebarMenuLabel(label) === label ? undefined : label
}
