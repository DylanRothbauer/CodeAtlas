import { shallowRef } from 'vue'
import { getActivePinia } from 'pinia'
import { explorer } from './explorer.js'
export const session = shallowRef(null)
export function clearSession() {
  if (!session.value) return
  session.value.unsubscribe?.()
  session.value.store.$dispose()
  delete getActivePinia().state.value.repositoryExplorer
  session.value = null
}
export function openSession(metadata, snapshot) {
  clearSession()
  session.value = {
    ...metadata,
    store: explorer(snapshot, 'repositoryExplorer')(),
  }
}
