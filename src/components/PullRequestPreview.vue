<script setup>
import { onUnmounted, ref } from 'vue'
import { reviewPullRequest } from '../analyzer/pull-request.js'
import {
  analyzePublicBranch,
  getPublicPullRequest,
} from '../services/github.js'

const url = ref('')
const pullRequest = ref(null)
const preview = ref(null)
const busy = ref(false)
const error = ref('')
const status = ref('')
let controller
let timeout

onUnmounted(() => {
  controller?.abort()
  globalThis.clearTimeout(timeout)
})

async function analyzePullRequest() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  status.value = 'Reading public pull request metadata…'
  pullRequest.value = null
  preview.value = null
  controller = new globalThis.AbortController()
  timeout = globalThis.setTimeout(() => controller.abort(), 240000)
  try {
    const request = await getPublicPullRequest(url.value, {
      signal: controller.signal,
    })
    pullRequest.value = request
    status.value = `Analyzing base ${request.base.branch} at ${request.base.sha.slice(0, 7)}…`
    const base = await analyzePublicBranch(
      { owner: request.base.owner, name: request.base.name },
      { name: request.base.branch, sha: request.base.sha },
      {
        signal: controller.signal,
        onProgress: (progress) =>
          updateProgress('base', request.base.branch, progress),
      },
    )
    let head
    if (request.head.sha === request.base.sha) {
      head = base
    } else {
      status.value = `Analyzing head ${request.head.branch} at ${request.head.sha.slice(0, 7)}…`
      head = await analyzePublicBranch(
        { owner: request.head.owner, name: request.head.name },
        { name: request.head.branch, sha: request.head.sha },
        {
          signal: controller.signal,
          onProgress: (progress) =>
            updateProgress('head', request.head.branch, progress),
        },
      )
    }
    preview.value = reviewPullRequest(base, head, request.files)
    status.value = 'Pull request preview is ready.'
  } catch (caught) {
    error.value = caught.message || 'Could not analyze this pull request.'
    status.value = ''
  } finally {
    globalThis.clearTimeout(timeout)
    timeout = null
    controller = null
    busy.value = false
  }
}

function updateProgress(revision, branch, progress) {
  if (progress.phase === 'tree') status.value = `Reading ${revision} tree…`
  else if (progress.phase === 'source')
    status.value = `Fetching ${revision} (${branch}) source ${progress.completed}/${progress.total}…`
}

function edgeLabel(edge) {
  return `${edge.source} → ${edge.target} (${edge.kind})`
}
</script>

<template>
  <section class="card pr-preview">
    <h2>Preview a public pull request</h2>
    <p>
      Compare its base and head commits locally to see changed dependencies, new
      cycles, and files that may be affected. No login or source upload.
    </p>
    <form class="pr-form" @submit.prevent="analyzePullRequest">
      <label for="pull-request-url">Public GitHub pull request URL</label>
      <div class="pr-actions">
        <input
          id="pull-request-url"
          v-model="url"
          type="url"
          required
          placeholder="https://github.com/owner/repository/pull/42"
          :disabled="busy"
        />
        <button class="primary" type="submit" :disabled="busy">
          {{ busy ? 'Analyzing…' : 'Preview impact' }}
        </button>
      </div>
    </form>
    <p v-if="status" role="status" aria-live="polite">{{ status }}</p>
    <div v-if="error" role="alert" class="notice">{{ error }}</div>

    <section v-if="preview && pullRequest" class="pr-results">
      <h3>
        <a :href="pullRequest.htmlUrl" target="_blank" rel="noopener">
          {{ pullRequest.title }} · #{{ pullRequest.number }}
        </a>
      </h3>
      <p>
        {{ pullRequest.base.owner }}/{{ pullRequest.base.name }}:
        {{ pullRequest.base.sha.slice(0, 7) }} → {{ pullRequest.head.owner }}/{{
          pullRequest.head.name
        }}:
        {{ pullRequest.head.sha.slice(0, 7) }}
      </p>
      <div class="pr-metrics">
        <div>
          <strong>{{ preview.changedFiles.length }}</strong>changed files
        </div>
        <div>
          <strong>{{ preview.addedEdges.length }}</strong>dependencies added
        </div>
        <div>
          <strong>{{ preview.removedEdges.length }}</strong>dependencies removed
        </div>
        <div>
          <strong>{{ preview.newCycles.length }}</strong>new cycles
        </div>
        <div>
          <strong>{{ preview.affected.length }}</strong>potentially affected
        </div>
      </div>

      <details>
        <summary>Changed files</summary>
        <p v-if="!preview.changedFiles.length">No changed files reported.</p>
        <div
          v-for="file in preview.changedFiles"
          :key="file.path + file.status"
          class="pr-row"
        >
          <code>{{
            file.previousPath
              ? `${file.previousPath} → ${file.path}`
              : file.path
          }}</code>
          <small>
            {{ file.status }} · +{{ file.additions }} / -{{ file.deletions }}
          </small>
        </div>
        <p
          v-if="
            preview.analyzedChangedPaths.length < preview.changedFiles.length
          "
        >
          {{ preview.analyzedChangedPaths.length }} changed paths were supported
          by the analyzer; other changed files are listed but not included in
          dependency impact.
        </p>
      </details>

      <details>
        <summary>Dependency changes</summary>
        <h4>Added</h4>
        <code v-for="edge in preview.addedEdges" :key="edgeLabel(edge)">
          {{ edgeLabel(edge) }}
        </code>
        <p v-if="!preview.addedEdges.length">No added dependency edges.</p>
        <h4>Removed</h4>
        <code v-for="edge in preview.removedEdges" :key="edgeLabel(edge)">
          {{ edgeLabel(edge) }}
        </code>
        <p v-if="!preview.removedEdges.length">No removed dependency edges.</p>
      </details>

      <details>
        <summary>New cycle groups</summary>
        <div v-for="(cycle, index) in preview.newCycles" :key="cycle.join('|')">
          <strong>Cycle {{ index + 1 }}</strong>
          <code v-for="file in cycle" :key="file">{{ file }}</code>
        </div>
        <p v-if="!preview.newCycles.length">No new cyclic groups detected.</p>
      </details>

      <details>
        <summary>Potentially affected files</summary>
        <div v-for="item in preview.affected" :key="item.id" class="pr-row">
          <code>{{ item.id }}</code>
          <small>{{ item.distance }} hop(s) · {{ item.revision }}</small>
          <code v-if="item.via?.evidence?.[0]" class="proof">
            {{ item.via.evidence[0].path }}:{{ item.via.evidence[0].line }}
          </code>
        </div>
        <p v-if="!preview.affected.length">
          No dependent files found in the supported source graph.
        </p>
      </details>
      <p class="disclaimer">
        This is static dependency evidence, not a prediction of runtime behavior
        or a substitute for tests and review.
      </p>
    </section>
  </section>
</template>

<style scoped>
.pr-form label {
  display: block;
  margin-bottom: 8px;
}
.pr-actions {
  display: flex;
  gap: 12px;
}
.pr-actions input {
  flex: 1;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  color: inherit;
  background: #0c121d;
}
.pr-actions button {
  width: auto;
  flex-shrink: 0;
  margin-top: 0;
}
.pr-results {
  border-top: 1px solid var(--line);
  margin-top: 20px;
  padding-top: 18px;
}
.pr-results h3 {
  margin-bottom: 8px;
}
.pr-results h3 a {
  color: #dce5ff;
}
.pr-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(125px, 1fr));
  gap: 8px;
  margin: 16px 0;
}
.pr-metrics div {
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  color: var(--muted);
}
.pr-metrics strong {
  display: block;
  color: white;
  font-size: 20px;
}
.pr-results details {
  border-top: 1px solid var(--line);
  padding: 13px 0;
}
.pr-results summary {
  cursor: pointer;
  color: #dce5ff;
  font-weight: 600;
}
.pr-results h4 {
  margin-bottom: 6px;
}
.pr-results code {
  display: block;
  margin: 7px 0;
  overflow-wrap: anywhere;
}
.pr-row {
  display: flex;
  align-items: baseline;
  gap: 12px;
  flex-wrap: wrap;
  padding: 6px 0;
}
.pr-row small {
  margin-left: auto;
}
.pr-results .proof {
  color: var(--muted);
}
.disclaimer,
.notice {
  color: var(--muted);
}
.notice {
  color: #ffa499;
}
@media (max-width: 650px) {
  .pr-actions {
    flex-direction: column;
  }
  .pr-actions button {
    width: 100%;
  }
}
</style>
