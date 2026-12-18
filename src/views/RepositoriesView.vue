<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowRight, GitBranch, FolderGit2, Layers, Search } from '@lucide/vue'
import {
  analyzePublicBranch,
  filterAndSortRepositories,
  listBranches,
  listUserRepositories,
} from '../services/github.js'
import { compareSnapshots } from '../analyzer/compare.js'
import {
  listRecentAnalyses,
  removeRecentAnalysis,
} from '../services/recent-analyses.js'
import { openSession } from '../stores/session.js'
import PullRequestPreview from '../components/PullRequestPreview.vue'

const router = useRouter()
const route = useRoute()
const username = ref('')
const repositorySearch = ref('')
const languageFilter = ref('')
const repositorySort = ref('updated')
const repositories = ref([])
const branches = ref([])
const selectedId = ref('')
const selectedBranch = ref('')
const compareBranch = ref('')
const comparison = ref(null)
const recentAnalyses = ref([])
const page = ref(0)
const hasMore = ref(false)
const busy = ref(false)
const error = ref('')
const status = ref('')
const current = computed(() =>
  repositories.value.find((repository) => repository.id === selectedId.value),
)
const languages = computed(() =>
  [...new Set(repositories.value.map((repository) => repository.language))]
    .filter(Boolean)
    .sort(),
)
const filteredRepositories = computed(() =>
  filterAndSortRepositories(repositories.value, {
    query: repositorySearch.value,
    language: languageFilter.value,
    sort: repositorySort.value,
  }),
)
let controller
onUnmounted(() => controller?.abort())
onMounted(() => {
  try {
    recentAnalyses.value = listRecentAnalyses()
  } catch (caught) {
    error.value = caught.message
  }
  const { owner, repo, branch, sha } = route.query
  if (
    typeof owner === 'string' &&
    /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(owner) &&
    typeof repo === 'string' &&
    /^[A-Za-z0-9._-]{1,100}$/.test(repo) &&
    repo !== '.' &&
    repo !== '..' &&
    typeof branch === 'string' &&
    branch.length > 0 &&
    branch.length <= 255 &&
    !Array.from(branch).some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    ) &&
    typeof sha === 'string' &&
    /^[a-f0-9]{40}$/i.test(sha)
  ) {
    username.value = owner
    const repository = {
      id: `shared-${owner}-${repo}-${sha.slice(0, 12)}`,
      name: repo,
      fullName: `${owner}/${repo}`,
      owner,
      defaultBranch: branch,
      description: '',
      stars: 0,
      forks: 0,
      language: null,
      updatedAt: '',
    }
    repositories.value = [repository]
    selectedId.value = repository.id
    branches.value = [{ name: branch, sha }]
    selectedBranch.value = branch
    run(analyze)
  }
})

async function run(action) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  status.value = ''
  controller = new globalThis.AbortController()
  const timeout = globalThis.setTimeout(() => controller.abort(), 120000)
  try {
    await action(controller.signal)
  } catch (caught) {
    error.value = caught.message || 'The request failed.'
  } finally {
    globalThis.clearTimeout(timeout)
    controller = null
    busy.value = false
  }
}

async function searchUser(signal) {
  const result = await listUserRepositories(username.value, 1, { signal })
  repositories.value = result.repositories
  page.value = 1
  hasMore.value = result.hasMore
  repositorySearch.value = ''
  languageFilter.value = ''
  repositorySort.value = 'updated'
  selectedId.value = ''
  branches.value = []
  selectedBranch.value = ''
  comparison.value = null
  status.value = result.repositories.length
    ? `Found ${result.repositories.length} public repositories.`
    : 'This account has no public repositories.'
}

async function loadMore(signal) {
  const result = await listUserRepositories(username.value, page.value + 1, {
    signal,
  })
  repositories.value.push(...result.repositories)
  page.value++
  hasMore.value = page.value < 10 && result.hasMore
  status.value = `Loaded ${repositories.value.length} public repositories.`
}

async function chooseRepository(signal) {
  branches.value = []
  selectedBranch.value = ''
  compareBranch.value = ''
  comparison.value = null
  const repository = current.value
  if (!repository) return
  branches.value = await listBranches(repository, { signal })
  selectedBranch.value =
    branches.value.find((branch) => branch.name === repository.defaultBranch)
      ?.name ??
    branches.value[0]?.name ??
    ''
}

async function analyze(signal) {
  const repository = current.value
  const branch = branches.value.find(
    (item) => item.name === selectedBranch.value,
  )
  if (!repository || !branch) throw Error('Choose a repository and branch.')
  status.value =
    'Reading public source files and building the dependency graph…'
  const snapshot = await analyzePublicBranch(repository, branch, {
    signal,
    onProgress: updateProgress,
  })
  openSession(
    {
      id: repository.id,
      name: repository.fullName,
      branch: branch.name,
      finished: Date.now(),
    },
    snapshot,
  )
  await router.push({
    name: 'architecture',
    params: { repo: repository.id },
  })
}

function updateProgress(progress) {
  if (progress.phase === 'commit') status.value = 'Verifying selected commit…'
  else if (progress.phase === 'tree') status.value = 'Reading repository tree…'
  else if (progress.phase === 'source')
    status.value = `Fetching source ${progress.completed}/${progress.total} · ${progress.ignoredFiles} ignored · ${progress.unsupportedFiles} unsupported`
}

async function compareBranches(signal) {
  const repository = current.value
  const base = branches.value.find((item) => item.name === selectedBranch.value)
  const target = branches.value.find(
    (item) => item.name === compareBranch.value,
  )
  if (!repository || !base || !target)
    throw Error('Choose two branches to compare.')
  if (base.sha === target.sha)
    throw Error('Choose branches at different commits.')
  status.value = `Analyzing ${base.name} for comparison…`
  const baseSnapshot = await analyzePublicBranch(repository, base, {
    signal,
    onProgress: updateProgress,
  })
  status.value = `Analyzing ${target.name} for comparison…`
  const targetSnapshot = await analyzePublicBranch(repository, target, {
    signal,
    onProgress: updateProgress,
  })
  comparison.value = {
    base: base.name,
    target: target.name,
    ...compareSnapshots(baseSnapshot, targetSnapshot),
  }
  status.value = `Compared ${base.name} with ${target.name}.`
}

async function analyzeRecent(entry, signal) {
  status.value = `Reanalyzing ${entry.fullName}@${entry.sha.slice(0, 7)}…`
  const repository = {
    id: `recent-${entry.owner}-${entry.name}-${entry.sha.slice(0, 12)}`,
    name: entry.name,
    fullName: entry.fullName,
    owner: entry.owner,
  }
  const snapshot = await analyzePublicBranch(
    repository,
    { name: entry.branch, sha: entry.sha },
    { signal, onProgress: updateProgress },
  )
  openSession(
    {
      id: repository.id,
      name: repository.fullName,
      branch: entry.branch,
      finished: Date.now(),
    },
    snapshot,
  )
  await router.push({
    name: 'architecture',
    params: { repo: repository.id },
  })
}

function forgetRecent(entry) {
  try {
    removeRecentAnalysis(entry)
    recentAnalyses.value = listRecentAnalyses()
  } catch (caught) {
    error.value = caught.message
  }
}

function resetComparison() {
  comparison.value = null
  compareBranch.value = ''
}
</script>

<template>
  <div class="app">
    <header class="top">
      <RouterLink to="/" class="brand"
        ><Layers :size="28" />CodeAtlas</RouterLink
      >
      <RouterLink to="/">Demo graph</RouterLink>
    </header>
    <main class="dashboard">
      <div class="line">
        <h1>Explore GitHub repositories</h1>
        <span class="demo">Public repositories</span>
      </div>
      <p>
        Enter a GitHub username to browse and analyze its public repositories.
        No account, login, or Firebase is needed.
      </p>
      <PullRequestPreview />
      <div v-if="error" role="alert" class="notice">{{ error }}</div>
      <p role="status" aria-live="polite">
        {{ busy ? 'Working…' : status }}
      </p>
      <section v-if="recentAnalyses.length" class="card">
        <h2>Recent public analyses</h2>
        <p>Only repository identifiers and commit SHAs are saved here.</p>
        <div v-for="entry in recentAnalyses" :key="entry.fullName + entry.sha">
          <div class="recent">
            <button
              type="button"
              @click="run((signal) => analyzeRecent(entry, signal))"
            >
              {{ entry.fullName }} · {{ entry.branch }} ·
              {{ entry.sha.slice(0, 7) }}
            </button>
            <button
              class="forget"
              type="button"
              :aria-label="'Remove ' + entry.fullName + ' from recent analyses'"
              @click="forgetRecent(entry)"
            >
              Remove
            </button>
          </div>
        </div>
      </section>
      <fieldset :disabled="busy">
        <section class="card">
          <form class="search" @submit.prevent="run(searchUser)">
            <label for="github-username">GitHub username</label>
            <div class="actions">
              <input
                id="github-username"
                v-model="username"
                autocomplete="off"
                placeholder="octocat"
                required
              />
              <button class="primary" type="submit">
                <Search />Search public repositories
              </button>
            </div>
          </form>
        </section>

        <template v-if="repositories.length">
          <section class="card">
            <label for="repository-search">Filter repositories</label>
            <input
              id="repository-search"
              v-model="repositorySearch"
              type="search"
              placeholder="owner/repository or description"
            />
            <div class="filters">
              <label for="language-filter">Language</label>
              <select id="language-filter" v-model="languageFilter">
                <option value="">All languages</option>
                <option v-for="language in languages" :key="language">
                  {{ language }}
                </option>
              </select>
              <label for="repository-sort">Sort by</label>
              <select id="repository-sort" v-model="repositorySort">
                <option value="updated">Recently updated</option>
                <option value="stars">Most stars</option>
                <option value="name">Name</option>
              </select>
            </div>
            <label v-if="filteredRepositories.length" for="repository">
              <FolderGit2 />Repository
              <select
                id="repository"
                v-model="selectedId"
                @change="run(chooseRepository)"
              >
                <option
                  v-for="repository in filteredRepositories"
                  :key="repository.id"
                  :value="repository.id"
                >
                  {{ repository.fullName }}
                </option>
              </select>
            </label>
            <p v-else>No public repositories match that filter.</p>
            <button
              v-if="hasMore"
              class="box"
              type="button"
              @click="run(loadMore)"
            >
              Load more repositories
            </button>
          </section>

          <section v-if="current" class="card">
            <label for="branch"><GitBranch />Branch</label>
            <select
              id="branch"
              v-model="selectedBranch"
              :disabled="!branches.length"
              @change="resetComparison"
            >
              <option
                v-for="branch in branches"
                :key="branch.name"
                :value="branch.name"
              >
                {{ branch.name }}
              </option>
            </select>
            <p v-if="current.description">{{ current.description }}</p>
            <div class="metadata">
              <span v-if="current.language">{{ current.language }}</span>
              <span>★ {{ current.stars.toLocaleString() }}</span>
              <span>Forks {{ current.forks.toLocaleString() }}</span>
              <span v-if="current.updatedAt">
                Updated {{ new Date(current.updatedAt).toLocaleDateString() }}
              </span>
            </div>
            <template v-if="branches.length > 1">
              <label for="compare-branch">Compare with branch</label>
              <select id="compare-branch" v-model="compareBranch">
                <option value="">Choose a branch</option>
                <option
                  v-for="branch in branches"
                  :key="branch.name"
                  :value="branch.name"
                  :disabled="branch.name === selectedBranch"
                >
                  {{ branch.name }}
                </option>
              </select>
              <button
                class="box"
                type="button"
                :disabled="!compareBranch"
                @click="run(compareBranches)"
              >
                Compare branches
              </button>
            </template>
            <section v-if="comparison" class="comparison">
              <h2>{{ comparison.base }} → {{ comparison.target }}</h2>
              <p>
                {{ comparison.addedFiles.length }} files added ·
                {{ comparison.removedFiles.length }} removed ·
                {{ comparison.addedEdges.length }} dependencies added ·
                {{ comparison.removedEdges.length }} removed
              </p>
              <details v-if="comparison.addedFiles.length">
                <summary>Added files</summary>
                <code v-for="file in comparison.addedFiles" :key="file">{{
                  file
                }}</code>
              </details>
              <details v-if="comparison.removedFiles.length">
                <summary>Removed files</summary>
                <code v-for="file in comparison.removedFiles" :key="file">{{
                  file
                }}</code>
              </details>
            </section>
            <div class="actions">
              <button
                class="primary"
                :disabled="!selectedBranch"
                @click="run(analyze)"
              >
                Analyze public branch <ArrowRight />
              </button>
            </div>
            <p class="privacy">
              Analysis runs in this browser. The graph is temporary and is
              cleared when you leave or refresh.
            </p>
          </section>
        </template>
      </fieldset>
    </main>
  </div>
</template>

<style scoped>
.dashboard {
  width: min(860px, 100%);
  margin: 0 auto;
  overflow: auto;
  padding: 6vh 20px;
}
.card {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 26px;
  margin: 20px 0;
}
.search .actions {
  margin-top: 8px;
}
.search input {
  flex: 1;
  min-width: 220px;
}
.actions {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-top: 20px;
}
.actions button {
  width: auto;
  margin: 0;
  padding-inline: 18px;
}
.box {
  width: auto;
  margin: 14px 0 0;
}
.privacy {
  color: var(--muted);
  font-size: 0.9rem;
  margin-bottom: 0;
}
.filters,
.metadata,
.recent {
  display: flex;
  align-items: center;
  gap: 12px;
}
.filters {
  flex-wrap: wrap;
  margin-top: 14px;
}
.filters select {
  flex: 1;
  min-width: 130px;
  margin: 0;
}
.metadata {
  flex-wrap: wrap;
  color: var(--muted);
  font-size: 12px;
}
.recent {
  justify-content: space-between;
  border-top: 1px solid var(--line);
  padding: 8px 0;
}
.recent button {
  text-align: left;
}
.recent .forget {
  color: var(--muted);
}
.comparison {
  padding: 12px 0 0;
}
.comparison h2 {
  font-size: 16px;
}
.comparison details {
  margin: 8px 0;
  color: var(--muted);
}
.comparison code {
  margin: 5px 0;
}
.notice {
  color: #ffa499;
}
button:disabled,
fieldset:disabled {
  opacity: 0.65;
}
</style>
