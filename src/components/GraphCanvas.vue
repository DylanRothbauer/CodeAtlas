<script setup>
import { inject, computed, ref, shallowRef, watch } from 'vue'
import { VueFlow, Handle, Position, MarkerType, Background } from '@xyflow/vue'
import {
  Folder,
  FileCode2,
  Package,
  ChevronRight,
  Maximize,
  Plus,
  Minus,
} from '@lucide/vue'
import { name } from '../stores/explorer.js'
const { members, color, byId } = inject('explorer').data
const props = defineProps({
  graph: Object,
  selected: String,
  mode: String,
  path: Array,
})
const emit = defineEmits(['choose', 'expand'])
const layout = shallowRef(null),
  flow = shallowRef(null),
  error = ref(false),
  zoom = ref(1)
const fit = { padding: 0.19, maxZoom: 1.05 }
let version = 0
let engine
watch(
  () => props.graph,
  async (graph) => {
    const v = ++version
    error.value = false
    layout.value = null
    if (!graph.nodes.length) return
    try {
      engine ??= new (await import('elkjs/lib/elk.bundled.js')).default()
      const result = await engine.layout({
        id: 'g',
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.direction': 'DOWN',
          'elk.spacing.nodeNode': '66',
          'elk.layered.spacing.nodeNodeBetweenLayers': '83',
          'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
          'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
        },
        children: graph.nodes.map((n) => ({
          id: n.id,
          width: 194,
          height: 76,
        })),
        edges: graph.edges.map((e, i) => ({
          id: String(i),
          sources: [e.source],
          targets: [e.target],
        })),
      })
      if (v === version)
        layout.value = result.children.map((n) => ({
          id: n.id,
          type: 'atlas',
          position: { x: n.x, y: n.y },
          data: byId[n.id],
        }))
    } catch {
      if (v === version) error.value = true
    }
  },
  { immediate: true },
)
const edges = computed(() =>
  props.graph.edges.map((e, i) => {
    const active =
      props.mode === 'impact'
        ? !props.path.length || props.path.includes(e.source)
        : props.mode === 'health' ||
          [e.source, e.target].includes(props.selected)
    const returning =
      layout.value?.find((n) => n.id === e.source)?.position.y >
      layout.value?.find((n) => n.id === e.target)?.position.y
    const stroke = active
      ? props.mode === 'health'
        ? '#fb927e'
        : '#9980ff'
      : '#556681'
    return {
      ...e,
      ...(returning
        ? { sourceHandle: 'return-out', targetHandle: 'return-in' }
        : {}),
      id: String(i),
      type: 'default',
      style: { stroke, strokeWidth: active ? 2.2 : 1.7 },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 16,
        height: 16,
        color: stroke,
      },
      label:
        e.count &&
        (byId[e.source].kind === 'module' || byId[e.target].kind === 'module')
          ? String(e.count)
          : undefined,
      labelStyle: {
        fill: active ? '#d3c6ff' : '#bdc8dc',
        fontSize: 12,
        fontWeight: 600,
      },
      labelBgStyle: {
        fill: active ? '#30274e' : '#1b2638',
        stroke: active ? '#7055ae' : '#37465d',
      },
      labelBgBorderRadius: 6,
      labelBgPadding: [6, 3],
    }
  }),
)
</script>
<template>
  <div class="canvas">
    <p v-if="error" class="empty">
      Layout failed. Switch to the list to inspect dependencies.
    </p>
    <p v-else-if="!layout" class="empty">
      {{ graph.nodes.length ? 'Arranging dependencies…' : 'No matching nodes' }}
    </p>
    <VueFlow
      v-else
      :nodes="layout"
      :edges="edges"
      :nodes-draggable="false"
      :nodes-connectable="false"
      :elements-selectable="false"
      :delete-key-code="null"
      :min-zoom="0.09"
      :max-zoom="2"
      fit-view
      :fit-view-options="fit"
      @init="flow = $event"
      @viewport-change="zoom = $event.zoom"
    >
      <Background color="#293344" :gap="22" :size="1.05" />
      <template #node-atlas="{ data: n }">
        <div
          class="tile"
          :class="{
            chosen: selected === n.id,
            faded: path.length && !path.includes(n.id) && selected !== n.id,
          }"
          :style="{ '--tone': color(n) }"
        >
          <Handle type="target" :position="Position.Top" />
          <button class="tilebody" @click="emit('choose', n.id)">
            <span class="symbol"
              ><component
                :is="
                  n.kind === 'module'
                    ? Folder
                    : n.kind === 'file'
                      ? FileCode2
                      : Package
                "
                :size="21"
            /></span>
            <span
              ><strong>{{ name(n) }}</strong
              ><small>{{
                n.kind === 'module'
                  ? members(n.id).length + ' files'
                  : n.kind === 'file'
                    ? name(byId[n.parentId])
                    : 'External'
              }}</small></span
            >
          </button>
          <button
            v-if="n.kind === 'module'"
            class="expand"
            :aria-label="'Expand ' + name(n)"
            @click.stop="emit('expand', n.id)"
          >
            <ChevronRight :size="16" />
          </button>
          <Handle type="source" :position="Position.Bottom" />
          <Handle type="source" id="return-out" :position="Position.Right" />
          <Handle type="target" id="return-in" :position="Position.Right" />
        </div>
      </template>
    </VueFlow>
    <div v-if="layout" class="zoom box">
      <button title="Zoom out" @click="flow.zoomOut()"><Minus /></button
      >{{ Math.round(zoom * 100) }}%<button
        title="Zoom in"
        @click="flow.zoomIn()"
      >
        <Plus /></button
      ><button title="Fit graph" @click="flow.fitView(fit)">
        <Maximize />
      </button>
    </div>
  </div>
</template>
