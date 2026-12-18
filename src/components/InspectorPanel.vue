<script setup>
import { computed, inject } from 'vue'
import { useRouter } from 'vue-router'
import {
  Folder,
  FileCode2,
  Package,
  ChevronRight,
  ArrowDownLeft,
  ArrowUpRight,
  PanelRightClose,
  ScanSearch,
  ArrowLeft,
} from '@lucide/vue'
import { name } from '../stores/explorer.js'
const s = inject('explorer')
const { byId, color, members, snapshot } = s.data,
  router = useRouter()
defineEmits(['close'])
const node = computed(() => s.current)
const folder = computed(() => node.value.kind === 'module')
const connections = computed(() =>
  ['target', 'source'].map((key, i) => {
    const other = i ? 'target' : 'source'
    const edges = folder.value ? snapshot.moduleEdges : snapshot.edges
    return edges
      .filter((e) => e[key] === s.selected)
      .map((e) => ({ ...e, n: byId[e[other]] }))
  }),
)
function inspectImpact() {
  s.change(s.selected)
  router.push({ name: 'impact' })
}
</script>
<template>
  <aside>
    <div class="asidehead">
      Inspector<button title="Close inspector" @click="$emit('close')">
        <PanelRightClose />
      </button>
    </div>
    <div class="summary" :style="{ '--tone': color(node) }">
      <button
        v-if="node.parentId"
        class="back"
        @click="s.select(node.parentId)"
      >
        <ArrowLeft />{{ byId[node.parentId].label }}
      </button>
      <div class="line">
        <span class="symbol"
          ><component
            :is="folder ? Folder : node.parentId ? FileCode2 : Package"
            :size="23"
        /></span>
        <h2>{{ name(node) }}</h2>
        <span class="badge">{{ node.kind }}</span>
      </div>
      <code>{{ node.label === name(node) ? node.id : node.label }}</code>
      <div class="stats">
        <div v-if="folder">
          <b>{{ members(node.id).length }}</b>Files
        </div>
        <div>
          <b>{{ connections[0].length }}</b>Incoming
        </div>
        <div>
          <b>{{ connections[1].length }}</b>Outgoing
        </div>
      </div>
      <button v-if="node.parentId" class="primary" @click="inspectImpact">
        <ScanSearch />View impact
      </button>
    </div>
    <section v-if="folder">
      <h3>
        Files in module <span>{{ members(node.id).length }}</span>
      </h3>
      <button
        class="row"
        v-for="f in members(node.id)"
        :key="f.id"
        @click="s.select(f.id)"
      >
        <span class="filetype" :class="{ vue: f.id.endsWith('.vue') }">{{
          f.id.endsWith('.vue') ? 'V' : f.id.split('.').at(-1).toUpperCase()
        }}</span>{{ f.label }}<ChevronRight class="end" />
      </button>
    </section>
    <section v-for="(links, i) in connections" :key="i">
      <h3>
        <component :is="i ? ArrowUpRight : ArrowDownLeft" />{{
          i ? 'Imports' : 'Imported by'
        }}
        <span>{{ links.length }}</span>
      </h3>
      <p v-if="!links.length" class="muted">None</p>
      <div v-for="e in links" :key="e.n.id + e.kind">
        <button class="row" @click="s.select(e.n.id)">
          <component
            :is="folder ? Folder : FileCode2"
            :style="{ color: color(e.n) }"
          />{{ name(e.n) }}<small>{{ e.kind || e.count + '×' }}</small
          ><ChevronRight />
        </button>
        <code v-for="(proof, j) in e.evidence" :key="j" class="proof"
          >{{ proof.path }}:{{ proof.line }}<br />{{ proof.specifier }}</code
        >
      </div>
    </section>
  </aside>
</template>
