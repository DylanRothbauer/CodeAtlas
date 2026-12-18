<script setup>
import { computed, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, GitBranch, FolderGit2, Layers, Search } from '@lucide/vue'
import {
  analyzePublicBranch,
  listBranches,
  listUserRepositories,
} from '../services/github.js'
import { openSession } from '../stores/session.js'

const router = useRouter()
const username = ref('')
const repositorySearch = ref('')
const repositories = ref([])
const branches = ref([])
const selectedId = ref('')
const selectedBranch = ref('')
const page = ref(0)
const hasMore = ref(false)
const busy = ref(false)
const error = ref('')
const status = ref('')
const current = computed(() =>
  repositories.value.find((repository) => repository.id === selectedId.value),
)
const filteredRepositories = computed(() => {
  const query = repositorySearch.value.trim().toLocaleLowerCase()
  return query
    ? repositories.value.filter((repository) =>
        repository.fullName.toLocaleLowerCase().includes(query),
      )
    : repositories.value
})
let controller
onUnmounted(() => controller?.abort())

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
  selectedId.value = ''
  branches.value = []
  selectedBranch.value = ''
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
  const snapshot = await analyzePublicBranch(repository, branch, { signal })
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
      <div v-if="error" role="alert" class="notice">{{ error }}</div>
      <p role="status" aria-live="polite">
        {{ busy ? 'Working…' : status }}
      </p>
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
              placeholder="owner/repository"
            />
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
.notice {
  color: #ffa499;
}
button:disabled,
fieldset:disabled {
  opacity: 0.65;
}
</style>
