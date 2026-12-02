import { studioDestination } from './link.mjs'

chrome.action.onClicked.addListener(async (tab) => {
  const target = studioDestination(tab.url)
  if (target) {
    await chrome.tabs.create({ url: target })
    return
  }
  await chrome.action.setBadgeText({ tabId: tab.id, text: '?' })
  await chrome.action.setTitle({
    tabId: tab.id,
    title: 'Mở trang riêng của video, Reel hoặc bài Facebook rồi bấm lại.',
  })
})
