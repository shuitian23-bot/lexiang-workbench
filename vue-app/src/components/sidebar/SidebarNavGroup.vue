<template>
  <div class="nav-group" :data-group="groupKey">
    <div
      class="nav-item"
      :class="{ active }"
      :data-tip="groupLabel"
      :aria-label="groupLabel"
      :data-tooltip="showLabels && visibleGroupLabel !== groupLabel ? groupLabel : undefined"
      data-tooltip-placement="right"
      role="button"
      tabindex="0"
      :aria-expanded="open ? 'true' : 'false'"
      @click="$emit('toggle', groupKey)"
      @keydown.enter.prevent="$emit('toggle', groupKey)"
      @keydown.space.prevent="$emit('toggle', groupKey)"
    >
      <span class="ni" v-html="group.icon"></span>
      <span class="nav-menu-label">{{ visibleGroupLabel }}</span>
      <span class="arrow" :class="{ open }">
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </span>
    </div>

    <div class="nav-sub" :class="{ open }">
      <template v-for="(entry, index) in navigationEntries" :key="entry.key">
        <template v-if="entry.section">
          <div
            v-if="open"
            class="nav-item nav-section-toggle"
            :class="{ active: entry.pages.some(item => item.pageId === currentPageId) }"
            role="button"
            tabindex="0"
            :aria-label="entry.section"
            :data-tooltip="sidebarMenuTooltip(entry.section)"
            data-tooltip-placement="right"
            :aria-expanded="openSections.has(entry.section) ? 'true' : 'false'"
            :aria-controls="`${groupKey}-section-${index}`"
            @click="toggleSection(entry.section)"
            @keydown.enter.prevent="toggleSection(entry.section)"
            @keydown.space.prevent="toggleSection(entry.section)"
          >
            <span class="nav-menu-label">{{ sidebarMenuLabel(entry.section) }}</span>
            <span class="arrow" :class="{ open: openSections.has(entry.section) }">
              <svg viewBox="0 0 24 24" fill="none">
                <path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </span>
          </div>
          <div
            v-if="open && openSections.has(entry.section)"
            :id="`${groupKey}-section-${index}`"
            class="nav-section-items"
          >
            <template v-for="(item, itemIndex) in entry.items" :key="item.key">
              <template v-if="item.subsection">
                <div
                  class="nav-item nav-section-toggle"
                  :class="{ active: item.pages.some(page => page.pageId === currentPageId) }"
                  role="button"
                  tabindex="0"
                  :aria-label="item.subsection"
                  :data-tooltip="sidebarMenuTooltip(item.subsection)"
                  data-tooltip-placement="right"
                  :aria-expanded="openSections.has(item.key) ? 'true' : 'false'"
                  :aria-controls="`${groupKey}-section-${index}-${itemIndex}`"
                  @click="toggleSection(item.key)"
                  @keydown.enter.prevent="toggleSection(item.key)"
                  @keydown.space.prevent="toggleSection(item.key)"
                >
                  <span class="nav-menu-label">{{ sidebarMenuLabel(item.subsection) }}</span>
                  <span class="arrow" :class="{ open: openSections.has(item.key) }">
                    <svg viewBox="0 0 24 24" fill="none">
                      <path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                  </span>
                </div>
                <div v-if="openSections.has(item.key)" :id="`${groupKey}-section-${index}-${itemIndex}`" class="nav-section-items">
                  <SidebarNavChild
                    v-for="{ page, pageId } in item.pages"
                    :key="pageId"
                    :page="page"
                    :page-id="pageId"
                    :current-page-id="currentPageId"
                    @navigate="emitNavigate"
                  />
                </div>
              </template>
              <SidebarNavChild
                v-else
                :page="item.page"
                :page-id="item.pageId"
                :current-page-id="currentPageId"
                @navigate="emitNavigate"
              />
            </template>
          </div>
        </template>
        <SidebarNavChild
          v-else-if="entry.page.externalUrl"
          :page="entry.page"
          :page-id="entry.pageId"
          :current-page-id="currentPageId"
          @navigate="emitNavigate"
        />
        <div
          v-else
          class="nav-item"
          :class="{ active: currentPageId === entry.pageId }"
          role="button"
          tabindex="0"
          :aria-label="entry.page.label"
          :data-tooltip="sidebarMenuTooltip(entry.page.label)"
          data-tooltip-placement="right"
          @click="$emit('navigate', entry.page.path, entry.pageId)"
          @keydown.enter.prevent="$emit('navigate', entry.page.path, entry.pageId)"
          @keydown.space.prevent="$emit('navigate', entry.page.path, entry.pageId)"
        >
          <span class="nav-menu-label">{{ sidebarMenuLabel(entry.page.label) }}</span>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import SidebarNavChild from './SidebarNavChild.vue'
import { computed, ref, watch } from 'vue'
import { sidebarMenuLabel, sidebarMenuTooltip } from './sidebarMenuLabels'

const props = defineProps({
  group: {
    type: Object,
    required: true
  },
  groupKey: {
    type: String,
    required: true
  },
  currentPageId: {
    type: String,
    default: ''
  },
  active: {
    type: Boolean,
    default: false
  },
  open: {
    type: Boolean,
    default: false
  },
  showLabels: {
    type: Boolean,
    default: true
  }
})

const emit = defineEmits(['toggle', 'navigate'])
const emitNavigate = (path, pageId) => emit('navigate', path, pageId)

const groupLabel = computed(() => props.group.displayLabel || props.group.label)
const visibleGroupLabel = computed(() => sidebarMenuLabel(groupLabel.value))

function subsectionKey(section, subsection) {
  return `${section}/${subsection}`
}

const navigationEntries = computed(() => {
  const entries = []
  const sections = new Map()
  for (const [pageId, page] of Object.entries(props.group.children || {})) {
    if (!page.section) {
      entries.push({ key: pageId, pageId, page })
      continue
    }
    if (!sections.has(page.section)) {
      const section = { key: `section:${page.section}`, section: page.section, pages: [], items: [], subsections: new Map() }
      sections.set(page.section, section)
      entries.push(section)
    }
    const section = sections.get(page.section)
    const item = { key: pageId, pageId, page }
    section.pages.push(item)
    if (!page.subsection) {
      section.items.push(item)
      continue
    }
    const key = subsectionKey(page.section, page.subsection)
    if (!section.subsections.has(key)) {
      const subsection = { key, subsection: page.subsection, pages: [] }
      section.subsections.set(key, subsection)
      section.items.push(subsection)
    }
    section.subsections.get(key).pages.push(item)
  }
  return entries
})

const openSections = ref(new Set())
watch(() => [props.currentPageId, props.group], () => {
  const section = props.group.children?.[props.currentPageId]?.section
  if (!section) return
  const subsection = props.group.children[props.currentPageId].subsection
  openSections.value = new Set([...openSections.value, section, ...(subsection ? [subsectionKey(section, subsection)] : [])])
}, { immediate: true })

function toggleSection(section) {
  const next = new Set(openSections.value)
  if (next.has(section)) next.delete(section)
  else next.add(section)
  openSections.value = next
}
</script>

<style scoped>
.ni :deep(img) { width: 100%; height: 100%; }
.nav-sub.open { max-height: none; }
.nav-section-items {
  margin-left: var(--space-3, 12px);
}
</style>
