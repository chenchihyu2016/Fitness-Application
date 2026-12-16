import { onBeforeUnmount, ref } from 'vue'

/** A clock that ticks while the component is mounted. */
export function useNow(ms = 500) {
  const now = ref(Date.now())
  const id = setInterval(() => (now.value = Date.now()), ms)
  onBeforeUnmount(() => clearInterval(id))
  return now
}
