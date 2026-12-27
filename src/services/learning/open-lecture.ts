// ============================================================================
// LEARNING / open-lecture — opens any lecture inline inside the Learning view
// instead of launching a separate pop-out modal over the app.
// ============================================================================
import { appStore } from '@/state/store'
import { ensureCatalog, selectLecture } from './learning.service.solid'

export function openLectureInline(videoId: string): void {
  const s = appStore.getState()
  s.closeTheater()
  s.setTab('learning')
  void ensureCatalog('delta-local').then(() => {
    selectLecture('delta-local', videoId)
  })
}
