<script setup>
import { provide, computed, ref, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import {
  Layers,
  BookOpen,
  GitBranch,
  LayoutDashboard,
  Workflow,
  Radio,
  Activity,
  Search,
  SlidersHorizontal,
  List,
  Network,
  PanelRightOpen,
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  Folder,
  FileCode2,
  X,
  CircleHelp,
  Box,
  GitFork,
} from '@lucide/vue'
import { useExplorer, name, trace } from '../stores/explorer.js'
import GraphCanvas from '../components/GraphCanvas.vue'
import InspectorPanel from '../components/InspectorPanel.vue'
import { session } from '../stores/session.js'
import { saveRecentAnalysis } from '../services/recent-analyses.js'
const active = session.value
const s = active?.store ?? useExplorer()
provide('explorer', s)
const { snapshot, files, modules, byId, color } = s.data
const route = useRoute(),
  router = useRouter()
const tabs = [
  ['overview', LayoutDashboard, 'Overview'],
  ['architecture', Workflow, 'Architecture'],
  ['impact', Radio, 'Impact'],
  ['health', Activity, 'Health'],
]
const mode = computed(() => route.name)
const inspector = ref(!globalThis.matchMedia('(max-width: 760px)').matches),
  filters = ref(false),
  help = ref(false),
  actionMessage = ref(''),
  shareUrl = ref('')
const arch = computed(() => mode.value === 'architecture')
const impact = computed(() => mode.value === 'impact')
const cycle = computed(() => snapshot.cyclicComponents[s.cycle] || [])
const graph = computed(() => {
  if (arch.value) return s.graph
  const ids = impact.value
    ? [s.changed, ...s.affected.map((r) => r.id)]
    : cycle.value
  return {
    nodes: ids.map((id) => byId[id]),
    edges: impact.value
      ? s.affected.map((r) => r.via)
      : snapshot.edges.filter(
          (e) => ids.includes(e.source) && ids.includes(e.target),
        ),
  }
})
const selected = computed(() =>
  arch.value ? s.selected : impact.value ? s.changed : cycle.value[0],
)
function choose(id) {
  if (impact.value) {
    if (id !== s.changed) s.dependent = id
    return
  }
  s.select(id)
  inspector.value = true
  filters.value = false
  if (!arch.value) router.push({ name: 'architecture' })
}
function expand(id) {
  s.expand(id)
  inspector.value = true
}
function dismiss() {
  filters.value = false
  help.value = false
  s.query = String()
}
function toggleFilters() {
  filters.value = !filters.value
  s.query = String()
}
function downloadSnapshot() {
  const contents = JSON.stringify(snapshot, null, 2)
  const blob = new globalThis.Blob([contents], {
    type: 'application/json',
  })
  const url = globalThis.URL.createObjectURL(blob)
  const link = globalThis.document.createElement('a')
  link.href = url
  link.download = `${(active?.name || 'codeatlas-snapshot').replace(/[^a-z\d-]+/gi, '-')}-${snapshot.commitSha.slice(0, 7)}.json`
  globalThis.document.body.append(link)
  link.click()
  link.remove()
  globalThis.setTimeout(() => globalThis.URL.revokeObjectURL(url), 1000)
}
function saveLocally() {
  if (!active) return
  const [owner, name] = active.name.split('/')
  try {
    saveRecentAnalysis({
      owner,
      name,
      fullName: active.name,
      branch: active.branch,
      sha: snapshot.commitSha,
    })
    actionMessage.value =
      'Saved repository and commit identifiers only in this browser.'
  } catch (error) {
    actionMessage.value = `Could not save locally: ${error.message}`
  }
}
async function copyShareLink() {
  if (!active) return
  const [owner, repo] = active.name.split('/')
  const link = new globalThis.URL('/repositories', globalThis.location.origin)
  link.search = new globalThis.URLSearchParams({
    owner,
    repo,
    branch: active.branch,
    sha: snapshot.commitSha,
  }).toString()
  shareUrl.value = link.href
  try {
    await globalThis.navigator.clipboard.writeText(link.href)
    actionMessage.value = 'Pinned-commit analysis link copied.'
  } catch {
    actionMessage.value = 'Clipboard unavailable. Open or copy this link:'
  }
}
watch(mode, () => {
  filters.value = false
  s.query = ''
})
</script>
<template>
  <div class="app" @keydown.esc="dismiss">
    <header>
      <div class="top">
        <RouterLink to="/" class="brand"
          ><Layers :size="28" />CodeAtlas</RouterLink
        >
        <div class="repo">
          <BookOpen />{{ active?.name.split('/')[0] ?? 'orbit-labs' }}
          <span>/</span>
          <strong>{{ active?.name.split('/')[1] ?? 'storefront' }}</strong>
        </div>
        <span v-if="!active" class="demo">Demo</span
        ><RouterLink class="repo-link" to="/repositories"
          >Repositories</RouterLink
        >
        <div class="branch"><GitBranch />{{ active?.branch ?? 'main' }}</div>
        <div class="ready"><i />Snapshot ready</div>
        <button title="Graph help" @click="help = true">
          <CircleHelp :size="19" />
        </button>
      </div>
      <nav>
        <RouterLink
          v-for="[id, icon, label] in tabs"
          :key="id"
          :to="{ name: id }"
          ><component :is="icon" />{{ label
          }}<span v-if="id === 'health'" class="warning">{{
            snapshot.cyclicComponents.length
          }}</span></RouterLink
        >
      </nav>
    </header>
    <main v-if="mode === 'overview'" class="overview">
      <h1>{{ active?.name ?? 'orbit-labs / storefront' }}</h1>
      <p v-if="active">
        {{ active.branch }} · {{ snapshot.commitSha }} · Analyzed
        {{ new Date(active.finished).toLocaleString() }}
      </p>
      <p v-else>Fictional Vue storefront · main · Local demo snapshot</p>
      <div class="overview-actions">
        <button class="box" @click="downloadSnapshot">
          Download graph data
        </button>
        <template v-if="active">
          <button class="box" @click="copyShareLink">Copy commit link</button>
          <button class="box" @click="saveLocally">Save to recent</button>
        </template>
      </div>
      <p v-if="actionMessage" role="status" aria-live="polite">
        {{ actionMessage }}
      </p>
      <a v-if="shareUrl" :href="shareUrl" target="_blank" rel="noopener">
        {{ shareUrl }}
      </a>
      <p v-if="active && snapshot.sourceSummary">
        Source inventory: {{ snapshot.sourceSummary.supportedFiles }} supported
        files · {{ snapshot.sourceSummary.ignoredFiles }} ignored ·
        {{ snapshot.sourceSummary.unsupportedFiles }} unsupported
      </p>
      <div class="metrics">
        <div
          v-for="[label, value] in [
            ['Files', files.length],
            ['Modules', modules.length],
            ['Internal dependencies', snapshot.metrics.internalEdges],
            ['Cyclic groups', snapshot.metrics.cyclicComponents],
          ]"
          :key="label"
        >
          {{ label }}<b>{{ value }}</b>
        </div>
      </div>
      <h2>Inferred modules</h2>
      <button
        v-for="n in modules"
        :key="n.id"
        class="row"
        @click="choose(n.id)"
      >
        <Folder :style="{ color: color(n) }" />{{ n.label
        }}<small
          >{{ files.filter((f) => f.parentId === n.id).length }} files</small
        ><ArrowUpRight />
      </button>
      <p v-if="active">
        Analyzer {{ snapshot.analyzerVersion }} ·
        {{ snapshot.diagnostics.length }} diagnostics · Public source analyzed
        in this browser
      </p>
      <p v-else>
        Analyzer {{ snapshot.analyzerVersion }} ·
        {{ snapshot.diagnostics.length }} diagnostics · Sample fixture graph
      </p>
    </main>
    <main v-else class="workspace">
      <div class="work">
        <div class="toolbar" v-if="arch">
          <div class="search box">
            <Search /><input
              v-model="s.query"
              placeholder="Search files and modules"
              aria-label="Search files and modules"
              @focus="filters = false"
              @keydown.enter="s.matches.length && choose(s.matches[0].id)"
            /><button v-if="s.query" @click="s.query = ''"><X /></button>
            <div v-if="s.query" class="dropdown">
              <button
                class="row"
                v-for="n in s.matches"
                :key="n.id"
                @click="choose(n.id)"
              >
                <component
                  :is="n.kind === 'module' ? Folder : FileCode2"
                  :style="{ color: color(n) }"
                />{{ n.id }}
              </button>
              <p v-if="!s.matches.length">No matches</p>
            </div>
          </div>
          <div class="relative">
            <button
              class="box filter"
              :class="{ on: filters || s.focus || !s.types || s.external }"
              @click="toggleFilters"
            >
              <SlidersHorizontal />Filters
            </button>
            <div class="dropdown options" v-if="filters">
              <label
                ><input type="checkbox" v-model="s.types" /> Type-only
                imports</label
              >
              <label
                ><input
                  type="checkbox"
                  v-model="s.external"
                  :disabled="s.current.kind === 'external'"
                />
                External packages</label
              >
              <label
                ><input type="checkbox" v-model="s.focus" /> Focus on
                selection</label
              >
              <label v-if="s.focus"
                >Depth
                <select v-model.number="s.depth">
                  <option>1</option>
                  <option>2</option>
                  <option>3</option>
                </select></label
              >
              <label v-if="s.focus"
                >Direction
                <select v-model="s.focusDirection">
                  <option value="both">Incoming and outgoing</option>
                  <option value="incoming">Incoming only</option>
                  <option value="outgoing">Outgoing only</option>
                </select></label
              >
            </div>
          </div>
          <div class="switch box">
            <button :class="{ on: !s.expanded.length }" @click="s.group(true)">
              <Box />Modules</button
            ><button :class="{ on: s.expanded.length }" @click="s.group(false)">
              <FileCode2 />Files
            </button>
          </div>
          <button
            class="box"
            :title="s.list ? 'Show graph' : 'Show list'"
            @click="s.list = !s.list"
          >
            <component :is="s.list ? Network : List" />
          </button>
          <button
            class="box"
            v-if="!inspector"
            title="Open inspector"
            @click="inspector = true"
          >
            <PanelRightOpen />
          </button>
        </div>
        <div v-else class="toolbar">
          <h2>{{ impact ? 'Potential impact' : 'Dependency health' }}</h2>
          <button
            class="box end"
            @click="router.push({ name: 'architecture' })"
          >
            Back to graph
          </button>
        </div>
        <div class="stage" @pointerdown="dismiss">
          <div v-if="arch && s.list" class="listing">
            <button
              v-for="n in graph.nodes"
              :key="n.id"
              class="row"
              :class="{ on: n.id === selected }"
              @click="choose(n.id)"
            >
              <component
                :is="n.kind === 'module' ? Folder : FileCode2"
                :style="{ color: color(n) }"
              />{{ n.id }}<ChevronRight class="end" />
            </button>
          </div>
          <GraphCanvas
            v-else
            :key="mode"
            :graph="graph"
            :path="
              impact ? trace(s.affected, s.dependent).map((e) => e.source) : []
            "
            :selected="selected"
            :mode="mode"
            @choose="choose"
            @expand="expand"
          />
        </div>
        <footer>
          <span
            ><i class="dot" /> {{ graph.nodes.length }}
            {{
              arch && !s.expanded.length && !s.external ? 'modules' : 'nodes'
            }}</span
          ><span><GitFork />{{ graph.edges.length }} connections</span
          ><span class="end"><ArrowRight />Imports</span
          ><span
            ><i class="accent" :class="{ cycle: mode === 'health' }" />
            {{ impact ? 'Impact path' : arch ? 'Selected' : 'Cycle' }}</span
          >
        </footer>
      </div>
      <InspectorPanel v-if="arch && inspector" @close="inspector = false" />
      <aside v-if="impact">
        <section>
          <h3>Changed file</h3>
          <select :value="s.changed" @change="s.change($event.target.value)">
            <option v-for="f in files" :key="f.id">{{ f.id }}</option>
          </select>
          <label
            ><input
              v-model="s.includeTypes"
              type="checkbox"
              @change="s.dependent = ''"
            />
            Include type-only imports</label
          >
          <p>
            Static dependencies indicate potential impact. Runtime behavior may
            differ.
          </p>
        </section>
        <section>
          <h3>
            Dependents <span>{{ s.affected.length }}</span>
          </h3>
          <p v-if="!s.affected.length">No matching dependents.</p>
          <div v-for="r in s.affected" :key="r.id">
            <button
              class="row"
              :class="{ on: s.dependent === r.id }"
              @click="s.dependent = s.dependent === r.id ? '' : r.id"
            >
              {{ name(byId[r.id])
              }}<small>{{
                r.distance === 1 ? 'Direct' : r.distance + ' hops'
              }}</small
              ><ChevronRight />
            </button>
            <template v-if="s.dependent === r.id"
              ><code
                class="proof"
                v-for="e in trace(s.affected, r.id)"
                :key="e.source"
                >{{ e.source }}:{{ e.evidence[0].line }} → {{ e.target }}</code
              ></template
            >
          </div>
        </section>
      </aside>
      <aside v-if="mode === 'health'">
        <section>
          <h3>
            Cyclic groups <span>{{ snapshot.cyclicComponents.length }}</span>
          </h3>
          <button
            v-for="(group, i) in snapshot.cyclicComponents"
            :key="i"
            class="row"
            @click="s.cycle = i"
          >
            Group {{ i + 1 }} · {{ group.length }} files
          </button>
          <p v-if="!cycle.length">No cyclic groups detected.</p>
          <p v-if="cycle.length">
            Each file in this group can reach every other file through imports.
          </p>
          <button
            class="row"
            v-for="e in graph.edges"
            :key="e.source + e.target"
            @click="choose(e.source)"
          >
            {{ name(byId[e.source]) }}:{{ e.evidence[0].line }} →
            {{ name(byId[e.target]) }}<ArrowUpRight />
          </button>
        </section>
        <section>
          <h3>
            Unresolved imports
            <span>{{ snapshot.metrics.unresolvedImports }}</span>
          </h3>
          <p v-for="d in snapshot.diagnostics" :key="d.path + d.line">
            {{ d.path }}:{{ d.line }} {{ d.message }}
          </p>
          <p v-if="!snapshot.diagnostics.length">All imports resolved.</p>
        </section>
      </aside>
    </main>
    <div class="overlay" v-if="help" @click.self="help = false">
      <div class="dialog" role="dialog" aria-label="Graph help">
        <button class="end" @click="help = false"><X /></button>
        <h2>Reading the graph</h2>
        <p>
          Arrows point from importer to dependency. Numbers count imports
          between inferred folders. Purple lines connect the selected node.
        </p>
        <p>
          Select a module to inspect it. Use its chevron to expand files, or
          open a file in the inspector to see import lines and potential impact.
        </p>
        <p>
          Drag the canvas to pan. Scroll to zoom. Use list view for keyboard
          navigation.
        </p>
      </div>
    </div>
  </div>
</template>
